/*
 * Contabilidade: DRE, balancete, lançamentos e plano de contas. Tudo só leitura: os lançamentos nascem dos
 * outros módulos pelos Lançamentos Padrão (CT5), como a contabilização on-line do Protheus.
 * No Protheus: CT1 (plano), CT2 (lançamentos), CT5 (LP), CTT (centro de custo), CTBR040 (balancete),
 * CTBR510 (DRE, montada em Visões Gerenciais, CTS).
 */
import { esc, br, moeda, chip, kpis, tabela, cartao, selecao, vazio } from "../ui.js";
import { montarAbas, carregar } from "./comum.js";

const ABAS = [
  { id: "dre", rotulo: "Resultado (DRE)" },
  { id: "balancete", rotulo: "Balancete" },
  { id: "lancamentos", rotulo: "Lançamentos" },
  { id: "plano", rotulo: "Plano de contas" }
];
const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const nomeComp = c => `${MESES[Number(c.slice(5, 7)) - 1]}/${c.slice(0, 4)}`;
const DC = v => (v === 0 ? moeda(0) : `${moeda(Math.abs(v))} ${v > 0 ? "D" : "C"}`);
const comSinal = v => (v < 0 ? `(${moeda(-v)})` : moeda(v));
let competencia = "";
let planoCache = null;

export async function render(el, app, sub) {
  const { ativa, corpo } = montarAbas(el, app, {
    id: "contabil", titulo: "Contabilidade", sub, abas: ABAS,
    lead: `Ninguém digita lançamento aqui: nota de entrada, consumo, títulos, baixas, folha e depreciação de <b>${esc(app.unidade.nome)}</b> ` +
      `viram partidas dobradas pelos lançamentos padrão (LP), como a contabilização do Protheus.`
  });
  const resto = (sub || "").split("/").slice(1);
  // Abre no último mês completo (o mês corrente só tem folha e depreciação no fechamento)
  if (!competencia) {
    const p = await carregarPlano(app);
    if (p && p.competencias.length) competencia = p.competencias[Math.max(0, p.competencias.length - 2)];
  }
  await ({ dre, balancete, lancamentos, plano })[ativa](corpo, app, resto);
}

const seletorComp = (lista, atual, extra = "") => `<form class="filtros" id="f-ctb">${selecao({
  id: "competencia", rotulo: "Competência", valor: atual,
  opcoes: lista.slice().reverse().map(c => [c, nomeComp(c)])
})}${extra}</form>`;

function ligar(alvo, recarregar) {
  const f = alvo.querySelector("#f-ctb");
  f.addEventListener("change", e => { if (e.target.name === "competencia") competencia = e.target.value; recarregar(); });
  f.addEventListener("submit", e => e.preventDefault());
  return f;
}
const notaAndamento = d => (d.mesEmAndamento
  ? `<p>${chip("mês em andamento", "info")} <span class="mut">A depreciação entra no último dia do mês e a folha, quando for fechada. Até lá, o resultado é parcial.</span></p>` : "");

// ---------- DRE ----------
async function dre(el, app) {
  el.innerHTML = `<div id="r-dre"></div>`;
  const alvo = el.querySelector("#r-dre");
  let escopo = "unidade";
  const recarregar = () => carregar(alvo, app, `/api/hm/v1/contabil/dre?escopo=${escopo}${competencia ? `&competencia=${competencia}` : ""}`, d => {
    const tom = d.resultado < 0 ? "atencao" : "ok";
    alvo.innerHTML = seletorComp(d.competencias, d.competencia, selecao({ id: "escopo", rotulo: "Visão", valor: escopo,
        opcoes: [["unidade", app.unidade.nome], ["complexo", "Complexo (todas as unidades)"]] })) +
      notaAndamento(d) +
      kpis([
        { rotulo: "Receita operacional", valor: d.receita, formato: "moeda" },
        { rotulo: "Custos e despesas", valor: d.despesas, formato: "moeda", detalhe: "materiais, pessoal, depreciação, manutenção" },
        { rotulo: d.resultado < 0 ? "Déficit" : "Superávit", valor: Math.abs(d.resultado), formato: "moeda", tom, detalhe: `${nomeComp(d.competencia)} · ${escopo === "complexo" ? "complexo" : app.unidade.sigla}` }
      ]) +
      cartao(`<div class="tabela-rolagem"><table class="dre"><caption>Valores do mês. Despesa entre parênteses.</caption>
        <thead><tr><th scope="col">Conta</th><th scope="col" class="n">${nomeComp(d.competencia)}</th>${d.anterior ? `<th scope="col" class="n">${nomeComp(d.anterior)}</th>` : ""}</tr></thead>
        <tbody>${d.linhas.map(l => `<tr class="dre-${l.tipo}">
          <td>${l.tipo === "conta" ? `<span class="cod">${esc(l.mascara)}</span>${esc(l.rotulo)}` : esc(l.rotulo)}</td>
          <td class="n">${comSinal(l.valor)}</td>${d.anterior ? `<td class="n">${comSinal(l.anterior)}</td>` : ""}</tr>`).join("")}</tbody></table></div>
        <p class="mut">A receita é o que já virou título a receber (faturamento de convênios e SUS, altas, mensalidades). Sem provisão de férias e 13º: as férias entram quando são pagas (checklist).</p>`,
        { titulo: `Demonstração do resultado · ${escopo === "complexo" ? "Complexo" : app.unidade.nome}` }) +
      (d.unidades ? cartao(tabela({
        colunas: [
          { rotulo: "Unidade", f: u => `<b>${esc(u.sigla)}</b><span class="mut">${esc(u.nome)}</span>` },
          { rotulo: "Receita", n: true, f: u => moeda(u.receita) },
          { rotulo: "Custos e despesas", n: true, f: u => moeda(u.despesas) },
          { rotulo: "Resultado", n: true, f: u => `${comSinal(u.resultado)}${u.resultado < 0 ? `<span class="mut">déficit</span>` : ""}` }
        ],
        linhas: d.unidades }), { titulo: "Por unidade" }) : "");
    ligar(alvo, recarregar).escopo.addEventListener("change", e => { escopo = e.target.value; });
  });
  await recarregar();
}

// ---------- Balancete ----------
async function balancete(el, app) {
  el.innerHTML = `<div id="r-bal"></div>`;
  const alvo = el.querySelector("#r-bal");
  const recarregar = () => carregar(alvo, app, `/api/hm/v1/contabil/balancete${competencia ? `?competencia=${competencia}` : ""}`, d => {
    const t = d.totais;
    alvo.innerHTML = seletorComp(d.competencias, d.competencia) + notaAndamento(d) +
      `<p>${t.fecha ? chip("débitos = créditos", "ok") : chip("débitos diferentes dos créditos", "critico")}
        <span class="mut">${d.lancamentos} lançamento(s) · ${moeda(t.debito)} de cada lado${d.pendencias ? ` · ${d.pendencias} fato(s) sem contabilizar` : ""}</span></p>` +
      cartao(`<div class="tabela-rolagem"><table class="balancete"><caption>Movimento do mês. Saldo D = devedor, C = credor. Sem saldo de abertura (checklist).</caption>
        <thead><tr><th scope="col">Conta</th><th scope="col" class="n">Débito</th><th scope="col" class="n">Crédito</th><th scope="col" class="n">Saldo do mês</th></tr></thead>
        <tbody>${d.contas.map(c => `<tr class="nivel-${c.nivel}${c.classe === "1" ? " sintetica" : ""}">
          <td>${c.classe === "2" ? `<a href="#/contabil/lancamentos/${esc(c.conta)}">${esc(c.mascara)}</a>` : esc(c.mascara)} ${esc(c.desc)}</td>
          <td class="n">${moeda(c.debito)}</td><td class="n">${moeda(c.credito)}</td><td class="n">${DC(c.saldo)}</td></tr>`).join("")}</tbody>
        <tfoot><tr><th scope="row">Total das contas analíticas</th><td class="n"><b>${moeda(t.debito)}</b></td><td class="n"><b>${moeda(t.credito)}</b></td><td class="n">${t.fecha ? "✓ fecha" : "⛔ não fecha"}</td></tr></tfoot>
        </table></div>`, { titulo: `Balancete de verificação · ${nomeComp(d.competencia)}` });
    ligar(alvo, recarregar);
  });
  await recarregar();
}

// ---------- Lançamentos (razão) ----------
async function lancamentos(el, app, [contaPedida = ""]) {
  el.innerHTML = `<div id="r-lan"></div>`;
  const alvo = el.querySelector("#r-lan");
  const plano = await carregarPlano(app);
  if (!plano) { alvo.innerHTML = vazio("Não foi possível carregar o plano de contas."); return; }
  const analiticas = plano.contas.filter(c => c.classe === "2").map(c => [c.conta, `${c.mascara} ${c.desc}`]);
  // Conta do link (#/contabil/lancamentos/<conta>) só vale se for analítica do plano; senão abre em "Todas"
  // (antes a API recusava com 400 e a tela ficava só no erro, sem os filtros para escolher outra)
  let conta = analiticas.some(([c]) => c === contaPedida) ? contaPedida : "", lp = "";
  if (contaPedida && !conta) history.replaceState(null, "", "#/contabil/lancamentos");
  const recarregar = () => {
    const q = new URLSearchParams();
    if (competencia) q.set("competencia", competencia);
    if (conta) q.set("conta", conta);
    if (lp) q.set("lp", lp);
    return carregar(alvo, app, `/api/hm/v1/contabil/lancamentos?${q}`, d => {
      const nome = c => { const x = plano.contas.find(k => k.conta === c); return x ? `${x.mascara} ${x.desc}` : c; };
      alvo.innerHTML = seletorComp(d.competencias, d.competencia,
          selecao({ id: "conta", rotulo: "Conta", valor: conta, opcoes: analiticas, vazio: "Todas" }) +
          selecao({ id: "lp", rotulo: "Lançamento padrão", valor: lp, opcoes: plano.lps.map(x => [x.codigo, `${x.codigo} · ${x.desc}`]), vazio: "Todos" })) +
        notaAndamento(d) +
        (d.conta ? kpis([
          { rotulo: "Débitos", valor: d.conta.debito, formato: "moeda" },
          { rotulo: "Créditos", valor: d.conta.credito, formato: "moeda" },
          { rotulo: `Saldo do mês (${d.conta.saldo >= 0 ? "devedor" : "credor"})`, valor: Math.abs(d.conta.saldo), formato: "moeda",
            detalhe: `${DC(d.conta.saldo)} · conta de natureza ${d.conta.normal === "D" ? "devedora" : "credora"}` }
        ]) : "") +
        (d.pendencias.length ? cartao(tabela({
          colunas: [{ rotulo: "Fato", f: p => `${esc(p.historico)}<span class="mut">${br(p.data)} · LP ${esc(p.lp)} · ${esc(p.origem)}</span>` }, { rotulo: "Valor", n: true, f: p => moeda(p.valor) }],
          linhas: d.pendencias }), { titulo: "Sem contabilizar: a conta exige centro de custo", tom: "atencao" }) : "") +
        cartao(tabela({
          vazio: "Nenhum lançamento com esse filtro.",
          legenda: `${d.total} lançamento(s) · ${moeda(d.valor)}${d.truncado ? ` · mostrando os ${d.lancamentos.length} primeiros` : ""}`,
          colunas: [
            { rotulo: "Data", f: l => `${br(l.data)}<span class="mut">LP ${esc(l.lp)}</span>` },
            { rotulo: "Débito", f: l => `${esc(nome(l.debito))}${l.cc && l.debito.startsWith("4") ? `<span class="mut">CC ${esc(l.cc)} ${esc(l.descCC)}</span>` : ""}` },
            { rotulo: "Crédito", f: l => esc(nome(l.credito)) },
            { rotulo: "Valor", n: true, f: l => moeda(l.valor) },
            { rotulo: "Histórico", f: l => `${esc(l.historico)}<span class="mut">${esc(l.origem)}</span>` }
          ],
          linhas: d.lancamentos }), { titulo: d.conta ? `Razão · ${d.conta.mascara} ${d.conta.desc}` : `Lançamentos de ${nomeComp(d.competencia)}` });
      const f = ligar(alvo, recarregar);
      f.conta.addEventListener("change", e => { conta = e.target.value; history.replaceState(null, "", `#/contabil/lancamentos${conta ? `/${conta}` : ""}`); });
      f.lp.addEventListener("change", e => { lp = e.target.value; });
    });
  };
  await recarregar();
}

async function carregarPlano(app) {
  if (planoCache) return planoCache;
  const r = await app.chamar("GET", "/api/hm/v1/contabil/plano");
  planoCache = r.status === 200 ? r.corpo : null;
  return planoCache;
}

// ---------- Plano de contas e LPs ----------
async function plano(el, app) {
  el.innerHTML = `<div id="r-pl"></div>`;
  const alvo = el.querySelector("#r-pl");
  await carregar(alvo, app, "/api/hm/v1/contabil/plano", p => {
    planoCache = p;
    alvo.innerHTML = `<div class="grade">` +
      cartao(`<div class="tabela-rolagem"><table class="balancete"><caption>Fictício e enxuto. Sintética soma as de baixo; só a analítica recebe lançamento.</caption>
        <thead><tr><th scope="col">Conta</th><th scope="col">Natureza</th></tr></thead>
        <tbody>${p.contas.map(c => `<tr class="nivel-${c.conta.length === 5 ? 4 : c.conta.length}${c.classe === "1" ? " sintetica" : ""}">
          <td>${esc(c.mascara)} ${esc(c.desc)}${c.cc ? ` ${chip("exige CC", "info")}` : ""}</td>
          <td>${c.classe === "1" ? `<span class="mut">sintética</span>` : c.normal === "D" ? "devedora" : "credora"}</td></tr>`).join("")}</tbody></table></div>`,
        { titulo: "Plano de contas (CT1)" }) +
      cartao(tabela({
        legenda: "Códigos de exemplo: os padrão de cada rotina estão no TDN (a confirmar).",
        colunas: [
          { rotulo: "LP", f: x => `<b>${esc(x.codigo)}</b>` },
          { rotulo: "Fato", f: x => `${esc(x.desc)}<span class="mut">${esc(x.rotina)}</span>` }
        ],
        linhas: p.lps }) +
        `<p class="mut">Contabilidade começa em ${nomeComp(p.implantacao)} (implantação). Os saldos de antes vêm da carga de abertura.</p>`,
        { titulo: "Lançamentos padrão (CT5)" }) + `</div>`;
  });
}
