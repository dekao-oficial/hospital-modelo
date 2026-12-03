/*
 * Kit de interface: formatação, componentes e gráficos. Todas as telas usam SÓ estas peças,
 * para o sistema ter uma cara só. Tudo devolve TEXTO HTML; todo dado passa por esc().
 *
 * Gráficos (regras de visualização):
 *   - barras finas com ponta arredondada, rótulo direto do valor e dica (hover/foco) em cada barra;
 *   - uma série = uma cor (o título diz o que é); várias séries = legenda + cores em ordem fixa;
 *   - todo gráfico tem "Ver tabela" (a mesma informação sem depender de cor).
 */

// ---------- Formatação ----------
export const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const br = iso => (iso ? esc(String(iso).slice(0, 10).split("-").reverse().join("/")) : "");
export const brDH = iso => {
  if (!iso) return "";
  const d = new Date(iso);
  return isNaN(d) ? esc(iso) : d.toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
};
export const num = (n, casas = 0) => Number(n || 0).toLocaleString("pt-BR", { minimumFractionDigits: casas, maximumFractionDigits: Math.max(casas, 2) });
export const moeda = n => Number(n || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
export const pct = n => `${Number(n || 0).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;
export function formatar(v, formato) {
  if (formato === "moeda") return moeda(v);
  if (formato === "pct") return pct(v);
  if (formato === "data") return br(v);
  return typeof v === "number" ? num(v) : esc(v);
}

// ---------- Blocos ----------
export const cabecalho = (titulo, lead = "") => `<h2>${esc(titulo)}</h2>${lead ? `<p class="lead">${lead}</p>` : ""}`;
export const carregando = (txt = "Carregando…") => `<p class="carregando" role="status">${esc(txt)}</p>`;
export const vazio = txt => `<p class="vazio">${esc(txt)}</p>`;
export const cartao = (conteudo, { tom = "", titulo = "" } = {}) =>
  `<div class="card ${tom}">${titulo ? `<h3>${esc(titulo)}</h3>` : ""}${conteudo}</div>`;

// tom: ok | atencao | critico | info | "" (neutro). Estado nunca só pela cor: o texto diz.
export const chip = (texto, tom = "") => `<span class="chip ${tom}">${esc(texto)}</span>`;

const ICONE_TOM = { critico: "⛔", atencao: "⚠", info: "ℹ", ok: "✓" };
export const iconeTom = tom => ICONE_TOM[tom] || "";

// Dinheiro grande no bloco de indicador vira "R$ 254 mil" (não quebra no meio do número no celular);
// o valor exato fica na dica do mouse e no leitor de tela.
const moedaCurta = n => Number(n || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL", notation: "compact", maximumFractionDigits: 1 });
const valorKpi = k => (k.formato === "moeda" && Math.abs(Number(k.valor) || 0) >= 100000
  ? `<b class="kpi-val" title="${moeda(k.valor)}"><span aria-hidden="true">${moedaCurta(k.valor)}</span><span class="sr">${moeda(k.valor)}</span></b>`
  : `<b class="kpi-val">${formatar(k.valor, k.formato)}</b>`);

/** Indicadores em blocos: [{rotulo, valor, formato, detalhe, tom, link}] */
export function kpis(lista) {
  return `<div class="kpis">${lista.map(k => {
    const corpo = `<span class="kpi-rot">${esc(k.rotulo)}</span>${valorKpi(k)}` +
      (k.detalhe ? `<span class="kpi-det">${esc(k.detalhe)}</span>` : "") +
      (k.tom ? `<span class="kpi-tom ${k.tom}">${iconeTom(k.tom)} ${k.tom === "critico" ? "crítico" : k.tom === "atencao" ? "atenção" : k.tom === "ok" ? "ok" : ""}</span>` : "");
    return k.link ? `<a class="kpi ${k.tom || ""}" href="${esc(k.link)}">${corpo}</a>` : `<div class="kpi ${k.tom || ""}">${corpo}</div>`;
  }).join("")}</div>`;
}

/**
 * Tabela. colunas: [{rotulo, f: linha => HTML já escapado, n: true (número, alinha à direita)}]
 * Para texto puro use esc() dentro de f.
 * No celular (até 640px) cada linha vira um cartão: a 1ª coluna é o título e as outras levam o rótulo
 * da coluna em cima (data-rotulo + CSS), sem rolagem lateral.
 */
export function tabela({ colunas, linhas, vazio: msgVazio = "Nada para mostrar.", legenda = "" }) {
  if (!linhas.length) return vazio(msgVazio);
  // coluna sem rótulo (a dos botões) ganha um nome só para leitor de tela: cabeçalho vazio não diz o que a coluna é
  return `<div class="tabela-rolagem"><table class="cartoes">${legenda ? `<caption>${esc(legenda)}</caption>` : ""}<thead><tr>${colunas.map(c => `<th scope="col"${c.n ? ' class="n"' : ""}>${c.rotulo ? esc(c.rotulo) : `<span class="sr">Ações</span>`}</th>`).join("")}</tr></thead>` +
    `<tbody>${linhas.map(l => `<tr>${colunas.map(c => `<td data-rotulo="${esc(c.rotulo)}"${c.n ? ' class="n"' : ""}><div class="cel">${c.f(l)}</div></td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
}

/** Controle segmentado (sub-abas de uma tela). Cada botão leva data-seg="id". */
export const segmentos = (opcoes, ativo, rotulo = "Seções") =>
  `<div class="segmentos" role="tablist" aria-label="${esc(rotulo)}">${opcoes.map(o =>
    `<button type="button" role="tab" data-seg="${esc(o.id)}" aria-selected="${o.id === ativo}">${esc(o.rotulo)}${o.badge ? ` <span class="badge">${esc(o.badge)}</span>` : ""}</button>`).join("")}</div>`;

// ---------- Formulários ----------
const attrs = a => Object.entries(a || {}).filter(([, v]) => v !== false && v !== undefined && v !== null)
  .map(([k, v]) => (v === true ? ` ${k}` : ` ${k}="${esc(v)}"`)).join("");

export const campo = ({ id, rotulo, tipo = "text", valor = "", ajuda = "", ...resto }) =>
  `<div class="campo"><label for="${esc(id)}">${esc(rotulo)}</label><input id="${esc(id)}" name="${esc(id)}" type="${esc(tipo)}" value="${esc(valor)}"${attrs(resto)}>${ajuda ? `<small>${esc(ajuda)}</small>` : ""}</div>`;

export const area = ({ id, rotulo, valor = "", ...resto }) =>
  `<div class="campo"><label for="${esc(id)}">${esc(rotulo)}</label><textarea id="${esc(id)}" name="${esc(id)}" rows="3"${attrs(resto)}>${esc(valor)}</textarea></div>`;

/** opcoes: [[valor, texto], ...] */
export const selecao = ({ id, rotulo, opcoes, valor = "", vazio: textoVazio = "", ...resto }) =>
  `<div class="campo"><label for="${esc(id)}">${esc(rotulo)}</label><select id="${esc(id)}" name="${esc(id)}"${attrs(resto)}>` +
  (textoVazio ? `<option value="">${esc(textoVazio)}</option>` : "") +
  opcoes.map(([v, t]) => `<option value="${esc(v)}"${String(v) === String(valor) ? " selected" : ""}>${esc(t)}</option>`).join("") +
  `</select></div>`;

export const botao = (texto, { acao = "", tipo = "button", classe = "go", ...resto } = {}) =>
  `<button type="${tipo}" class="${classe}"${acao ? ` data-acao="${esc(acao)}"` : ""}${attrs(resto)}>${esc(texto)}</button>`;

/** Lê um formulário: campos type=number viram número; checkbox vira true/false; vazios ficam "" */
export function lerFormulario(form) {
  const r = {};
  for (const el of form.elements) {
    if (!el.name || el.disabled) continue;
    if (el.type === "checkbox") r[el.name] = el.checked;
    else if (el.type === "number") r[el.name] = el.value === "" ? "" : Number(el.value);
    else r[el.name] = el.value.trim();
  }
  return r;
}

// ---------- Respostas da API ----------
export function detalhesChamada(metodo, caminho, corpo, r) {
  const pedido = `${metodo} ${caminho}` + (corpo === undefined ? "" : `\n\n${JSON.stringify(corpo, null, 2)}`);
  return `<details class="chamada"><summary>Ver chamada da API</summary><pre>${esc(pedido)}\n\nHTTP ${r.status || "sem resposta"}\n\n${esc(JSON.stringify(r.corpo, null, 2))}</pre></details>`;
}

export const erroCaixa = (titulo, r, extra = "") =>
  `<div class="card err" role="alert"><h3>${esc(titulo)}</h3><p class="pre">${esc((r.corpo && r.corpo.erro) || "Erro inesperado.")}</p>${extra}</div>`;

// ---------- Gráficos ----------
const larguraPct = (v, max) => (max > 0 && v > 0 ? Math.max(0.5, Math.min(100, (v / max) * 100)) : 0);

/**
 * Barras horizontais de UMA série (ex.: custo por centro de custo).
 * dados: [{rotulo, valor, detalhe?}] | formato: "moeda" | "numero" | "pct"
 * max: escala fixa, para dois gráficos lado a lado serem comparáveis (padrão: o maior valor deste gráfico)
 */
export function barras({ titulo, dados, formato = "numero", vazio: msgVazio = "Sem dados no período.", max: escala, rotuloItem = "Item" }) {
  if (!dados.length) return vazio(msgVazio);
  const max = escala ?? Math.max(...dados.map(d => d.valor));
  const linhas = dados.map(d => {
    const v = formatar(d.valor, formato);
    const dica = `${d.rotulo}: ${v}${d.detalhe ? " · " + d.detalhe : ""}`;
    return `<div class="bar-linha"><span class="bar-rot">${esc(d.rotulo)}</span>` +
      `<span class="bar-trilho"><span class="bar" style="width:${larguraPct(d.valor, max)}%" tabindex="0" role="img" aria-label="${esc(dica)}" data-dica="${esc(dica)}"></span></span>` +
      `<span class="bar-val">${v}</span></div>`;
  }).join("");
  const tab = tabela({ colunas: [{ rotulo: rotuloItem, f: d => esc(d.rotulo) }, { rotulo: "Valor", n: true, f: d => formatar(d.valor, formato) }], linhas: dados });
  return `<figure class="grafico"><figcaption>${esc(titulo)}</figcaption><div class="barras">${linhas}</div>` +
    `<details class="ver-tabela"><summary>Ver tabela</summary>${tab}</details></figure>`;
}

/**
 * Barras empilhadas (várias séries, ex.: leitos por situação em cada unidade).
 * series: [{id, rotulo}] (até 4, na ordem fixa das cores) | categorias: [{rotulo, valores: {idSerie: n}}]
 */
export function empilhadas({ titulo, series, categorias, formato = "numero" }) {
  if (!categorias.length) return vazio("Sem dados.");
  const totais = categorias.map(c => series.reduce((s, x) => s + (c.valores[x.id] || 0), 0));
  const max = Math.max(...totais);
  const legenda = `<div class="legenda">${series.map((s, i) => `<span><i class="sw s${i + 1}"></i>${esc(s.rotulo)}</span>`).join("")}</div>`;
  const linhas = categorias.map((c, k) => {
    const segs = series.map((s, i) => {
      const v = c.valores[s.id] || 0;
      if (!v) return "";
      const dica = `${c.rotulo} · ${s.rotulo}: ${formatar(v, formato)}`;
      const larg = (v / max) * 100;
      return `<span class="seg s${i + 1}" style="width:${larg}%" tabindex="0" role="img" aria-label="${esc(dica)}" data-dica="${esc(dica)}">${larg >= 9 ? formatar(v, formato) : ""}</span>`;
    }).join("");
    return `<div class="bar-linha"><span class="bar-rot">${esc(c.rotulo)}</span><span class="bar-trilho pilha">${segs}</span><span class="bar-val">${formatar(totais[k], formato)}</span></div>`;
  }).join("");
  const tab = tabela({
    colunas: [{ rotulo: "Item", f: c => esc(c.rotulo) }, ...series.map(s => ({ rotulo: s.rotulo, n: true, f: c => formatar(c.valores[s.id] || 0, formato) }))],
    linhas: categorias
  });
  return `<figure class="grafico"><figcaption>${esc(titulo)}</figcaption>${legenda}<div class="barras">${linhas}</div>` +
    `<details class="ver-tabela"><summary>Ver tabela</summary>${tab}</details></figure>`;
}

/** Medidor (quanto de um total já foi usado). tom automático: >= 100% crítico, >= 85% atenção */
export function medidor({ rotulo, valor, total, formato = "moeda" }) {
  const p = total > 0 ? (valor / total) * 100 : 0;
  const tom = p >= 100 ? "critico" : p >= 85 ? "atencao" : "";
  return `<div class="medidor ${tom}"><div class="med-topo"><span>${esc(rotulo)}</span><b>${formatar(valor, formato)} de ${formatar(total, formato)} (${pct(p)})</b></div>` +
    `<div class="med-trilho" role="img" aria-label="${esc(`${rotulo}: ${pct(p)} usado`)}"><span style="width:${Math.min(100, p)}%"></span></div>` +
    (tom ? `<small class="${tom}">${iconeTom(tom)} ${p >= 100 ? "passou do total" : "perto do limite"}</small>` : "") + `</div>`;
}

// ---------- Avisos e diálogos ----------
export function toast(msg, tom = "ok") {
  let area = document.getElementById("toasts");
  if (!area) {
    area = document.createElement("div");
    area.id = "toasts";
    area.setAttribute("role", "status");
    area.setAttribute("aria-live", "polite");
    document.body.appendChild(area);
  }
  const t = document.createElement("div");
  t.className = `toast ${tom}`;
  t.textContent = `${iconeTom(tom)} ${msg}`;
  area.appendChild(t);
  setTimeout(() => t.remove(), 4200);
}

/** Confirmação com <dialog>: devolve Promise<boolean> */
export function confirmar(mensagem, { ok: txtOk = "Confirmar", cancelar = "Cancelar", perigo = false } = {}) {
  return new Promise(resolve => {
    const d = document.createElement("dialog");
    d.className = "dialogo";
    d.innerHTML = `<form method="dialog"><p class="pre">${esc(mensagem)}</p><div class="acoes">` +
      `<button value="nao" class="sec" type="submit">${esc(cancelar)}</button><button value="sim" class="go${perigo ? " perigo" : ""}" type="submit">${esc(txtOk)}</button></div></form>`;
    document.body.appendChild(d);
    d.addEventListener("close", () => { resolve(d.returnValue === "sim"); d.remove(); });
    d.showModal();
  });
}

// ---------- Dica (tooltip) única para o app inteiro: hover ou foco em [data-dica] ----------
export function instalarDicas() {
  const dica = document.createElement("div");
  dica.className = "dica";
  dica.setAttribute("role", "tooltip");
  dica.hidden = true;
  document.body.appendChild(dica);
  const mostrar = alvo => {
    dica.textContent = alvo.dataset.dica;
    dica.hidden = false;
    const r = alvo.getBoundingClientRect(), d = dica.getBoundingClientRect();
    const x = Math.min(window.innerWidth - d.width - 8, Math.max(8, r.left + r.width / 2 - d.width / 2));
    const y = r.top - d.height - 8 < 8 ? r.bottom + 8 : r.top - d.height - 8;
    dica.style.transform = `translate(${x}px, ${y}px)`;
  };
  const esconder = () => { dica.hidden = true; };
  document.addEventListener("pointerover", e => { const a = e.target.closest("[data-dica]"); a ? mostrar(a) : esconder(); });
  document.addEventListener("focusin", e => { const a = e.target.closest("[data-dica]"); a ? mostrar(a) : esconder(); });
  document.addEventListener("scroll", esconder, { passive: true, capture: true });
}
