/*
 * Centro cirúrgico: agenda do dia (o kit de cada cirurgia tem saldo agora?), agendamento e histórico.
 * Realizar a cirurgia requisita o kit (U_HMRQKIT): baixa do estoque por FEFO, no centro de custo do
 * centro cirúrgico e na conta do paciente. Se faltar qualquer item, nada é gravado.
 */
import { esc, br, num, chip, kpis, tabela, cartao, campo, selecao, area, botao, lerFormulario, barras, cabecalho } from "../ui.js";
import { montarAbas, carregar, mostrarResultado, comBotao, tabelaItens } from "./comum.js";
import { somaDias } from "../nucleo/datas.js";

const API = "/api/hm/v1/cirurgias";
const ABAS = [
  { id: "agenda", rotulo: "Agenda" },
  { id: "agendar", rotulo: "Agendar", papeis: ["assistencial"] },
  { id: "historico", rotulo: "Histórico" }
];
const STATUS = { agendada: ["agendada", "info"], realizada: ["realizada", "ok"], cancelada: ["cancelada", ""] };
const ehData = s => /^\d{4}-\d{2}-\d{2}$/.test(s || "");

export async function render(el, app, sub) {
  if (app.unidade.tipo !== "hospital") {
    el.innerHTML = cabecalho("Centro cirúrgico") + cartao(
      `<p><b>${esc(app.unidade.nome)}</b> é a faculdade do complexo: ensino e pesquisa, sem centro cirúrgico.</p>` +
      `<p class="mut">Troque a unidade no alto da tela (HGM, HMI ou HEM) para ver a agenda, agendar e realizar cirurgias. ` +
      `Material de aula prática e de pesquisa sai pelo Estoque, em requisição avulsa.</p>` +
      `<div class="acoes"><a class="go" href="#/estoque/avulsa">Ir para requisição avulsa</a></div>`, { titulo: "Sem centro cirúrgico nesta unidade" });
    return;
  }
  const { ativa, corpo } = montarAbas(el, app, {
    id: "cirurgias", titulo: "Centro cirúrgico", sub, abas: ABAS,
    lead: `Agenda de <b>${esc(app.unidade.nome)}</b>. Ao realizar a cirurgia o kit sai do estoque (lote que vence primeiro) e entra na conta do paciente.`
  });
  const extra = (sub || "").split("/")[1];
  await ({ agenda, agendar, historico })[ativa](corpo, app, extra);
}

// ---------- Peças da tabela ----------
const colPaciente = c => `${esc(c.nomePaciente)}<span class="mut">pront. ${esc(c.prontuario)}${c.idade !== null ? ` · ${num(c.idade)} anos` : ""}${c.leito ? ` · leito ${esc(c.leito)}` : ""}</span>` +
  (c.alergias || []).map(a => chip(`alergia: ${a}`, "atencao")).join(" ");

const colProcedimento = c => `${esc(c.procedimento)}<span class="mut">${esc(c.cirurgiao || "cirurgião não informado")}</span><span class="mut">${esc(c.numero)}</span>`;

function colKit(c) {
  let s = `${esc(c.descricaoKit)}<span class="mut">kit ${esc(c.kit)} · CC ${esc(c.centroCusto)} ${esc(c.descricaoCC)}</span>`;
  if (c.status === "agendada") {
    s += c.kitDisponivel ? chip("kit com saldo", "ok") : chip(c.kitBloqueado ? "kit bloqueado" : "kit sem saldo", "critico");
    if (c.faltas.length) s += `<span class="mut">Falta: ${c.faltas.map(f => `${esc(f.descricao)} (precisa ${num(f.precisa)}, tem ${num(f.disponivel)})`).join("; ")}</span>`;
  } else if (c.status === "realizada" && c.requisicao) {
    s += `<span class="mut">requisição ${esc(c.requisicao)}${c.documento ? ` · doc. ${esc(c.documento)}` : ""}</span>`;
  }
  return s;
}

const colStatus = c => chip(...STATUS[c.status]) + (c.status === "cancelada" && c.motivoCancelamento ? `<span class="mut">${esc(c.motivoCancelamento)}</span>` : "");

// ---------- Agenda do dia ----------
async function agenda(el, app, dataPedida) {
  const podeGravar = app.pode(["assistencial"]);
  el.innerHTML = `<form class="filtros" id="f-ag">${campo({ id: "data", rotulo: "Dia", tipo: "date", valor: ehData(dataPedida) ? dataPedida : app.hoje })}
    ${botao("◀ Anterior", { acao: "ant", classe: "sec" })}${botao("Hoje", { acao: "hoje", classe: "sec" })}${botao("Próximo ▶", { acao: "prox", classe: "sec" })}</form>
    <div id="r-ag"></div><div id="l-ag"></div>`;
  const f = el.querySelector("#f-ag"), res = el.querySelector("#r-ag"), lista = el.querySelector("#l-ag");
  let atual = [];

  const listar = () => carregar(lista, app, `${API}?data=${encodeURIComponent(f.data.value || app.hoje)}`, d => {
    atual = d.cirurgias;
    const ag = atual.filter(c => c.status === "agendada");
    const semKit = ag.filter(c => !c.kitDisponivel).length;
    const passado = d.data < app.hoje;
    lista.innerHTML = kpis([
      { rotulo: "Agendadas", valor: ag.length, tom: passado && ag.length ? "atencao" : "" },
      { rotulo: "Realizadas", valor: atual.filter(c => c.status === "realizada").length },
      { rotulo: "Canceladas", valor: atual.filter(c => c.status === "cancelada").length },
      { rotulo: "Kit sem saldo", valor: semKit, tom: semKit ? "critico" : "ok", detalhe: semKit ? "pedir transferência ou compra" : "todos os kits têm saldo" }
    ]) + cartao(
      (passado && ag.length ? `<p>${chip("dia que já passou", "atencao")} Cirurgias ainda como agendadas: realize ou cancele.</p>` : "") +
      tabela({ vazio: "Nenhuma cirurgia neste dia.", colunas: [
        { rotulo: "Hora", f: c => `<b>${esc(c.hora)}</b><span class="mut">sala ${esc(c.sala)}</span>` },
        { rotulo: "Paciente", f: colPaciente },
        { rotulo: "Procedimento", f: colProcedimento },
        { rotulo: "Kit", f: colKit },
        { rotulo: "Situação", f: colStatus },
        ...(podeGravar ? [{ rotulo: "Ações", f: c => c.status === "agendada"
          ? `<div class="acoes" style="margin-top:0;gap:6px">${botao("Realizar", { acao: "realizar", classe: "mini", "data-numero": c.numero })}` +
            `${botao("Cancelar", { acao: "cancelar", classe: "mini", "data-numero": c.numero })}</div>` : "" }] : [])
      ], linhas: atual }), { titulo: `Agenda de ${br(d.data)}${d.data === app.hoje ? " (hoje)" : ""}` });
  });

  f.addEventListener("change", () => { res.innerHTML = ""; listar(); });
  f.addEventListener("submit", e => e.preventDefault());
  f.addEventListener("click", e => {
    const b = e.target.closest("[data-acao]");
    if (!b) return;
    const base = f.data.value || app.hoje;
    f.data.value = b.dataset.acao === "hoje" ? app.hoje : somaDias(base, b.dataset.acao === "ant" ? -1 : 1);
    res.innerHTML = "";
    listar();
  });

  lista.addEventListener("click", e => {
    const b = e.target.closest("[data-acao][data-numero]");
    if (!b) return;
    const c = atual.find(x => x.numero === b.dataset.numero);
    if (!c) return;
    if (b.dataset.acao === "realizar") realizar(c, b);
    else pedirMotivo(c);
  });

  async function realizar(c, b) {
    const aviso = c.kitDisponivel ? "" : "\n\nAtenção: o kit está sem saldo agora. A API vai recusar e nada será gravado.";
    const ok = await app.confirmar(`Realizar a cirurgia ${c.numero}?\n\n${c.procedimento} · ${c.nomePaciente}\nKit: ${c.descricaoKit}\n\n` +
      `O kit sai do estoque agora, lote a lote (o que vence primeiro sai antes), no centro de custo ${c.centroCusto} ${c.descricaoCC} e na conta do paciente.${aviso}`,
      { ok: "Realizar e baixar o kit" });
    if (!ok) return;
    const caminho = `${API}/${encodeURIComponent(c.numero)}/realizar`;
    await comBotao(b, async () => {
      const r = await app.chamar("POST", caminho);
      mostrarResultado(res, { metodo: "POST", caminho, corpo: undefined, r, titulo: `Cirurgia ${c.numero} realizada`, tituloErro: "Não realizou",
        sucesso: x => `<p class="mut">Requisição de kit ${esc(x.requisicao)} · documento ${esc(x.documento)} · CC ${esc(x.centroCusto)}</p>` +
          tabelaItens(x.itens, "O que saiu de cada lote") });
      if (r.status === 201) { app.toast(`Cirurgia ${c.numero} realizada; kit requisitado (${r.corpo.requisicao})`); await listar(); }
    });
  }

  function pedirMotivo(c) {
    res.innerHTML = cartao(`<form id="f-cn" novalidate>
      <p class="mut">${esc(c.hora)} · sala ${esc(c.sala)} · ${esc(c.nomePaciente)}. O horário da sala fica livre.</p>
      ${area({ id: "motivo", rotulo: "Motivo do cancelamento", maxlength: "120", placeholder: "Ex.: paciente com febre no pré-operatório" })}
      <div class="acoes">${botao("Cancelar a cirurgia", { tipo: "submit", classe: "go perigo" })}${botao("Voltar", { acao: "voltar", classe: "sec" })}</div></form>`,
      { titulo: `Cancelar ${c.numero} · ${c.procedimento}`, tom: "atencao" });
    const fc = res.querySelector("#f-cn");
    res.scrollIntoView({ block: "nearest", behavior: "smooth" });
    fc.motivo.focus();
    fc.querySelector("[data-acao=voltar]").addEventListener("click", () => { res.innerHTML = ""; });
    fc.addEventListener("submit", async e => {
      e.preventDefault();
      const corpo = { motivo: fc.motivo.value.trim() };
      if (!await app.confirmar(`Cancelar a cirurgia ${c.numero} (${c.procedimento}, ${c.nomePaciente})?\nNão dá para desfazer: para operar depois, agende de novo.`,
        { ok: "Cancelar a cirurgia", cancelar: "Voltar", perigo: true })) return;
      const caminho = `${API}/${encodeURIComponent(c.numero)}/cancelar`;
      await comBotao(fc.querySelector("[type=submit]"), async () => {
        const r = await app.chamar("POST", caminho, corpo);
        mostrarResultado(res, { metodo: "POST", caminho, corpo, r, titulo: `Cirurgia ${c.numero} cancelada`, tituloErro: "Não cancelou" });
        if (r.status === 201) { app.toast(`Cirurgia ${c.numero} cancelada`, "info"); await listar(); }
      });
    });
  }

  await listar();
}

// ---------- Agendar ----------
async function agendar(el, app) {
  const o = await carregar(el, app, `${API}/opcoes`, () => {});
  if (!o) return;
  const kits = o.kits.map(k => [k.kit, `${k.kit} · ${k.descricao}${k.bloqueado ? " (bloqueado)" : !k.disponivel ? " (sem saldo agora)" : ""}`]);
  el.innerHTML = `<form class="card" id="f-cir" novalidate>
    <p class="mut">A sala define o centro de custo do consumo. O kit é conferido de novo na hora de realizar: o saldo de hoje é só um aviso.</p>
    ${selecao({ id: "prontuario", rotulo: "Paciente", vazio: "Escolha o paciente…",
      opcoes: o.pacientes.map(p => [p.prontuario, `${p.nome} · pront. ${p.prontuario} · ${p.idade} anos${p.leito ? ` · leito ${p.leito}` : ""}`]) })}
    <div id="ag-alerg"></div>
    <div class="linha">${campo({ id: "data", rotulo: "Data", tipo: "date", valor: somaDias(app.hoje, 1), min: app.hoje })}
    ${campo({ id: "hora", rotulo: "Hora", tipo: "time", valor: "08:00" })}</div>
    <div class="linha">${selecao({ id: "sala", rotulo: "Sala", vazio: "Escolha a sala…", opcoes: o.salas.map(s => [s.sala, `${s.sala} · ${s.descricaoCC} (CC ${s.centroCusto})`]) })}
    ${selecao({ id: "kit", rotulo: "Kit cirúrgico", vazio: "Escolha o kit…", opcoes: kits })}</div>
    ${campo({ id: "procedimento", rotulo: "Procedimento", maxlength: "60", placeholder: "Ex.: Apendicectomia videolaparoscópica" })}
    ${campo({ id: "cirurgiao", rotulo: "Cirurgião", maxlength: "60", list: "l-cirurgioes", placeholder: "Nome do cirurgião responsável" })}
    <datalist id="l-cirurgioes">${o.cirurgioes.map(n => `<option value="${esc(n)}"></option>`).join("")}</datalist>
    <div class="acoes">${botao("Agendar cirurgia", { tipo: "submit" })}</div></form><div id="r-cir"></div>`;
  const f = el.querySelector("#f-cir"), alvo = el.querySelector("#r-cir"), alerg = el.querySelector("#ag-alerg");

  f.prontuario.addEventListener("change", () => {
    const p = o.pacientes.find(x => x.prontuario === f.prontuario.value);
    alerg.innerHTML = p && p.alergias.length ? `<p style="margin-top:6px">${p.alergias.map(a => chip(`alergia: ${a}`, "atencao")).join(" ")} <span class="mut">avise a equipe da sala</span></p>` : "";
  });
  // Kit escolhido sugere o procedimento (Kit cesariana -> Cesariana), se ainda estiver vazio
  f.kit.addEventListener("change", () => {
    const k = o.kits.find(x => x.kit === f.kit.value);
    if (k && !f.procedimento.value.trim()) {
      const nome = k.descricao.replace(/^Kit\s+/i, "");
      f.procedimento.value = nome.charAt(0).toUpperCase() + nome.slice(1);
    }
  });
  f.addEventListener("submit", e => {
    e.preventDefault();
    comBotao(f.querySelector("[type=submit]"), async () => {
      const v = lerFormulario(f);
      const corpo = { prontuario: v.prontuario, data: v.data, hora: v.hora, sala: v.sala, kit: v.kit, procedimento: v.procedimento, cirurgiao: v.cirurgiao };
      const r = await app.chamar("POST", API, corpo);
      mostrarResultado(alvo, { metodo: "POST", caminho: API, corpo, r, titulo: `Cirurgia ${r.corpo.numero || ""}`, tituloErro: "Não agendou",
        sucesso: c => `<p>${esc(c.cirurgia.procedimento)} · ${esc(c.cirurgia.nomePaciente)}<br><span class="mut">${br(c.cirurgia.data)} às ${esc(c.cirurgia.hora)} · sala ${esc(c.cirurgia.sala)} · CC ${esc(c.cirurgia.centroCusto)} ${esc(c.cirurgia.descricaoCC)}</span></p>` +
          `<p>${c.cirurgia.kitDisponivel ? chip("kit com saldo hoje", "ok") : chip("kit sem saldo hoje: providencie antes do dia", "atencao")}</p>` +
          `<div class="acoes"><a class="go" href="#/cirurgias/agenda/${esc(c.cirurgia.data)}">Ver na agenda do dia</a></div>` });
      if (r.status === 201) app.toast(`Cirurgia ${r.corpo.numero} agendada`);
    });
  });
}

// ---------- Histórico ----------
async function historico(el, app) {
  el.innerHTML = `<div class="filtros">${selecao({ id: "dias", rotulo: "Período", opcoes: [["7", "7 dias"], ["30", "30 dias"], ["90", "90 dias"]], valor: "30" })}</div><div id="r-hi"></div>`;
  const alvo = el.querySelector("#r-hi"), dias = el.querySelector("#dias");
  const consultar = () => carregar(alvo, app, `${API}?dias=${dias.value}`, d => {
    const cs = d.cirurgias;
    const realizadas = cs.filter(c => c.status === "realizada"), canceladas = cs.filter(c => c.status === "cancelada");
    const atrasadas = cs.filter(c => c.status === "agendada" && c.data < app.hoje);
    const porProc = new Map();
    for (const c of realizadas) porProc.set(c.procedimento, (porProc.get(c.procedimento) || 0) + 1);
    const taxa = realizadas.length + canceladas.length ? (canceladas.length / (realizadas.length + canceladas.length)) * 100 : 0;
    alvo.innerHTML = kpis([
      { rotulo: "Realizadas", valor: realizadas.length },
      { rotulo: "Canceladas", valor: canceladas.length, detalhe: `${num(taxa, 1)}% das que tiveram desfecho` },
      { rotulo: "Agendadas de dias anteriores", valor: atrasadas.length, tom: atrasadas.length ? "atencao" : "ok", detalhe: atrasadas.length ? "realizar ou cancelar" : "nada pendente" }
    ]) + `<div class="grade" style="margin-top:14px">` +
      cartao(barras({ titulo: "Cirurgias realizadas por procedimento", dados: [...porProc].map(([rotulo, valor]) => ({ rotulo, valor })).sort((a, b) => b.valor - a.valor),
        vazio: "Nenhuma cirurgia realizada no período." })) +
      cartao(tabela({ vazio: "Nenhuma cirurgia no período.", colunas: [
        { rotulo: "Data", f: c => `${br(c.data)}<span class="mut">${esc(c.hora)} · sala ${esc(c.sala)}</span>` },
        { rotulo: "Paciente", f: c => `${esc(c.nomePaciente)}<span class="mut">pront. ${esc(c.prontuario)}</span>` },
        { rotulo: "Procedimento", f: colProcedimento },
        { rotulo: "Situação", f: c => colStatus(c) + (c.status === "realizada" && c.requisicao ? `<span class="mut">kit: requisição ${esc(c.requisicao)}</span>` : "") +
          (c.status === "agendada" && c.data < app.hoje ? `<span class="mut">ficou sem baixa</span>` : "") }], linhas: cs }),
        { titulo: `Últimos ${dias.value} dias` }) + `</div>` +
      (realizadas.some(c => c.itens.length) ? `<details class="ver-tabela"><summary>Ver o que saiu do estoque em cada cirurgia</summary>${
        realizadas.filter(c => c.itens.length).map(c => cartao(tabelaItens(c.itens), { titulo: `${br(c.data)} · ${c.numero} · ${c.procedimento}` })).join("")}</details>` : "");
  });
  dias.addEventListener("change", consultar);
  await consultar();
}

