/*
 * Farmácia: o médico prescreve para um paciente internado; a farmácia confere o saldo e dispensa.
 * Dispensar = saída do estoque por FEFO com TM 502, no centro de custo do setor do leito e na conta do paciente.
 * A API recusa medicamento a que o paciente é alérgico (na prescrição e de novo na dispensação).
 */
import { esc, br, num, chip, kpis, tabela, cartao, campo, selecao, botao, vazio, cabecalho } from "../ui.js";
import { montarAbas, carregar, mostrarResultado, comBotao, tabelaItens, blocoItens, ligarItens, lerItens } from "./comum.js";

const API = "/api/hm/v1/prescricoes";
const ABAS = [
  { id: "pendentes", rotulo: "Pendentes" },
  { id: "prescrever", rotulo: "Prescrever", papeis: ["assistencial"] },
  { id: "dispensadas", rotulo: "Dispensadas" }
];

export async function render(el, app, sub) {
  if (app.unidade.tipo !== "hospital") {
    el.innerHTML = cabecalho("Farmácia") + cartao(
      `<p><b>${esc(app.unidade.nome)}</b> não tem internação nem farmácia hospitalar: não há prescrição para dispensar.</p>` +
      `<p class="mut">Troque a unidade no alto da tela (HGM, HMI ou HEM) para ver prescrições e dispensação. ` +
      `Material de aula prática e de pesquisa sai pelo Estoque, em requisição avulsa.</p>` +
      `<div class="acoes"><a class="go" href="#/estoque/avulsa">Ir para requisição avulsa</a></div>`, { titulo: "Sem farmácia hospitalar nesta unidade" });
    return;
  }
  const { ativa, corpo } = montarAbas(el, app, {
    id: "farmacia", titulo: "Farmácia", sub, abas: ABAS,
    lead: `Prescrições de <b>${esc(app.unidade.nome)}</b>. Dispensar baixa do estoque pelo lote que vence primeiro, no setor do leito e na conta do paciente.`
  });
  await ({ pendentes, prescrever, dispensadas })[ativa](corpo, app);
}

// ---------- Peças ----------
const chipsAlergia = alergias => (alergias || []).map(a => chip(`alérgico a ${a}`, "atencao")).join(" ");

const cabPrescricao = p => `<p class="mut">${br(p.data)} · ${esc(p.medico)} · leito ${esc(p.leito || "–")} · ${esc(p.descricaoSetor)} (CC ${esc(p.setor)}) · pront. ${esc(p.prontuario)}</p>` +
  (p.alergias.length ? `<p>${chipsAlergia(p.alergias)}</p>` : "");

const tabelaPrescricao = (p, comSaldo) => tabela({
  colunas: [
    { rotulo: "Medicamento", f: i => `${esc(i.descricao)}<span class="mut">${esc(i.produto)}</span>` },
    { rotulo: "Posologia", f: i => esc(i.posologia) },
    { rotulo: "Qtd.", n: true, f: i => `${num(i.quantidade)} ${esc(i.unidade)}` },
    ...(comSaldo ? [{ rotulo: "Estoque", f: i => i.falta ? chip(`falta (tem ${num(i.disponivel)})`, "critico") : chip(`ok (${num(i.disponivel)})`, "ok") }] : [])
  ],
  linhas: p.itens
});

// ---------- Pendentes (a farmácia dispensa; a equipe assistencial pode cancelar) ----------
async function pendentes(el, app) {
  const podeDispensar = app.pode(["farmacia"]), podeCancelar = app.pode(["assistencial"]);
  el.innerHTML = `<div id="r-fa"></div><div id="l-fa"></div>`;
  const res = el.querySelector("#r-fa"), lista = el.querySelector("#l-fa");
  let atual = [];

  const listar = () => carregar(lista, app, `${API}?status=pendente`, d => {
    atual = d.prescricoes;
    const semSaldo = atual.filter(p => !p.disponivel).length, foraDoLeito = atual.filter(p => !p.internado).length;
    lista.innerHTML = kpis([
      { rotulo: "Aguardando dispensação", valor: atual.length, tom: atual.length ? "atencao" : "ok" },
      { rotulo: "Com falta de estoque", valor: semSaldo, tom: semSaldo ? "critico" : "ok", detalhe: semSaldo ? "transferir de outra unidade ou comprar" : "tudo com saldo" },
      { rotulo: "Paciente já saiu", valor: foraDoLeito, tom: foraDoLeito ? "atencao" : "", detalhe: foraDoLeito ? "cancelar a prescrição" : "" }
    ]) + (atual.length ? atual.map(p => cartao(
      cabPrescricao(p) +
      (!p.internado ? `<p>${chip("paciente não está mais internado", "critico")}</p>` : "") +
      tabelaPrescricao(p, true) +
      (p.faltas ? `<p class="mut pre">${esc(p.faltas)}</p>` : "") +
      ((podeDispensar || podeCancelar) ? `<div class="acoes">` +
        (podeDispensar ? botao("Dispensar", { acao: "dispensar", "data-numero": p.numero }) : "") +
        (podeCancelar ? botao("Cancelar prescrição", { acao: "cancelar", classe: "sec", "data-numero": p.numero }) : "") + `</div>` : ""),
      { titulo: `Prescrição ${p.numero} · ${p.nomePaciente}`, tom: !p.internado || !p.disponivel ? "atencao" : "" })).join("")
      : vazio("Nenhuma prescrição aguardando dispensação nesta unidade."));
  });

  lista.addEventListener("click", async e => {
    const b = e.target.closest("[data-acao][data-numero]");
    if (!b) return;
    const p = atual.find(x => x.numero === b.dataset.numero);
    if (!p) return;
    const dispensar = b.dataset.acao === "dispensar";
    const pergunta = dispensar
      ? `Dispensar a prescrição ${p.numero} para ${p.nomePaciente} (leito ${p.leito})?\n\n${p.itens.map(i => `• ${i.descricao}: ${num(i.quantidade)} ${i.unidade}`).join("\n")}\n\n` +
        `Sai do estoque agora (TM 502), no centro de custo ${p.setor} ${p.descricaoSetor} e na conta do paciente.` +
        (p.disponivel ? "" : "\n\nAtenção: falta saldo. A API vai recusar e nada será gravado.")
      : `Cancelar a prescrição ${p.numero} de ${p.nomePaciente}?\nA farmácia não vai mais dispensá-la.`;
    if (!await app.confirmar(pergunta, dispensar ? { ok: "Dispensar" } : { ok: "Cancelar prescrição", cancelar: "Voltar", perigo: true })) return;
    const caminho = `${API}/${encodeURIComponent(p.numero)}/${dispensar ? "dispensar" : "cancelar"}`;
    const corpo = dispensar ? undefined : { motivo: "Cancelada pela equipe assistencial" };
    await comBotao(b, async () => {
      const r = await app.chamar("POST", caminho, corpo);
      mostrarResultado(res, { metodo: "POST", caminho, corpo, r,
        titulo: dispensar ? `Prescrição ${p.numero} dispensada` : `Prescrição ${p.numero} cancelada`,
        tituloErro: dispensar ? "Não dispensou" : "Não cancelou",
        sucesso: c => (dispensar ? `<p class="mut">Documento ${esc(c.documento)} · TM 502 · CC ${esc(c.centroCusto)} · paciente ${esc(p.prontuario)}</p>${tabelaItens(c.itens, "O que saiu de cada lote")}` : "") });
      if (r.status === 201) { app.toast(dispensar ? `Prescrição ${p.numero} dispensada` : `Prescrição ${p.numero} cancelada`, dispensar ? "ok" : "info"); await listar(); }
    });
  });

  await listar();
}

// ---------- Prescrever (paciente internado nesta unidade) ----------
let seqPosologia = 0;

// O bloco de itens do comum.js tem material + quantidade: aqui cada linha ganha também a posologia
function completarLinhas(form) {
  for (const l of form.querySelectorAll(".item-form")) {
    if (l.querySelector("[data-posologia]")) continue;
    const n = ++seqPosologia;
    const rot = l.querySelector("label");
    if (rot) rot.textContent = "Medicamento";
    const vazia = l.querySelector('select option[value=""]');
    if (vazia) vazia.textContent = "Escolha o medicamento…";
    l.insertAdjacentHTML("beforeend", `<div class="campo" style="grid-column:1/-1;margin-top:0"><label for="pos-${n}">Posologia</label>` +
      `<input id="pos-${n}" data-posologia type="text" maxlength="120" placeholder="Ex.: 1 ampola IV de 6/6 h se dor"></div>`);
  }
}

async function prescrever(el, app) {
  const d = await carregar(el, app, `${API}/pacientes`, () => {});
  if (!d) return;
  if (!d.pacientes.length) { el.innerHTML = vazio("Nenhum paciente internado nesta unidade agora."); return; }
  const opcoes = d.medicamentos.map(m => [m.produto, `${m.descricao} · disp. ${num(m.disponivel)} ${m.unidade}`]);
  el.innerHTML = `<form class="card" id="f-pr" novalidate>
    <p class="mut">Só para paciente internado nesta unidade. A API recusa medicamento a que o paciente é alérgico.</p>
    ${selecao({ id: "prontuario", rotulo: "Paciente internado", vazio: "Escolha o paciente…",
      opcoes: d.pacientes.map(p => [p.prontuario, `${p.leito} · ${p.nome} (pront. ${p.prontuario})`]) })}
    <div id="pr-info"></div>
    ${campo({ id: "medico", rotulo: "Médico prescritor", maxlength: "60", ajuda: "Vem o médico da internação; troque se for outro." })}
    ${blocoItens(opcoes, 1)}
    <div class="acoes">${botao("Gravar prescrição", { tipo: "submit" })}</div></form><div id="r-pr"></div>`;
  const f = el.querySelector("#f-pr"), alvo = el.querySelector("#r-pr"), info = el.querySelector("#pr-info");
  ligarItens(f, opcoes);
  completarLinhas(f);
  // Roda depois do "adicionar" do comum.js (registrado antes): a linha nova já existe
  f.querySelector("[data-adicionar]").addEventListener("click", () => completarLinhas(f));

  let medicoSugerido = "";
  f.prontuario.addEventListener("change", () => {
    const p = d.pacientes.find(x => x.prontuario === f.prontuario.value);
    info.innerHTML = p ? `<p class="mut" style="margin-top:6px">${esc(p.descricaoSetor)} · leito ${esc(p.leito)} · internado desde ${br(p.entrada)}${p.idade !== null ? ` · ${num(p.idade)} anos` : ""}</p>` +
      (p.alergias.length ? `<p>${chipsAlergia(p.alergias)}</p>` : `<p>${chip("sem alergia registrada", "ok")}</p>`) : "";
    if (p && (!f.medico.value.trim() || f.medico.value === medicoSugerido)) f.medico.value = medicoSugerido = p.medico;
  });

  f.addEventListener("submit", e => {
    e.preventDefault();
    comBotao(f.querySelector("[type=submit]"), async () => {
      // lerItens ignora linha sem medicamento; o mesmo filtro, na mesma ordem, acha a posologia de cada uma
      const linhas = [...f.querySelectorAll(".item-form")].filter(l => l.querySelector("select").value);
      const itens = lerItens(f).map((it, i) => ({ ...it, posologia: linhas[i].querySelector("[data-posologia]").value.trim() }));
      const corpo = { prontuario: f.prontuario.value, medico: f.medico.value.trim(), itens };
      const r = await app.chamar("POST", API, corpo);
      mostrarResultado(alvo, { metodo: "POST", caminho: API, corpo, r, titulo: `Prescrição ${r.corpo.numero || ""}`, tituloErro: "Não gravou a prescrição",
        sucesso: c => `<p class="mut">${esc(c.prescricao.nomePaciente)} · leito ${esc(c.prescricao.leito)} · ${esc(c.prescricao.medico)}</p>${tabelaPrescricao(c.prescricao, true)}` +
          `<div class="acoes"><a class="go" href="#/farmacia/pendentes">Ver pendentes da farmácia</a></div>` });
      if (r.status === 201) app.toast(`Prescrição ${r.corpo.numero} gravada`);
    });
  });
}

// ---------- Dispensadas e canceladas ----------
async function dispensadas(el, app) {
  el.innerHTML = `<div class="filtros">${selecao({ id: "status", rotulo: "Situação", opcoes: [["dispensada", "Dispensadas"], ["cancelada", "Canceladas"]], valor: "dispensada" })}
    ${selecao({ id: "dias", rotulo: "Período", opcoes: [["7", "7 dias"], ["30", "30 dias"], ["90", "90 dias"]], valor: "30" })}</div><div id="r-di"></div>`;
  const alvo = el.querySelector("#r-di"), status = el.querySelector("#status"), dias = el.querySelector("#dias");
  const consultar = () => carregar(alvo, app, `${API}?status=${status.value}&dias=${dias.value}`, d => {
    const ds = status.value === "dispensada";
    alvo.innerHTML = d.prescricoes.length ? d.prescricoes.map(p => cartao(
      cabPrescricao(p) +
      (ds ? `<p class="mut">Dispensada em ${br(p.dispensadaEm)} · documento ${esc(p.documento)} · TM 502</p>${tabelaPrescricao(p, false)}` +
            (p.movimentos.length ? tabelaItens(p.movimentos, "O que saiu de cada lote") : "")
          : `<p>${chip("cancelada", "")} ${p.motivoCancelamento ? esc(p.motivoCancelamento) : `<span class="mut">sem motivo informado</span>`}</p>${tabelaPrescricao(p, false)}`),
      { titulo: `Prescrição ${p.numero} · ${p.nomePaciente}` })).join("")
      : vazio(ds ? "Nenhuma prescrição dispensada no período. Dispense uma na aba Pendentes." : "Nenhuma prescrição cancelada no período.");
  });
  status.addEventListener("change", consultar);
  dias.addEventListener("change", consultar);
  await consultar();
}
