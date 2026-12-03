/*
 * Financeiro da unidade: contas a receber (SE1), contas a pagar (SE2), baixa total ou parcial
 * (com juros e desconto) e fluxo de caixa semana a semana.
 * Fontes ADVPL equivalentes: FINA040/FINA070 (receber e baixar), FINA050/FINA080 (pagar e baixar), FINC020 (fluxo).
 */
import { esc, br, moeda, chip, kpis, tabela, barras, cartao, campo, selecao, botao, lerFormulario } from "../ui.js";
import { montarAbas, carregar, mostrarResultado, comBotao, deuCerto } from "./comum.js";

const ABAS = [
  { id: "receber", rotulo: "A receber" },
  { id: "pagar", rotulo: "A pagar" },
  { id: "fluxo", rotulo: "Fluxo de caixa" }
];
const ESCREVE = ["financeiro"];

// O que muda entre receber e pagar (a tela é a mesma)
const RECEBER = {
  rota: "/api/hm/v1/titulos-receber", nome: "a receber", verbo: "Receber", movimento: "Recebimento",
  quem: t => t.cliente, tomVencido: "atencao"
};
const PAGAR = {
  rota: "/api/hm/v1/titulos-pagar", nome: "a pagar", verbo: "Pagar", movimento: "Pagamento",
  quem: t => t.nomeFornecedor || t.fornecedor, tomVencido: "critico"
};

export async function render(el, app, sub) {
  const { ativa, corpo } = montarAbas(el, app, {
    id: "financeiro", titulo: "Financeiro", sub, abas: ABAS,
    lead: `Contas a receber e a pagar de <b>${esc(app.unidade.nome)}</b>. Baixa total ou parcial, com juros e desconto, e o caixa previsto para as próximas semanas.`
  });
  await ({ receber: c => titulos(c, app, RECEBER), pagar: c => titulos(c, app, PAGAR), fluxo: c => fluxo(c, app) })[ativa](corpo);
}

// ---------- Situação do título: sempre texto + ícone (o chip), nunca só cor ----------
function situacao(t, cfg) {
  const parcial = t.parcial ? ` ${chip("baixa parcial", "info")}` : "";
  if (t.status === "baixado") return chip("baixado", "ok");
  if (t.status === "vencido") return chip(`vencido há ${t.diasAtraso} dia(s)`, cfg.tomVencido) + parcial;
  const texto = t.diasParaVencer === 0 ? "vence hoje" : `vence em ${t.diasParaVencer} dia(s)`;
  return chip(texto, t.diasParaVencer <= 3 ? "atencao" : "info") + parcial;
}

// ---------- Lista de títulos (a receber ou a pagar) com a ação de baixa ----------
async function titulos(el, app, cfg) {
  el.innerHTML = `<div class="filtros">${selecao({ id: "status", rotulo: "Situação", valor: "aberto", opcoes: [
      ["aberto", "Em aberto (inclui vencidos)"], ["vencido", "Só os vencidos"], ["baixado", "Baixados"], ["todos", "Todos"]] })}</div>
    <div id="r-tit"></div><div id="r-baixa"></div>`;
  const alvo = el.querySelector("#r-tit"), res = el.querySelector("#r-baixa"), status = el.querySelector("#status");
  const podeBaixar = app.pode(ESCREVE);
  let lista = [];

  const consultar = () => carregar(alvo, app, `${cfg.rota}?status=${status.value}`, d => {
    lista = d.titulos;
    const tt = d.totais;
    alvo.innerHTML = kpis([
      { rotulo: `Saldo ${cfg.nome} em aberto`, valor: tt.emAberto, formato: "moeda" },
      { rotulo: "Vencido", valor: tt.vencido, formato: "moeda", detalhe: `${tt.quantidadeVencidos} título(s)`,
        tom: tt.vencido > 0 ? cfg.tomVencido : "ok" },
      { rotulo: "Nesta lista", valor: tt.quantidade, detalhe: `saldo ${moeda(tt.saldo)}` }
    ]) + cartao(tabela({
      vazio: "Nenhum título nesta situação.",
      legenda: `${tt.quantidade} título(s), do vencimento mais antigo para o mais novo`,
      colunas: [
        { rotulo: "Título", f: t => `<b>${esc(cfg.quem(t))}</b><span class="mut">nº ${esc(t.numero)} · emissão ${br(t.emissao)}</span>` +
            `<span class="mut">${esc(t.historico)}${t.origem ? ` · ${esc(t.origem)}` : ""}</span>` },
        { rotulo: "Vencimento", f: t => `${br(t.vencimento)}<br>${situacao(t, cfg)}` },
        { rotulo: "Saldo", n: true, f: t => `${moeda(t.saldo)}${t.saldo !== t.valor ? `<span class="mut">de ${moeda(t.valor)}</span>` : ""}` },
        ...(podeBaixar ? [{ rotulo: "Ação", f: t => (t.saldo > 0 ? botao(cfg.verbo, { acao: "baixar", classe: "mini", "data-numero": t.numero, "aria-label": `${cfg.verbo} o título ${t.numero}` }) : "") }] : [])
      ],
      linhas: d.titulos
    }), { titulo: `Títulos ${cfg.nome}` });
  });

  alvo.addEventListener("click", e => {
    const b = e.target.closest("[data-acao=baixar]");
    if (!b) return;
    const t = lista.find(x => x.numero === b.dataset.numero);
    if (t) formularioBaixa(res, app, cfg, t, consultar);
  });
  status.addEventListener("change", () => { res.innerHTML = ""; consultar(); });
  await consultar();
}

function formularioBaixa(res, app, cfg, t, recarregar) {
  const caminho = `${cfg.rota}/${encodeURIComponent(t.numero)}/baixa`;
  res.innerHTML = `<form class="card" id="f-baixa" novalidate>
    <h3>${esc(cfg.movimento)} do título ${esc(t.numero)}</h3>
    <p class="mut">${esc(cfg.quem(t))} · vencimento ${br(t.vencimento)} · saldo <b>${moeda(t.saldo)}</b> de ${moeda(t.valor)}</p>
    <div class="linha">${campo({ id: "valor", rotulo: `Valor ${cfg.verbo === "Receber" ? "recebido" : "pago"} (R$)`, tipo: "number", valor: String(t.saldo), min: "0.01", step: "0.01", inputmode: "decimal",
        ajuda: "Menor que o saldo = baixa parcial: o título continua em aberto com o resto." })}
    ${campo({ id: "data", rotulo: "Data da baixa", tipo: "date", ajuda: "Vazio = hoje. Não aceita data futura." })}</div>
    <div class="linha">${campo({ id: "juros", rotulo: "Juros (R$)", tipo: "number", min: "0", step: "0.01", inputmode: "decimal" })}
    ${campo({ id: "desconto", rotulo: "Desconto (R$)", tipo: "number", min: "0", step: "0.01", inputmode: "decimal" })}</div>
    <p class="mut">O saldo do título cai em <b>valor − juros + desconto</b>. Para quitar com juros, informe o saldo + juros no valor.</p>
    <div class="acoes">${botao("Gravar baixa", { tipo: "submit" })}${botao("Cancelar", { acao: "cancelar", classe: "sec" })}</div></form>`;
  const f = res.querySelector("#f-baixa");
  f.valor.focus();
  f.querySelector("[data-acao=cancelar]").addEventListener("click", () => { res.innerHTML = ""; });
  f.addEventListener("submit", e => {
    e.preventDefault();
    comBotao(f.querySelector("[type=submit]"), async () => {
      const v = lerFormulario(f);
      const corpo = { valor: v.valor === "" ? 0 : v.valor };
      if (v.data) corpo.data = v.data;
      if (v.juros !== "") corpo.juros = v.juros;
      if (v.desconto !== "") corpo.desconto = v.desconto;
      const r = await app.chamar("POST", caminho, corpo);
      mostrarResultado(res, { metodo: "POST", caminho, corpo, r, titulo: `Título ${t.numero}`,
        sucesso: c => `<p>${c.status === "baixado" ? chip("quitado", "ok") : chip("baixa parcial", "info")} Saldo agora: <b>${moeda(c.saldo)}</b></p>` +
          `<p class="mut">Baixa ${esc(c.baixa.sequencia)} em ${br(c.baixa.data)}: valor ${moeda(c.baixa.valor)}` +
          `${c.baixa.juros ? `, juros ${moeda(c.baixa.juros)}` : ""}${c.baixa.desconto ? `, desconto ${moeda(c.baixa.desconto)}` : ""}; abateu ${moeda(c.baixa.abatimento)} do saldo.</p>` });
      if (deuCerto(r)) {
        app.toast(`${cfg.movimento} do título ${t.numero} gravado`);
        await recarregar();
      }
    });
  });
  res.scrollIntoView({ block: "nearest", behavior: "smooth" });
}

// ---------- Fluxo de caixa ----------
// Receber e pagar ficam em gráficos SEPARADOS (nunca empilhados juntos, nunca dois eixos), lado a lado e
// com a MESMA escala (max), para a comparação ser honesta.

const rotuloSemana = s => (s.inicio ? `${br(s.inicio).slice(0, 5)} a ${br(s.fim).slice(0, 5)}` : "Em atraso");

async function fluxo(el, app) {
  el.innerHTML = `<div class="filtros">${selecao({ id: "dias", rotulo: "Período", valor: "30",
      opcoes: [["30", "Próximos 30 dias"], ["60", "Próximos 60 dias"], ["90", "Próximos 90 dias"]] })}</div><div id="r-fx"></div>`;
  const alvo = el.querySelector("#r-fx"), dias = el.querySelector("#dias");
  const consultar = () => carregar(alvo, app, `/api/hm/v1/fluxo-caixa?dias=${dias.value}`, f => {
    const max = Math.max(0, ...f.semanas.map(s => Math.max(s.receber, s.pagar)));
    const serie = campo => f.semanas.map(s => ({ rotulo: rotuloSemana(s), valor: s[campo] }));
    const sp = f.totais.saldoProjetado;
    alvo.innerHTML = kpis([
      { rotulo: "A receber no período", valor: f.totais.receber, formato: "moeda", detalhe: "inclui os vencidos" },
      { rotulo: "A pagar no período", valor: f.totais.pagar, formato: "moeda", detalhe: "inclui os vencidos" },
      { rotulo: "Saldo projetado", valor: sp, formato: "moeda", detalhe: `em ${br(f.ate)}`, tom: sp < 0 ? "critico" : "ok" }
    ]) +
    `<p class="mut" style="margin-top:12px">Títulos em aberto (saldo) por semana de vencimento. Os dois gráficos usam a mesma escala.</p>` +
    `<div class="grade">` +
      cartao(barras({ rotuloItem: "Semana", formato: "moeda", titulo: "Entradas previstas (a receber)", dados: serie("receber"), max })) +
      cartao(barras({ rotuloItem: "Semana", formato: "moeda", titulo: "Saídas previstas (a pagar)", dados: serie("pagar"), max })) +
    `</div>` +
    cartao(tabela({
      legenda: "Começa em zero e soma, semana a semana, o que entra menos o que sai (vencidos na primeira linha)",
      colunas: [
        { rotulo: "Semana", f: s => `${esc(rotuloSemana(s))}${s.inicio ? "" : `<span class="mut">até ${br(s.fim)}</span>`}` },
        { rotulo: "Entradas", n: true, f: s => moeda(s.receber) },
        { rotulo: "Saídas", n: true, f: s => moeda(s.pagar) },
        { rotulo: "Líquido", n: true, f: s => moeda(s.liquido) },
        { rotulo: "Saldo projetado", n: true, f: s => `${moeda(s.acumulado)}${s.acumulado < 0 ? `<br>${chip("negativo", "critico")}` : ""}` }
      ],
      linhas: f.semanas
    }), { titulo: "Saldo projetado semana a semana", tom: sp < 0 ? "critico" : "" });
  });
  dias.addEventListener("change", consultar);
  await consultar();
}
