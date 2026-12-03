/*
 * Folha de pagamento: prévia da competência (calculada na hora), fechamento (grava a foto e gera no financeiro o
 * líquido e as guias), holerites (só RH e Gestão: LGPD) e os parâmetros usados no cálculo.
 * No Protheus: GPEM020 (cálculo), SRC/SRD (movimento e histórico), GPEM650/GPEM670 (títulos no financeiro),
 * tabelas S001 (INSS) e S002 (IRRF) no RCB/RCC.
 */
import { esc, br, num, moeda, pct, chip, kpis, tabela, cartao, barras, botao, selecao, campo, vazio } from "../ui.js";
import { montarAbas, carregar, mostrarResultado, deuCerto, podeAbrir } from "./comum.js";

const RH = ["rh"];
const ABAS = [
  { id: "resumo", rotulo: "Competência" },
  { id: "holerites", rotulo: "Holerites", papeis: RH },
  { id: "parametros", rotulo: "Parâmetros" }
];
const TIPO_TITULO = { liquido: "Líquido dos salários", fgts: "Guia do FGTS", inss: "Guia do INSS", irrf: "Guia do IRRF" };
const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const nomeComp = c => `${MESES[Number(c.slice(5, 7)) - 1]}/${c.slice(0, 4)}`;
let competenciaEscolhida = "";

export async function render(el, app, sub) {
  const { ativa, corpo } = montarAbas(el, app, {
    id: "folha", titulo: "Folha de pagamento", sub, abas: ABAS,
    lead: `Folha de <b>${esc(app.unidade.nome)}</b>. Enquanto aberta, é uma prévia que muda com férias, afastamentos e plantões extras. ` +
      `Fechar grava a foto e gera no contas a pagar o líquido (5º dia útil) e as guias (dia 20).`
  });
  await ({ resumo, holerites, parametros })[ativa](corpo, app);
}

const seletor = (d, extra = "") => `<form class="filtros" id="f-comp">${selecao({
  id: "competencia", rotulo: "Competência",
  valor: d.competencia,
  opcoes: d.competencias.slice().reverse().map(c => [c.competencia, `${nomeComp(c.competencia)} · ${c.status === "fechada" ? "fechada" : "aberta"}`])
})}${extra}</form>`;

function ligarSeletor(el, recarregar) {
  const f = el.querySelector("#f-comp");
  f.addEventListener("change", e => { if (e.target.name === "competencia") { competenciaEscolhida = e.target.value; recarregar(); } });
  f.addEventListener("submit", e => e.preventDefault());
}

const caminhoFolha = () => `/api/hm/v1/folha${competenciaEscolhida ? `?competencia=${encodeURIComponent(competenciaEscolhida)}` : ""}`;

// ---------- Competência: totais, custo por setor, títulos, fechar e reabrir ----------
async function resumo(el, app) {
  el.innerHTML = `<div id="r-fo"></div><div id="r-fo-acao"></div>`;
  const alvo = el.querySelector("#r-fo"), res = el.querySelector("#r-fo-acao");
  const recarregar = () => carregar(alvo, app, caminhoFolha(), d => {
    const t = d.totais, fechada = d.status === "fechada";
    const ultimaFechada = d.competencias.filter(c => c.status === "fechada").map(c => c.competencia).pop();
    const primeiraAberta = d.competencias.find(c => c.status === "aberta");
    const podeFechar = app.pode(RH) && !fechada && primeiraAberta && primeiraAberta.competencia === d.competencia;
    const podeReabrir = app.pode(RH) && fechada && ultimaFechada === d.competencia;
    const encargos = t.fgts + t.patronal;
    alvo.innerHTML = seletor(d) +
      `<p>${fechada ? chip(`fechada em ${br(d.fechadaEm)}`, "ok") : chip("prévia: calculada agora", "info")}
        <span class="mut">Salário mínimo de ${d.tabela.ano}: ${moeda(d.tabela.salarioMinimo)}${d.feriasNoMes.quantidade ? ` · ${d.feriasNoMes.quantidade} recibo(s) de férias pago(s) no mês (${moeda(d.feriasNoMes.liquido)} líquido), fora desta folha` : ""}</span></p>` +
      kpis([
        { rotulo: "Funcionários", valor: t.funcionarios },
        { rotulo: "Bruto", valor: t.bruto, formato: "moeda", detalhe: moeda(t.bruto) },
        { rotulo: "Líquido", valor: t.liquido, formato: "moeda", detalhe: `${moeda(t.liquido)} · INSS ${moeda(t.inss)} · IRRF ${moeda(t.irrf)}` },
        { rotulo: "Encargos", valor: encargos, formato: "moeda", detalhe: `FGTS ${moeda(t.fgts)} · patronal ${moeda(t.patronal)}` },
        { rotulo: "Custo da empresa", valor: t.custoEmpresa, formato: "moeda", detalhe: `${moeda(t.custoEmpresa)}${t.bruto ? ` · encargos de ${pct((encargos / t.bruto) * 100)} sobre o bruto` : ""}` }
      ]) +
      `<div class="grade">` +
      cartao(barras({ titulo: "Custo da empresa por setor (bruto + FGTS + patronal)", formato: "moeda", rotuloItem: "Setor",
        dados: d.porCC.map(c => ({ rotulo: c.descricao, valor: c.custoEmpresa, detalhe: `${c.funcionarios} pessoa(s) · bruto ${moeda(c.bruto)}` })) }) +
        (podeAbrir(app, "#/custos") ? `<p class="mut">Esse custo entra no rateio da tela <a href="#/custos">Custos</a> e no lançamento contábil da folha.</p>` : ""),
        { titulo: "Por setor" }) +
      cartao(fechada
        ? tabela({
          vazio: "A folha não gerou título.",
          colunas: [
            { rotulo: "Título", f: x => `${esc(TIPO_TITULO[x.tipo] || x.tipo)}<span class="mut">nº ${esc(x.numero)}</span>` },
            { rotulo: "Vencimento", f: x => br(x.vencimento) },
            { rotulo: "Valor", n: true, f: x => moeda(x.valor) }
          ],
          linhas: d.titulos }) + (podeAbrir(app, "#/financeiro") ? `<p><a href="#/financeiro/pagar">Ver no contas a pagar</a></p>` : "")
        : `<p class="mut">Ao fechar, vão para o contas a pagar:</p><ul class="mut">
            <li>líquido dos salários: ${moeda(t.liquido)}, no 5º dia útil do mês seguinte (CLT art. 459 §1);</li>
            <li>FGTS (8%): ${moeda(t.fgts)}, dia 20;</li>
            <li>INSS dos empregados e da empresa: ${moeda(t.inss + t.patronal)}, dia 20;</li>
            <li>IRRF: ${moeda(t.irrf)}, dia 20.</li></ul>
            <p class="mut">Dia que cai no fim de semana antecipa. Feriados ainda não entram (checklist).</p>`,
        { titulo: fechada ? "Títulos gerados" : "O que o fechamento gera" }) +
      `</div>` +
      (podeFechar || podeReabrir ? `<div class="acoes">${podeFechar ? botao(`Fechar a folha de ${nomeComp(d.competencia)}`, { acao: "fechar" }) : ""}${podeReabrir ? botao("Reabrir a folha", { acao: "reabrir", classe: "sec" }) : ""}</div>` : "") +
      (app.pode(RH) && !fechada && primeiraAberta && primeiraAberta.competencia !== d.competencia
        ? `<p class="mut">As folhas fecham em ordem: feche antes ${nomeComp(primeiraAberta.competencia)}.</p>` : "");
    ligarSeletor(alvo, recarregar);
    alvo.onclick = async e => {
      const b = e.target.closest("[data-acao]");
      if (!b) return;
      const fechar = b.dataset.acao === "fechar";
      const pergunta = fechar
        ? `Fechar a folha de ${nomeComp(d.competencia)}?\nGera ${moeda(t.liquido)} de líquido e as guias no contas a pagar.`
        : `Reabrir a folha de ${nomeComp(d.competencia)}?\nOs títulos dela são excluídos do contas a pagar.`;
      if (!(await app.confirmar(pergunta, { ok: fechar ? "Fechar folha" : "Reabrir", perigo: !fechar }))) return;
      const caminho = `/api/hm/v1/folha/${encodeURIComponent(d.competencia)}/${fechar ? "fechar" : "reabrir"}`;
      b.disabled = true;
      const r = await app.chamar("POST", caminho, {});
      mostrarResultado(res, { metodo: "POST", caminho, corpo: {}, r, titulo: fechar ? "Folha fechada" : "Folha reaberta" });
      if (deuCerto(r)) { app.toast(r.corpo.mensagem); competenciaEscolhida = d.competencia; await recarregar(); } else b.disabled = false;
    };
  });
  await recarregar();
}

// ---------- Holerites (LGPD: só RH e Gestão) ----------
async function holerites(el, app) {
  el.innerHTML = `<div id="r-ho"></div>`;
  const alvo = el.querySelector("#r-ho");
  const recarregar = () => carregar(alvo, app, caminhoFolha(), d => {
    if (!d.holerites) { alvo.innerHTML = vazio("Holerites só para RH e Gestão."); return; }
    alvo.innerHTML = seletor(d, campo({ id: "q", rotulo: "Nome", autocomplete: "off", maxlength: "60", placeholder: "Filtrar" })) +
      `<p>${d.status === "fechada" ? chip("folha fechada", "ok") : chip("prévia", "info")} <span class="mut">Clique no nome para abrir o holerite.</span></p><div id="lista-ho"></div>`;
    const lista = alvo.querySelector("#lista-ho"), q = alvo.querySelector("#q");
    const desenhar = () => {
      const termo = q.value.trim().toLowerCase();
      const linhas = d.holerites.filter(h => !termo || h.nome.toLowerCase().includes(termo) || h.matricula.includes(termo));
      lista.innerHTML = cartao(tabela({
        vazio: "Ninguém com esse nome.",
        legenda: `${linhas.length} holerite(s)`,
        colunas: [
          { rotulo: "Funcionário", f: h => `<details class="holerite"><summary>${esc(h.nome)}</summary>${holerite(h)}</details><span class="mut">${esc(h.funcao)} · ${esc(h.jornada)}</span>` },
          { rotulo: "Dias", n: true, f: h => `${h.diasPagos}${h.diasFerias || h.diasINSS ? `<span class="mut">${h.diasFerias ? `${h.diasFerias} férias` : ""}${h.diasFerias && h.diasINSS ? " · " : ""}${h.diasINSS ? `${h.diasINSS} INSS` : ""}</span>` : ""}` },
          { rotulo: "Bruto", n: true, f: h => moeda(h.bruto) },
          { rotulo: "Descontos", n: true, f: h => moeda(h.inss + h.irrf) },
          { rotulo: "Líquido", n: true, f: h => `<b>${moeda(h.liquido)}</b>` }
        ],
        linhas
      }), { titulo: `Holerites de ${nomeComp(d.competencia)}` });
    };
    q.addEventListener("input", desenhar);
    ligarSeletor(alvo, recarregar);
    desenhar();
  });
  await recarregar();
}

// A API fala sem acento (contrato ASCII); no holerite, o texto de gente
const VERBA = { "001": "Salário", "004": "Horas extras 50% (plantão extra)" };
const acentuar = r => r.replace("plantao(oes)", "plantão(ões)");
const holerite = h => `<table class="holerite-tab"><tbody>
  ${h.proventos.map(v => `<tr><td>${esc(v.codigo)} ${esc(VERBA[v.codigo] || v.descricao)}<span class="mut">${esc(acentuar(v.referencia))}</span></td><td class="n">${moeda(v.valor)}</td></tr>`).join("")}
  ${h.descontos.map(v => `<tr><td>${esc(v.codigo)} ${esc(v.descricao)}</td><td class="n">− ${moeda(v.valor)}</td></tr>`).join("")}
  <tr><td><b>Líquido</b></td><td class="n"><b>${moeda(h.liquido)}</b></td></tr>
  <tr><td><span class="mut">FGTS (depósito, não desconta)</span></td><td class="n"><span class="mut">${moeda(h.fgts)}</span></td></tr></tbody></table>`;
// (o "mut" vai num span: a tabela do holerite fica dentro de outra célula, e a regra "td .mut" tornaria a
//  própria célula um bloco, jogando o valor do FGTS para a linha de baixo)

// ---------- Parâmetros do cálculo ----------
async function parametros(el, app) {
  el.innerHTML = `<div id="r-pa"></div>`;
  const alvo = el.querySelector("#r-pa");
  await carregar(alvo, app, "/api/hm/v1/rh/parametros", p => {
    const t = p.tabela, r = p.regras;
    let anterior = 0;
    const faixasInss = t.inss.map(([ate, aliq]) => { const de = anterior; anterior = ate; return { de, ate, aliq }; });
    anterior = 0;
    const faixasIrrf = t.irrf.faixas.map(([ate, aliq, deducao]) => { const de = anterior; anterior = ate; return { de, ate, aliq, deducao }; });
    alvo.innerHTML = `<div class="grade">` +
      cartao(tabela({
        legenda: `Desconto do empregado, progressivo (cada faixa só sobre a parte do salário dentro dela). Salário mínimo ${moeda(t.salarioMinimo)}.`,
        colunas: [
          { rotulo: "Faixa de salário", f: x => `${moeda(x.de === 0 ? 0 : x.de + 0.01)} a ${moeda(x.ate)}` },
          { rotulo: "Alíquota", n: true, f: x => pct(x.aliq * 100) }
        ],
        linhas: faixasInss }) + `<p class="mut">Acima do teto, o desconto para no valor do teto.</p>`, { titulo: `INSS ${t.ano}` }) +
      cartao(tabela({
        legenda: `Base = bruto − INSS, ou bruto − ${moeda(t.irrf.simplificado)} (desconto simplificado), o que for melhor. Dependentes ainda não entram.`,
        colunas: [
          { rotulo: "Base de cálculo", f: x => (x.ate === null ? `acima de ${moeda(x.de)}` : `${x.de === 0 ? "até" : `${moeda(x.de + 0.01)} a`} ${moeda(x.ate)}`) },
          { rotulo: "Alíquota", n: true, f: x => (x.aliq ? pct(x.aliq * 100) : "isento") },
          { rotulo: "Dedução", n: true, f: x => (x.deducao ? moeda(x.deducao) : "–") }
        ],
        linhas: faixasIrrf }) +
        (t.irrf.redutor ? `<p class="mut">Redutor da Lei 15.270/2025: até R$ 5.000,00 de rendimento o imposto zera; de R$ 5.000,01 a R$ 7.350,00 cai aos poucos.</p>` : ""),
        { titulo: `IRRF ${t.ano} (mensal)` }) +
      cartao(`<ul class="regras">
        <li><b>Hora:</b> salário ÷ ${r.divisor["44h"]} (44h) ou ÷ ${r.divisor["12x36"]} (12x36)</li>
        <li><b>Adicional noturno:</b> ${pct(r.adicionalNoturno * 100)} sobre 8 horas noturnas por plantão (CLT art. 73)</li>
        <li><b>Hora extra:</b> ${pct(r.adicionalHoraExtra * 100)} a mais (plantão extra = 12 horas)</li>
        <li><b>Insalubridade:</b> grau da função × salário mínimo (CLT art. 192)</li>
        <li><b>FGTS:</b> ${pct(r.fgts * 100)} do bruto, dia 20 · <b>INSS patronal:</b> ${pct(r.patronal * 100)}</li>
        <li><b>Férias:</b> aviso de ${r.avisoFerias} dias, pagamento até 2 dias antes (CLT art. 145), 1/3 a mais e dobra depois do limite</li>
        <li><b>Afastamento:</b> a empresa paga 15 dias; do 16º em diante, o INSS · maternidade ${r.diasMaternidade} dias</li>
        <li><b>Rescisão:</b> paga em até ${r.prazoRescisao} dias · <b>ASO:</b> vale ${r.validadeAsoMeses} meses</li>
        <li><b>Escala:</b> ${r.interjornada}h de descanso entre plantões · até ${r.limiteExtrasMes} extras por pessoa no mês</li></ul>
        <p class="mut">Pisos, divisores, mínimos da escala e o patronal são parâmetros de exemplo: os de verdade vêm da convenção coletiva e da situação fiscal (checklist).</p>`,
        { titulo: "Regras do cálculo" }) +
      `</div>` +
      cartao(tabela({
        colunas: [
          { rotulo: "Código", f: x => esc(x.codigo) },
          { rotulo: "Função", f: x => `${esc(x.desc)}${x.conselho ? `<span class="mut">exige ${esc(x.conselho)}</span>` : ""}` },
          { rotulo: "Piso", n: true, f: x => moeda(x.piso) },
          { rotulo: "Insalubridade", n: true, f: x => (x.insalubridade ? `${num(x.insalubridade)}%<span class="mut">${moeda((t.salarioMinimo * x.insalubridade) / 100)}</span>` : "–") }
        ],
        linhas: Object.entries(p.funcoes).map(([codigo, x]) => ({ codigo, ...x })) }), { titulo: "Funções (SRJ) e pisos de exemplo" });
  });
}
