/*
 * Recebimento: nota fiscal de entrada (SF1/SD1) contra o pedido de compra (SC7).
 * Ao gravar, a API confere a nota com o pedido, dá entrada nos lotes (SB8/SB2), marca o pedido como
 * parcial ou atendido e gera o título a pagar (SE2). Rotina Protheus equivalente: MATA103 (documento de entrada).
 */
import { esc, br, num, moeda, chip, kpis, tabela, cartao, campo, selecao, botao, vazio } from "../ui.js";
import { montarAbas, comBotao, mostrarResultado, tabelaItens, carregar, deuCerto } from "./comum.js";
import { somaDias, isoValido } from "../nucleo/datas.js";

const API = "/api/hm/v1";
const PODE_LANCAR = ["suprimentos", "farmacia"];

export async function render(el, app, sub) {
  const { ativa, corpo } = montarAbas(el, app, {
    id: "recebimento", titulo: "Recebimento", sub,
    abas: [
      { id: "pendentes", rotulo: "A receber" },
      { id: "lancar", rotulo: "Lançar nota", papeis: PODE_LANCAR },
      { id: "notas", rotulo: "Notas recebidas" }
    ],
    lead: `Notas fiscais de entrada de <b>${esc(app.unidade.nome)}</b>: a nota é conferida com o pedido, entra nos lotes do estoque e gera o título a pagar.`
  });
  await ({ pendentes, lancar, notas })[ativa](corpo, app, sub);
}

// ---------- Pedidos a receber ----------
const cartaoPedido = (p, app) => cartao(
  `<p class="mut">${esc(p.fornecedor)} · ${esc(p.nomeFornecedor)} · emitido em ${br(p.emissao)}</p>` +
  `<p>Entrega prevista ${br(p.entrega)} ${p.atrasado ? chip("atrasado", "critico") : chip("no prazo", "ok")} ${p.status === "parcial" ? chip("entrega parcial", "atencao") : ""}</p>` +
  tabela({ colunas: [
    { rotulo: "Material", f: i => `${esc(i.descricao)}<span class="mut">${esc(i.produto)}${i.rastro === "L" ? " · controla lote" : ""}</span>` },
    { rotulo: "Pedido", n: true, f: i => `${num(i.quantidade)} ${esc(i.unidade)}` },
    { rotulo: "Recebido", n: true, f: i => num(i.recebido) },
    { rotulo: "A receber", n: true, f: i => (i.pendente > 0 ? `<b>${num(i.pendente)}</b>` : chip("ok", "ok")) }], linhas: p.itens }) +
  `<p class="mut">Falta receber ${moeda(p.valorPendente)}${p.notas.length ? ` · notas já lançadas: ${p.notas.map(n => `${esc(n.numero)}/${esc(n.serie)}`).join(", ")}` : ""}</p>` +
  (app.pode(PODE_LANCAR) ? `<div class="acoes"><a class="go" href="#/recebimento/lancar/${encodeURIComponent(p.numero)}">Lançar nota deste pedido</a></div>` : ""),
  { titulo: `Pedido ${p.numero}`, tom: p.atrasado ? "critico" : "" });

async function pendentes(el, app) {
  el.innerHTML = `<div id="r-pe"></div>`;
  const alvo = el.querySelector("#r-pe");
  await carregar(alvo, app, `${API}/pedidos?status=aberto,parcial`, d => {
    const atrasados = d.pedidos.filter(p => p.atrasado).length;
    alvo.innerHTML = kpis([
      { rotulo: "Pedidos a receber", valor: d.pedidos.length },
      { rotulo: "Valor a receber", valor: d.pedidos.reduce((s, p) => s + p.valorPendente, 0), formato: "moeda" },
      { rotulo: "Atrasados", valor: atrasados, tom: atrasados ? "critico" : "ok" }
    ]) + (d.pedidos.length ? d.pedidos.map(p => cartaoPedido(p, app)).join("") : vazio("Nenhum pedido de compra em aberto nesta unidade."));
  });
}

// ---------- Lançar nota ----------
let seqLinha = 0;
function linhaNF(i, quantidade, extra, amanha) {
  const n = ++seqLinha, lote = i.rastro === "L";
  return `<div class="card" style="margin-top:10px" data-produto="${esc(i.produto)}">
    <p><b>${esc(i.descricao)}</b><span class="mut" style="display:block">${esc(i.produto)} · pendente ${num(i.pendente)} ${esc(i.unidade)} · ${moeda(i.preco)} cada${lote ? " · controla lote" : ""}${extra ? " · outro lote" : ""}</span></p>
    <div class="linha">
      ${campo({ id: `nf-q-${n}`, rotulo: `Quantidade (${i.unidade})`, tipo: "number", valor: quantidade, min: "0", step: "0.01", inputmode: "decimal", "data-campo": "quantidade" })}
      ${lote ? campo({ id: `nf-l-${n}`, rotulo: "Lote", maxlength: "10", autocomplete: "off", style: "text-transform:uppercase", "data-campo": "lote" }) +
               campo({ id: `nf-v-${n}`, rotulo: "Validade", tipo: "date", min: amanha, "data-campo": "validade" }) : ""}
    </div>
    ${lote || extra ? `<div class="acoes" style="margin-top:6px">${lote ? `<button type="button" class="link" data-outro-lote>+ outro lote deste material</button>` : ""}${extra ? `<button type="button" class="link" data-tirar>remover esta linha</button>` : ""}</div>` : ""}
  </div>`;
}

async function lancar(el, app, sub) {
  let inicial = (sub || "").split("/")[1] || "";
  try { inicial = decodeURIComponent(inicial); } catch { /* hash mal formado: abre sem pedido escolhido */ }
  const amanha = somaDias(app.hoje, 1);
  el.innerHTML = `<div id="c-nf"></div><div id="r-nf"></div>`;
  const cont = el.querySelector("#c-nf"), alvo = el.querySelector("#r-nf");

  const montar = async escolhido => {
    const d = await carregar(cont, app, `${API}/pedidos?status=aberto,parcial`, () => {});
    if (!d) return;
    if (!d.pedidos.length) {
      cont.innerHTML = cartao(vazio("Nenhum pedido em aberto para receber nesta unidade.") + `<p class="mut">Pedidos nascem na tela Compras, a partir de solicitações aprovadas.</p>`);
      return;
    }
    const porNumero = new Map(d.pedidos.map(p => [p.numero, p]));
    cont.innerHTML = `<form class="card" id="f-nf" novalidate>
      <p class="mut">Só entra o que foi pedido e ainda não chegou. Material com lote exige lote e validade (depois de hoje). Deixe a quantidade vazia para o que não veio nesta nota.</p>
      ${selecao({ id: "nf-pedido", rotulo: "Pedido de compra", vazio: "Escolha o pedido…", valor: porNumero.has(escolhido) ? escolhido : "",
                  opcoes: d.pedidos.map(p => [p.numero, `${p.numero} · ${p.nomeFornecedor}${p.status === "parcial" ? " (parcial)" : ""}${p.atrasado ? " (atrasado)" : ""}`]) })}
      <div class="linha">
        ${campo({ id: "nf-numero", rotulo: "Número da NF", inputmode: "numeric", maxlength: "9", placeholder: "Ex.: 12345", autocomplete: "off" })}
        ${campo({ id: "nf-serie", rotulo: "Série", maxlength: "3", valor: "1", autocomplete: "off" })}
        ${campo({ id: "nf-emissao", rotulo: "Emissão da NF", tipo: "date", valor: app.hoje, max: app.hoje })}
      </div>
      <div id="nf-itens"></div>
      <p id="nf-total" aria-live="polite"></p>
      <div class="acoes">${botao("Gravar nota de entrada", { tipo: "submit" })}</div></form>`;
    const f = cont.querySelector("#f-nf"), sel = f.querySelector("#nf-pedido"), itens = f.querySelector("#nf-itens"), tot = f.querySelector("#nf-total");
    const campoF = id => f.querySelector(`#${id}`);

    const lerLinhas = () => [...itens.querySelectorAll("[data-produto]")].map(linha => {
      const c = nome => linha.querySelector(`[data-campo=${nome}]`);
      const q = c("quantidade").value;
      const it = { produto: linha.dataset.produto, quantidade: q === "" ? 0 : Number(q) };
      if (c("lote")) { it.lote = c("lote").value.trim().toUpperCase(); it.validade = c("validade").value; }
      return it;
    }).filter(i => i.quantidade !== 0);

    const totalizar = () => {
      const p = porNumero.get(sel.value);
      if (!p) { tot.innerHTML = ""; return; }
      const valor = lerLinhas().reduce((s, i) => {
        const it = p.itens.find(x => x.produto === i.produto);
        return s + (it && i.quantidade > 0 ? i.quantidade * it.preco : 0);
      }, 0);
      const forn = app.cad.fornecedores[p.fornecedor], emissao = campoF("nf-emissao").value;
      tot.innerHTML = `Valor da nota: <b>${moeda(valor)}</b>` +
        (forn && isoValido(emissao) ? `<span class="mut" style="display:block">Título a pagar vence em ${br(somaDias(emissao, forn.prazo))} (emissão + ${forn.prazo} dias, prazo de ${esc(forn.nome)})</span>` : "");
    };

    const desenharItens = () => {
      const p = porNumero.get(sel.value);
      itens.innerHTML = p
        ? `<p class="mut" style="margin-top:12px">${esc(p.nomeFornecedor)} · entrega prevista ${br(p.entrega)} ${p.atrasado ? chip("atrasado", "critico") : ""}</p>` +
          p.itens.filter(i => i.pendente > 0).map(i => linhaNF(i, i.pendente, false, amanha)).join("")
        : "";
      totalizar();
    };

    sel.addEventListener("change", desenharItens);
    f.addEventListener("input", totalizar);
    itens.addEventListener("click", e => {
      const p = porNumero.get(sel.value);
      const linha = e.target.closest("[data-produto]");
      if (!p || !linha) return;
      if (e.target.closest("[data-outro-lote]")) {
        const i = p.itens.find(x => x.produto === linha.dataset.produto);
        linha.insertAdjacentHTML("afterend", linhaNF(i, "", true, amanha));
        linha.nextElementSibling.querySelector("input").focus();
      } else if (e.target.closest("[data-tirar]")) {
        linha.remove();
        totalizar();
      }
    });

    f.addEventListener("submit", e => {
      e.preventDefault();
      comBotao(f.querySelector("[type=submit]"), async () => {
        const corpo = { pedido: sel.value, numero: campoF("nf-numero").value.trim(), serie: campoF("nf-serie").value.trim(),
                        emissao: campoF("nf-emissao").value, itens: lerLinhas() };
        const r = await app.chamar("POST", `${API}/notas-entrada`, corpo);
        mostrarResultado(alvo, { metodo: "POST", caminho: `${API}/notas-entrada`, corpo, r,
          titulo: deuCerto(r) ? `NF ${r.corpo.numero}/${r.corpo.serie}` : "Gravado",
          sucesso: c => `<p>Pedido ${esc(c.pedido)}: ${c.statusPedido === "atendido" ? chip("todo recebido", "ok") : chip("entrega parcial: ainda falta material", "atencao")}</p>` +
            `<p>Título a pagar <b>${esc(c.titulo.numero)}</b> de ${moeda(c.titulo.valor)}, vencimento em <b>${br(c.titulo.vencimento)}</b>` +
            `${app.pode(["financeiro"]) ? ` · <a href="#/financeiro">ver no financeiro</a>` : ""}</p>` + tabelaItens(c.itens, "Entrada no estoque") });
        if (deuCerto(r)) {
          app.toast(`NF ${r.corpo.numero} gravada · título a pagar ${r.corpo.titulo.numero}`);
          await montar("");
        }
      });
    });

    desenharItens();
  };
  await montar(inicial);
}

// ---------- Notas recebidas ----------
function situacaoTitulo(t, hoje) {
  if (!t) return chip("título não encontrado", "atencao");
  if (t.saldo <= 0) return chip("pago", "ok");
  if (t.vencimento < hoje) return chip("vencido", "critico");
  return t.saldo < t.valor ? chip("pago em parte", "info") : chip("a pagar", "info");
}

async function notas(el, app) {
  el.innerHTML = `<div class="filtros">${selecao({ id: "dias", rotulo: "Entrada nos últimos", opcoes: [["7", "7 dias"], ["30", "30 dias"], ["90", "90 dias"]], valor: "30" })}</div><div id="r-nt"></div>`;
  const alvo = el.querySelector("#r-nt"), dias = el.querySelector("#dias");
  const consultar = () => carregar(alvo, app, `${API}/notas-entrada?dias=${dias.value}`, d => {
    alvo.innerHTML = kpis([
      { rotulo: "Notas no período", valor: d.notas.length },
      { rotulo: "Valor recebido", valor: d.valorTotal, formato: "moeda" }
    ]) + (d.notas.length ? d.notas.map(n => cartao(
      `<p class="mut">${esc(n.fornecedor)} · ${esc(n.nomeFornecedor)} · emissão ${br(n.emissao)} · entrada ${br(n.entrada)} · pedido ${esc(n.pedido)}</p>` +
      `<p>Valor <b>${moeda(n.valor)}</b> · título a pagar <b>${esc(n.titulo)}</b>${n.tituloPagar ? ` vence em ${br(n.tituloPagar.vencimento)}` : ""} ${situacaoTitulo(n.tituloPagar, app.hoje)}</p>` +
      `<details><summary>Itens e lotes (${n.itens.length})</summary>${tabelaItens(n.itens)}</details>`,
      { titulo: `NF ${n.numero}/${n.serie}` })).join("") : vazio("Nenhuma nota de entrada no período."));
  });
  dias.addEventListener("change", consultar);
  await consultar();
}
