/*
 * Pessoas (RH): quadro de pessoal, ficha do funcionário (férias, afastamentos, ASO, plantões, desligamento),
 * painel de férias, saúde ocupacional e admissão.
 * Fontes Protheus equivalentes: GPEA010 (funcionários, SRA), GPEA050 (programação de férias, SRF), GPEM030 (férias),
 * GPEA240 (ausências, SR8), GPEM040 (rescisão, SRG/SRR) e MDTA200 (ASO, TMY).
 * O salário só aparece para RH e Gestão: a API nem manda para os outros perfis (LGPD).
 */
import { esc, br, num, moeda, chip, kpis, tabela, cartao, campo, area, selecao, botao, lerFormulario, vazio } from "../ui.js";
import { montarAbas, carregar, mostrarResultado, comBotao, deuCerto, podeAbrir } from "./comum.js";

const RH = ["rh"];
const ABAS = [
  { id: "quadro", rotulo: "Quadro de pessoal" },
  { id: "ficha", rotulo: "Ficha" },
  { id: "ferias", rotulo: "Férias", papeis: RH },
  { id: "saude", rotulo: "Saúde ocupacional", papeis: RH },
  { id: "admitir", rotulo: "Admitir", papeis: RH }
];
const SITUACAO = { ativo: ["ativo", "ok"], ferias: ["em férias", "info"], afastado: ["afastado", "atencao"], desligado: ["desligado", ""] };
const PERIODO = { vencida: ["vencida (dobro)", "critico"], "a-vencer": ["a vencer", "atencao"], "em-dia": ["em dia", "ok"] };
const DIAS_SEMANA = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const MOTIVO = { "pedido": "pedido de demissão", "sem-justa-causa": "dispensa sem justa causa", "justa-causa": "dispensa por justa causa" };
const decodificar = s => { try { return decodeURIComponent(s); } catch { return s; } };
const linkFicha = m => `#/rh/ficha/${encodeURIComponent(m)}`;
const diaSemana = iso => { const [a, m, d] = iso.split("-").map(Number); return new Date(a, m - 1, d).getDay(); };
const somaDias = (iso, n) => { const [a, m, d] = iso.split("-").map(Number); const x = new Date(a, m - 1, d + n); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`; };

let parametros = null; // GET /rh/parametros: funções, tipos de afastamento, motivos, setores com escala
async function carregarParametros(app) {
  if (parametros && parametros.filial === app.filial) return parametros;
  const r = await app.chamar("GET", "/api/hm/v1/rh/parametros");
  parametros = r.status === 200 ? { ...r.corpo, filial: app.filial } : null;
  return parametros;
}

export async function render(el, app, sub) {
  const { ativa, corpo } = montarAbas(el, app, {
    id: "rh", titulo: "Pessoas", sub, abas: ABAS,
    lead: `Quem trabalha em <b>${esc(app.unidade.nome)}</b>: contrato, férias, afastamentos, exames e plantões. ` +
      (app.pode(RH) ? "Admissão, férias e desligamento geram os títulos no financeiro." : "Salários ficam só com o RH.")
  });
  const resto = (sub || "").split("/").slice(1).map(decodificar);
  await ({ quadro, ficha, ferias, saude, admitir })[ativa](corpo, app, resto);
}

const situacaoChip = f => {
  const [txt, tom] = SITUACAO[f.situacao] || [f.situacao, ""];
  let h = chip(txt, tom);
  if (f.feriasVencidas) h += " " + chip("férias vencidas", "critico");
  else if (f.feriasAVencer) h += " " + chip("férias a vencer", "atencao");
  if (f.aso && f.aso.vencido) h += " " + chip("ASO vencido", "atencao");
  if (f.desligamento && f.situacao !== "desligado") h += `<span class="mut">sai em ${br(f.desligamento.data)}</span>`;
  return h;
};
const jornadaTexto = f => (f.plantao ? `12x36 · ${esc(f.plantao.rotulo)}` : esc(f.jornada));

// ---------- Quadro de pessoal ----------
async function quadro(el, app) {
  el.innerHTML = `<form class="filtros" id="f-q" role="search">
      ${campo({ id: "q", rotulo: "Nome ou matrícula", autocomplete: "off", maxlength: "60", placeholder: "Ex.: Andrade" })}
      ${selecao({ id: "setor", rotulo: "Setor", opcoes: [], vazio: "Todos" })}
      ${selecao({ id: "situacao", rotulo: "Situação", valor: "ativos", opcoes: [["ativos", "Ativos (inclui férias e afastados)"], ["ferias", "Em férias"], ["afastado", "Afastados"], ["desligado", "Desligados"], ["todos", "Todos"]] })}
    </form><div id="r-q"></div>`;
  const f = el.querySelector("#f-q"), alvo = el.querySelector("#r-q");
  const veSalario = app.pode(RH);
  let setoresCarregados = false;
  const consultar = () => {
    const q = new URLSearchParams({ situacao: f.situacao.value });
    if (f.setor.value) q.set("setor", f.setor.value);
    if (f.q.value.trim()) q.set("q", f.q.value.trim());
    return carregar(alvo, app, `/api/hm/v1/funcionarios?${q}`, d => {
      if (!setoresCarregados) {
        f.setor.insertAdjacentHTML("beforeend", d.setores.map(s => `<option value="${esc(s.centroCusto)}">${esc(s.descricao)}</option>`).join(""));
        setoresCarregados = true;
      }
      const t = d.totais;
      alvo.innerHTML = kpis([
        { rotulo: "Ativos", valor: t.ativos, detalhe: `${num(t.ativo)} trabalhando hoje` },
        { rotulo: "Em férias", valor: t.ferias, tom: t.ferias ? "info" : "" },
        { rotulo: "Afastados", valor: t.afastado, tom: t.afastado ? "atencao" : "" },
        { rotulo: "Desligados", valor: t.desligado }
      ]) + cartao(tabela({
        vazio: "Ninguém com esse filtro.",
        legenda: `${d.funcionarios.length} pessoa(s)`,
        colunas: [
          { rotulo: "Funcionário", f: x => `<a href="${linkFicha(x.matricula)}"><b>${esc(x.nome)}</b></a><span class="mut">matrícula ${esc(x.matricula)}${x.registro ? ` · ${esc(x.registro)}` : ""}</span>` },
          { rotulo: "Função e setor", f: x => `${esc(x.descricaoFuncao)}${x.especialidade ? ` <span class="mut">${esc(x.especialidade)}</span>` : ""}<span class="mut">${esc(x.descricaoCC)}</span>` },
          { rotulo: "Jornada", f: x => `${jornadaTexto(x)}<span class="mut">desde ${br(x.admissao)} · ${num(x.anosDeCasa)} ano(s)</span>` },
          ...(veSalario ? [{ rotulo: "Salário", n: true, f: x => moeda(x.salario) }] : []),
          { rotulo: "Situação", f: situacaoChip }
        ],
        linhas: d.funcionarios
      }), { titulo: "Quadro de pessoal" });
    });
  };
  let espera = null;
  f.addEventListener("input", e => { if (e.target === f.q) { clearTimeout(espera); espera = setTimeout(consultar, 300); } });
  f.addEventListener("change", e => { if (e.target !== f.q) consultar(); });
  f.addEventListener("submit", e => { e.preventDefault(); consultar(); });
  await consultar();
}

// ---------- Ficha ----------
async function ficha(el, app, [matricula]) {
  if (!matricula) {
    el.innerHTML = vazio("Escolha um funcionário no Quadro de pessoal (ou pela busca do alto) para ver a ficha.") +
      `<p><a class="go" href="#/rh/quadro">Ir para o quadro</a></p>`;
    return;
  }
  el.innerHTML = `<div id="r-f"></div><div id="r-acao"></div>`;
  const alvo = el.querySelector("#r-f"), res = el.querySelector("#r-acao");
  const caminho = `/api/hm/v1/funcionarios/${encodeURIComponent(matricula)}`;
  const recarregar = () => carregar(alvo, app, caminho, f => desenharFicha(alvo, res, app, f, recarregar));
  await recarregar();
}

function desenharFicha(alvo, res, app, f, recarregar) {
  const rh = app.pode(RH) && f.situacao !== "desligado" && !f.desligamento;
  alvo.innerHTML = cartao(
    `<p>${situacaoChip(f)}</p>
     <p><b>${esc(f.descricaoFuncao)}</b>${f.especialidade ? ` · ${esc(f.especialidade)}` : ""} · ${esc(f.descricaoCC)} <span class="mut">CC ${esc(f.centroCusto)}</span></p>
     <p class="mut">Matrícula ${esc(f.matricula)} · admissão ${br(f.admissao)} (${num(f.anosDeCasa)} ano(s)) · ${jornadaTexto(f)}${f.registro ? ` · ${esc(f.registro)}` : ""}</p>
     ${f.salario !== undefined ? `<p>Salário: <b>${moeda(f.salario)}</b></p>` : ""}
     <p class="mut">ASO: ${f.aso ? `${f.aso.apto ? "apto" : "<b>inapto</b>"} em ${br(f.aso.data)}, vale até ${br(f.aso.validade)}${f.aso.vencido ? " " + chip("vencido", "atencao") : ""}` : "sem ASO"} ·
       hepatite B: ${f.hepatiteB ? "vacinado" : chip("não registrada", "atencao")}</p>
     ${f.desligamento ? `<p>${chip(`desligamento em ${br(f.desligamento.data)}`, "")} <span class="mut">${esc(MOTIVO[f.desligamento.motivo] || f.desligamento.motivo)}${f.desligamento.bruto ? ` · rescisão ${moeda(f.desligamento.bruto)}` : ""}</span></p>` : ""}
     ${rh ? `<div class="acoes">${botao("Programar férias", { acao: "ferias", classe: "mini" })}${botao("Afastamento", { acao: "afastamento", classe: "mini" })}${botao("Registrar ASO", { acao: "aso", classe: "mini" })}${botao("Desligar", { acao: "desligar", classe: "mini" })}</div>` : ""}`,
    { titulo: f.nome }) +
    `<div class="grade">` +
    cartao(tabela({
      vazio: "Sem período aquisitivo depois da implantação do sistema.",
      legenda: "A cada 12 meses de casa, 30 dias. Depois do limite (fim do período concessivo), férias em dobro.",
      colunas: [
        { rotulo: "Período aquisitivo", f: p => `${br(p.inicio)} a ${br(p.fim)}${p.completo ? "" : `<span class="mut">em curso</span>`}` },
        { rotulo: "Limite", f: p => (p.completo ? br(p.limite) : "–") },
        { rotulo: "Saldo", n: true, f: p => `${num(p.saldo)} dia(s)<span class="mut">${p.gozos.length} parte(s)</span>` },
        { rotulo: "Situação", f: p => (PERIODO[p.situacao] ? chip(...PERIODO[p.situacao]) : `<span class="mut">${p.completo ? "quitado" : "adquirindo"}</span>`) }
      ], linhas: f.periodos }), { titulo: "Férias: períodos" }) +
    cartao(tabela({
      vazio: "Sem plantão nos próximos 14 dias.",
      colunas: [
        { rotulo: "Dia", f: p => `${DIAS_SEMANA[diaSemana(p.data)]} ${br(p.data)}` },
        { rotulo: "Plantão", f: p => `${esc(p.rotulo)}${p.tipo !== "escala" ? " " + chip(p.tipo === "extra" ? "extra" : "troca", "info") : ""}<span class="mut">${esc(p.descricaoSetor)}</span>` }
      ], linhas: f.proximosPlantoes }), { titulo: "Próximos plantões" }) +
    cartao(tabela({
      vazio: "Nenhuma férias lançada no sistema.",
      colunas: [
        { rotulo: "Férias", f: x => `${br(x.inicio)} a ${br(x.fim)}<span class="mut">${num(x.dias)} dia(s) · nº ${esc(x.numero)}${x.diasDobro ? ` · ${x.diasDobro} em dobro` : ""}</span>` },
        ...(f.salario !== undefined ? [{ rotulo: "Líquido", n: true, f: x => `${moeda(x.liquido)}<span class="mut">pago em ${br(x.pagamento)}</span>` }] : []),
        // A situação vale para todos os perfis; só o botão "Cancelar" é do RH
        { rotulo: "Situação", f: x => (x.status === "cancelada" ? chip("cancelada", "")
            : x.inicio > app.hoje ? chip("programada", "info") + (app.pode(RH) ? " " + botao("Cancelar", { acao: "cancelar-ferias", classe: "mini", "data-numero": x.numero, "aria-label": `Cancelar férias ${x.numero}` }) : "")
            : chip(x.fim < app.hoje ? "gozadas" : "em gozo", "ok")) }
      ], linhas: f.ferias }), { titulo: "Férias" }) +
    cartao(tabela({
      vazio: "Nenhum afastamento.",
      colunas: [
        { rotulo: "Afastamento", f: a => `${esc(a.descricaoTipo)}<span class="mut">nº ${esc(a.numero)}</span>` },
        { rotulo: "Período", f: a => `${br(a.inicio)} a ${br(a.fim)}<span class="mut">${num(a.dias)} dia(s)${a.tipo !== "maternidade" && a.dias > 15 ? " · INSS do 16º dia" : ""}</span>` }
      ], linhas: f.afastamentos }), { titulo: "Afastamentos" }) +
    (f.desligamento && f.desligamento.verbas ? cartao(tabela({
      colunas: [{ rotulo: "Verba", f: v => `${esc(v.descricao)}<span class="mut">${esc(v.referencia)}</span>` }, { rotulo: "Valor", n: true, f: v => moeda(v.valor) }],
      linhas: f.desligamento.verbas }) + `<p class="mut">Total bruto ${moeda(f.desligamento.bruto)}${f.desligamento.multaFgts ? ` · multa do FGTS (estimada) ${moeda(f.desligamento.multaFgts)}` : ""}</p>`,
      { titulo: "Rescisão" }) : "") +
    `</div>`;

  alvo.onclick = async e => {
    const b = e.target.closest("[data-acao]");
    if (!b) return;
    const acao = b.dataset.acao;
    if (acao === "cancelar-ferias") return cancelarFerias(res, app, b.dataset.numero, recarregar);
    const p = await carregarParametros(app);
    ({ ferias: formFerias, afastamento: formAfastamento, aso: formAso, desligar: formDesligar })[acao](res, app, f, p, recarregar);
  };
}

// Formulário curto que grava, mostra o resultado (com avisos da regra) e recarrega a ficha
function formulario(res, app, { titulo, tom = "", conteudo, caminho, corpo, confirmar, botaoTexto, perigo = false, recarregar, sucesso = () => "" }) {
  res.innerHTML = `<form class="card ${tom}" novalidate><h3>${esc(titulo)}</h3>${conteudo}
    <div class="acoes">${botao(botaoTexto, { tipo: "submit", classe: perigo ? "go perigo" : "go" })}${botao("Fechar", { acao: "fechar", classe: "sec" })}</div></form><div class="r-form"></div>`;
  const form = res.querySelector("form"), saida = res.querySelector(".r-form");
  const abridor = document.activeElement; // o botão da ficha que abriu: "Fechar" devolve o foco a ele
  form.querySelector("[data-acao=fechar]").addEventListener("click", () => {
    res.innerHTML = "";
    if (abridor && abridor.isConnected) abridor.focus();
  });
  const primeiro = form.querySelector("input,select,textarea");
  if (primeiro) primeiro.focus();
  form.addEventListener("submit", async e => {
    e.preventDefault();
    const c = corpo(lerFormulario(form));
    const pergunta = confirmar ? confirmar(c) : "";
    if (pergunta && !(await app.confirmar(pergunta, { ok: botaoTexto, perigo }))) return;
    await comBotao(form.querySelector("[type=submit]"), async () => {
      const r = await app.chamar("POST", caminho, c);
      mostrarResultado(saida, { metodo: "POST", caminho, corpo: c, r, titulo,
        sucesso: x => (x.avisos && x.avisos.length ? `<ul class="mut">${x.avisos.map(a => `<li>${esc(a)}</li>`).join("")}</ul>` : "") + sucesso(x) });
      if (deuCerto(r)) {
        app.toast(r.corpo.mensagem || "Gravado");
        form.remove();
        await recarregar();
        // o formulário (e o botão que tinha o foco) saiu: o foco vai para o resultado, não para o início da página
        const card = saida.querySelector(".card");
        if (card) { card.tabIndex = -1; card.focus({ preventScroll: true }); }
      }
    });
  });
  res.scrollIntoView({ block: "nearest", behavior: "smooth" });
}

function formFerias(res, app, f, p, recarregar) {
  // Sugestão: 30 dias depois de hoje (aviso da CLT art. 135), numa segunda-feira
  let inicio = somaDias(app.hoje, 30);
  while (diaSemana(inicio) !== 1) inicio = somaDias(inicio, 1);
  const saldo = f.periodos.filter(x => x.completo && x.saldo > 0);
  formulario(res, app, {
    titulo: `Programar férias de ${f.nome}`, botaoTexto: "Programar férias", recarregar,
    caminho: `/api/hm/v1/funcionarios/${encodeURIComponent(f.matricula)}/ferias`,
    conteudo: `<p class="mut">${saldo.length ? `Saldo: ${saldo.map(x => `${x.saldo} dia(s) do período ${br(x.inicio)} (limite ${br(x.limite)})`).join("; ")}.` : "Sem período aquisitivo completo com saldo."}
        Até 3 partes; uma com 14 dias ou mais e as outras com 5 ou mais. Quem faz 44h não começa na sexta nem no sábado.</p>
      <div class="linha">${campo({ id: "inicio", rotulo: "Início", tipo: "date", valor: inicio, min: app.hoje })}
      ${campo({ id: "dias", rotulo: "Dias", tipo: "number", valor: saldo.length ? Math.min(30, saldo[0].saldo) : 30, min: "5", max: "30", inputmode: "numeric" })}</div>`,
    corpo: v => ({ inicio: v.inicio, dias: v.dias === "" ? 0 : v.dias }),
    sucesso: x => `<p>Líquido ${moeda(x.ferias.liquido)} (bruto ${moeda(x.ferias.bruto)}: férias ${moeda(x.ferias.ferias)} + 1/3 ${moeda(x.ferias.terco)}${x.ferias.dobra ? ` + dobra ${moeda(x.ferias.dobra)}` : ""}) · pagamento em ${br(x.ferias.pagamento)}, título ${esc(x.ferias.titulo)}</p>` +
      (x.plantoesDescobertos.length && podeAbrir(app, "#/escala") ? `<p><a href="#/escala/${esc(x.plantoesDescobertos[0].setor)}">Cobrir os plantões na escala</a></p>` : "")
  });
}

function formAfastamento(res, app, f, p, recarregar) {
  formulario(res, app, {
    titulo: `Afastamento de ${f.nome}`, botaoTexto: "Registrar afastamento", recarregar, tom: "atencao",
    caminho: `/api/hm/v1/funcionarios/${encodeURIComponent(f.matricula)}/afastamentos`,
    conteudo: `<p class="mut">Doença e acidente: a empresa paga os 15 primeiros dias; do 16º em diante, o INSS. Licença-maternidade: ${p ? p.regras.diasMaternidade : 120} dias.</p>
      <div class="linha">${selecao({ id: "tipo", rotulo: "Tipo", opcoes: Object.entries(p ? p.tiposAfastamento : { doenca: "Doença" }) })}
      ${campo({ id: "inicio", rotulo: "Início", tipo: "date", valor: app.hoje })}
      ${campo({ id: "dias", rotulo: "Dias", tipo: "number", valor: 3, min: "1", max: "365", inputmode: "numeric" })}</div>`,
    corpo: v => ({ tipo: v.tipo, inicio: v.inicio, dias: v.dias === "" ? 0 : v.dias })
  });
  const tipo = res.querySelector("#tipo"), dias = res.querySelector("#dias");
  tipo.addEventListener("change", () => { if (tipo.value === "maternidade" && p) dias.value = p.regras.diasMaternidade; });
}

function formAso(res, app, f, p, recarregar) {
  formulario(res, app, {
    titulo: `ASO periódico de ${f.nome}`, botaoTexto: "Registrar ASO", recarregar,
    caminho: `/api/hm/v1/funcionarios/${encodeURIComponent(f.matricula)}/aso`,
    conteudo: `<div class="linha">${campo({ id: "data", rotulo: "Data do exame", tipo: "date", valor: app.hoje, max: app.hoje })}
      ${selecao({ id: "apto", rotulo: "Resultado", opcoes: [["sim", "Apto"], ["nao", "Inapto (sai da escala)"]] })}</div>
      ${f.hepatiteB ? "" : `<label class="check"><input type="checkbox" name="hepatiteB" id="hepatiteB"> Vacina de hepatite B aplicada (NR-32)</label>`}`,
    corpo: v => ({ data: v.data, apto: v.apto === "sim", ...(v.hepatiteB ? { hepatiteB: true } : {}) }),
    confirmar: c => (c.apto ? "" : `Registrar ${f.nome} como INAPTO?\nA pessoa sai da escala até um novo exame.`)
  });
}

function formDesligar(res, app, f, p, recarregar) {
  formulario(res, app, {
    titulo: `Desligamento de ${f.nome}`, botaoTexto: "Desligar", perigo: true, tom: "critico", recarregar,
    caminho: `/api/hm/v1/funcionarios/${encodeURIComponent(f.matricula)}/desligamento`,
    conteudo: `<p class="mut">Calcula a rescisão (saldo de salário, aviso prévio, férias, 13º e multa do FGTS) e gera o título a pagar em até 10 dias (CLT art. 477 §6). Valores brutos e simplificados.</p>
      <div class="linha">${selecao({ id: "motivo", rotulo: "Motivo", opcoes: Object.entries(p ? p.motivosDesligamento : {}) })}
      ${campo({ id: "data", rotulo: "Último dia", tipo: "date", valor: app.hoje })}</div>`,
    corpo: v => ({ motivo: v.motivo, data: v.data }),
    // o motivo muda a rescisão inteira (aviso, multa): a confirmação diz qual foi escolhido
    confirmar: c => `Desligar ${f.nome} em ${br(c.data)}?\nMotivo: ${(p && p.motivosDesligamento[c.motivo]) || c.motivo}.\nGera a rescisão no contas a pagar. Não dá para desfazer pelo app.`,
    sucesso: x => `<p>Rescisão: <b>${moeda(x.rescisao.bruto)}</b> até ${br(x.rescisao.vencimento)} (título ${esc(x.rescisao.titulo)})${x.rescisao.multaFgts ? ` · multa do FGTS ${moeda(x.rescisao.multaFgts)}` : ""}</p>`
  });
}

async function cancelarFerias(res, app, numero, recarregar) {
  if (!(await app.confirmar(`Cancelar as férias ${numero}?\nO título a pagar delas é excluído.`, { ok: "Cancelar férias", cancelar: "Voltar", perigo: true }))) return;
  const caminho = `/api/hm/v1/ferias/${encodeURIComponent(numero)}/cancelar`;
  const r = await app.chamar("POST", caminho, {});
  mostrarResultado(res, { metodo: "POST", caminho, corpo: {}, r, titulo: `Férias ${numero}` });
  if (deuCerto(r)) { app.toast("Férias canceladas"); await recarregar(); }
}

// ---------- Painel de férias ----------
async function ferias(el, app) {
  el.innerHTML = `<div id="r-fe"></div>`;
  const alvo = el.querySelector("#r-fe");
  await carregar(alvo, app, "/api/hm/v1/ferias", d => {
    const t = d.totais;
    alvo.innerHTML = kpis([
      { rotulo: "Férias vencidas", valor: t.vencidas, tom: t.vencidas ? "critico" : "ok", detalhe: "pagamento em dobro (CLT art. 137)" },
      { rotulo: "A vencer em 60 dias", valor: t.aVencer, tom: t.aVencer ? "atencao" : "ok" },
      { rotulo: "Em gozo hoje", valor: t.emGozo },
      { rotulo: "Programadas", valor: t.programadas }
    ]) + cartao(tabela({
      vazio: "Ninguém com saldo de férias de período completo.",
      colunas: [
        { rotulo: "Funcionário", f: p => `<a href="${linkFicha(p.matricula)}"><b>${esc(p.nome)}</b></a><span class="mut">${esc(p.descricaoCC)} · ${esc(p.jornada)}</span>` },
        { rotulo: "Período", f: p => `${br(p.inicio)} a ${br(p.fim)}<span class="mut">${num(p.saldo)} dia(s) de saldo · ${p.partes} parte(s) usada(s)</span>` },
        { rotulo: "Limite", f: p => `${br(p.limite)}<span class="mut">${p.diasParaVencer < 0 ? `venceu há ${-p.diasParaVencer} dia(s)` : `faltam ${p.diasParaVencer} dia(s)`}</span>` },
        { rotulo: "Situação", f: p => chip(...(PERIODO[p.situacao] || [p.situacao, ""])) + `<span class="mut"><a href="${linkFicha(p.matricula)}">programar na ficha</a></span>` }
      ], linhas: d.pendentes }), { titulo: "Saldo de férias (períodos completos)" }) +
      cartao(tabela({
        vazio: "Nenhuma férias programada ou em gozo.",
        colunas: [
          { rotulo: "Funcionário", f: p => `<a href="${linkFicha(p.matricula)}">${esc(p.nome)}</a><span class="mut">${esc(p.descricaoCC)}</span>` },
          { rotulo: "Férias", f: p => `${br(p.inicio)} a ${br(p.fim)}<span class="mut">${num(p.dias)} dia(s) · nº ${esc(p.numero)}</span>` },
          { rotulo: "Líquido", n: true, f: p => `${moeda(p.liquido)}<span class="mut">pagamento ${br(p.pagamento)} · título ${esc(p.titulo)}</span>` },
          { rotulo: "Situação", f: p => chip(p.emGozo ? "em gozo" : "programada", p.emGozo ? "ok" : "info") }
        ], linhas: d.programadas }), { titulo: "Programadas e em gozo" });
  });
}

// ---------- Saúde ocupacional (ASO e vacina) ----------
async function saude(el, app) {
  el.innerHTML = `<div id="r-s"></div>`;
  const alvo = el.querySelector("#r-s");
  await carregar(alvo, app, "/api/hm/v1/funcionarios?situacao=ativos", d => {
    const hoje = app.hoje, em30 = somaDias(hoje, 30);
    const SAUDE = ["enfermeiro", "tecnico", "medico", "fisioterapia", "laboratorio"];
    const vencidos = d.funcionarios.filter(f => !f.aso || f.aso.validade < hoje);
    const vencendo = d.funcionarios.filter(f => f.aso && f.aso.validade >= hoje && f.aso.validade <= em30);
    const inaptos = d.funcionarios.filter(f => f.aso && !f.aso.apto);
    const semVacina = d.funcionarios.filter(f => !f.hepatiteB && SAUDE.includes(f.grupo));
    const lista = [...vencidos, ...inaptos, ...vencendo, ...semVacina].filter((f, i, a) => a.findIndex(x => x.matricula === f.matricula) === i);
    alvo.innerHTML = kpis([
      { rotulo: "ASO vencido", valor: vencidos.length, tom: vencidos.length ? "atencao" : "ok", detalhe: "não pode assumir plantão" },
      { rotulo: "ASO vence em 30 dias", valor: vencendo.length },
      { rotulo: "Inaptos", valor: inaptos.length, tom: inaptos.length ? "critico" : "" },
      { rotulo: "Sem hepatite B", valor: semVacina.length, tom: semVacina.length ? "atencao" : "ok", detalhe: "NR-32" }
    ]) + cartao(tabela({
      vazio: "✓ Todos com ASO em dia e vacina registrada.",
      legenda: "Abra a ficha para registrar o exame ou a vacina",
      colunas: [
        { rotulo: "Funcionário", f: f => `<a href="${linkFicha(f.matricula)}"><b>${esc(f.nome)}</b></a><span class="mut">${esc(f.descricaoFuncao)} · ${esc(f.descricaoCC)}</span>` },
        { rotulo: "ASO", f: f => (f.aso ? `${f.aso.apto ? "apto" : chip("inapto", "critico")} · vale até ${br(f.aso.validade)}` + (f.aso.validade < hoje ? " " + chip("vencido", "atencao") : f.aso.validade <= em30 ? " " + chip("vence logo", "info") : "") : chip("sem ASO", "atencao")) },
        { rotulo: "Hepatite B", f: f => (f.hepatiteB ? chip("vacinado", "ok") : SAUDE.includes(f.grupo) ? chip("não registrada", "atencao") : `<span class="mut">não exigida</span>`) }
      ], linhas: lista }), { titulo: "Pendências de saúde ocupacional" });
  });
}

// ---------- Admissão ----------
async function admitir(el, app) {
  el.innerHTML = `<div id="r-adm"></div>`;
  const alvo = el.querySelector("#r-adm");
  const p = await carregarParametros(app);
  if (!p) { alvo.innerHTML = vazio("Não foi possível carregar as funções."); return; }
  const funcoes = Object.entries(p.funcoes).map(([c, x]) => [c, `${x.desc} (piso ${moeda(x.piso)})`]);
  const escala = new Set(p.escala.map(s => s.setor));
  const ccs = Object.entries(app.cad.ccs[app.filial] || {}).filter(([, c]) => c.classe === "2" && !c.bloq)
    .map(([c, x]) => [c, `${c} · ${x.desc}${escala.has(c) ? " (tem escala 12x36)" : ""}`]);
  alvo.innerHTML = `<form class="card" id="f-adm" novalidate><h3>Admissão</h3>
    <p class="mut">Matrícula automática. O salário não pode ficar abaixo do piso da função, quem tem conselho precisa do registro e ninguém começa sem o ASO admissional.</p>
    ${campo({ id: "nome", rotulo: "Nome completo", maxlength: "60", autocomplete: "off" })}
    <div class="linha">${selecao({ id: "funcao", rotulo: "Função", opcoes: funcoes, vazio: "Escolha…" })}
    ${selecao({ id: "centroCusto", rotulo: "Setor", opcoes: ccs, vazio: "Escolha…" })}</div>
    <div class="linha">${campo({ id: "admissao", rotulo: "Admissão", tipo: "date", valor: somaDias(app.hoje, 1) })}
    ${campo({ id: "salario", rotulo: "Salário (R$)", tipo: "number", min: "0.01", step: "0.01", inputmode: "decimal" })}</div>
    <div class="linha">${selecao({ id: "jornada", rotulo: "Jornada", opcoes: [["44h", "44 horas semanais"], ["12x36", "12x36 (plantão)"]] })}
    ${selecao({ id: "turno", rotulo: "Turno do plantão", opcoes: [["D", "Diurno (7h às 19h)"], ["N", "Noturno (19h às 7h)"]], disabled: true })}
    ${campo({ id: "primeiroPlantao", rotulo: "Primeiro plantão", tipo: "date", valor: somaDias(app.hoje, 1), disabled: true })}</div>
    <div class="linha">${campo({ id: "registro", rotulo: "Registro no conselho", placeholder: "Ex.: COREN 123456", maxlength: "30" })}
    ${campo({ id: "especialidade", rotulo: "Especialidade (médicos e professores)", maxlength: "40" })}
    ${campo({ id: "asoAdmissional", rotulo: "ASO admissional (data)", tipo: "date", valor: app.hoje })}</div>
    <label class="check"><input type="checkbox" name="hepatiteB" id="hepatiteB" checked> Vacina de hepatite B em dia (NR-32)</label>
    <div class="acoes">${botao("Admitir", { tipo: "submit" })}</div></form><div id="r-adm-res"></div>`;
  const f = alvo.querySelector("#f-adm"), res = alvo.querySelector("#r-adm-res");
  const ajustar = () => {
    const plant = f.jornada.value === "12x36";
    f.turno.disabled = !plant;
    f.primeiroPlantao.disabled = !plant;
    if (f.funcao.value && !f.salario.value) f.salario.value = p.funcoes[f.funcao.value].piso;
  };
  f.addEventListener("change", ajustar);
  f.addEventListener("submit", async e => {
    e.preventDefault();
    const v = lerFormulario(f);
    const corpo = { nome: v.nome, funcao: v.funcao, centroCusto: v.centroCusto, admissao: v.admissao, salario: v.salario === "" ? 0 : v.salario,
                    jornada: v.jornada, asoAdmissional: v.asoAdmissional, registro: v.registro, especialidade: v.especialidade, hepatiteB: v.hepatiteB };
    if (v.jornada === "12x36") Object.assign(corpo, { turno: v.turno, primeiroPlantao: v.primeiroPlantao });
    await comBotao(f.querySelector("[type=submit]"), async () => {
      const r = await app.chamar("POST", "/api/hm/v1/funcionarios", corpo);
      mostrarResultado(res, { metodo: "POST", caminho: "/api/hm/v1/funcionarios", corpo, r, titulo: "Admissão",
        sucesso: x => (x.avisos.length ? `<ul class="mut">${x.avisos.map(a => `<li>${esc(a)}</li>`).join("")}</ul>` : "") +
          `<p><a href="${linkFicha(x.matricula)}">Abrir a ficha de ${esc(x.funcionario.nome)} (matrícula ${esc(x.matricula)})</a></p>` });
      if (deuCerto(r)) { app.toast(`Admitido: matrícula ${r.corpo.matricula}`); f.reset(); ajustar(); }
    });
  });
}
