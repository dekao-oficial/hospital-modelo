/*
 * Peças que várias telas usam: abas, listas de opção dos cadastros, linhas de itens,
 * envio de formulário e caixa de resultado. Tela nova = estas peças + ui.js.
 */
import { esc, cabecalho, segmentos, selecao, campo, cartao, erroCaixa, detalhesChamada, tabela, num, br } from "../ui.js";
import { TELAS } from "./registro.js";

/** O perfil atual abre a tela deste link (#/tela/...)? Link para tela que o perfil não acessa vira texto. */
export function podeAbrir(app, link) {
  const id = (/^#\/([^/?#]+)/.exec(link || "") || [])[1];
  const t = TELAS.find(x => x.id === id);
  return !t || app.pode(t.papeis);
}

/**
 * Cabeçalho + abas da tela. abas: [{id, rotulo, papeis?, badge?}] (papeis = quem vê a aba).
 * Devolve {ativa, corpo}: corpo é o elemento onde a aba ativa desenha.
 */
export function montarAbas(el, app, { id, titulo, lead = "", abas, sub }) {
  const visiveis = abas.filter(a => app.pode(a.papeis));
  const pedida = (sub || "").split("/")[0];
  const ativa = visiveis.some(a => a.id === pedida) ? pedida : visiveis[0].id;
  // Link (de um alerta, por exemplo) para uma aba que este perfil não vê: diz por que abriu outra
  const escondida = pedida && pedida !== ativa ? abas.find(a => a.id === pedida) : null;
  const aviso = escondida ? `<p class="nota" role="status">A aba “${esc(escondida.rotulo)}” é de outro perfil. Mostrando “${esc(visiveis.find(a => a.id === ativa).rotulo)}”.</p>` : "";
  el.innerHTML = cabecalho(titulo, lead) + (visiveis.length > 1 ? segmentos(visiveis, ativa, titulo) : "") + aviso + `<div class="aba"></div>`;
  const seg = el.querySelector(".segmentos");
  if (seg) seg.addEventListener("click", e => {
    const b = e.target.closest("[data-seg]");
    if (b) app.navegar(`#/${id}/${b.dataset.seg}`);
  });
  return { ativa, corpo: el.querySelector(".aba") };
}

// ---------- Opções dos cadastros (para <select>) ----------
export const opcoesProdutos = (cad, filtro = () => true) =>
  Object.entries(cad.produtos).filter(([c, p]) => filtro(p, c)).map(([c, p]) => [c, `${c} · ${p.desc}`]);

/** Centros de custo da unidade. todos=true mostra também sintéticos e bloqueados (para a API recusar e o usuário ver a regra). */
export const opcoesCC = (cad, filial, { todos = false } = {}) =>
  Object.entries(cad.ccs[filial] || {})
    .filter(([, c]) => todos || (c.classe === "2" && !c.bloq))
    .map(([c, x]) => [c, `${c} · ${x.desc}${x.classe !== "2" ? " (sintético)" : ""}${x.bloq ? " (bloqueado)" : ""}`]);

export const opcoesFiliais = (cad, exceto = "") =>
  Object.entries(cad.filiais).filter(([c]) => c !== exceto).map(([c, f]) => [c, `${f.sigla} · ${f.nome}`]);

export const opcoesFornecedores = cad => Object.entries(cad.fornecedores).filter(([, f]) => f.compras !== false).map(([c, f]) => [c, `${c} · ${f.nome}`]);

export const nomeProduto = (cad, cod) => (cad.produtos[cod] ? cad.produtos[cod].desc : cod);
export const nomeCC = (cad, filial, cod) => (cad.ccs[filial] && cad.ccs[filial][cod] ? cad.ccs[filial][cod].desc : "");

// ---------- Linhas de itens (material + quantidade), com "adicionar" e "remover" ----------
let seqItem = 0;
const linhaItem = opcoes => {
  const n = ++seqItem;
  return `<div class="item-form">${selecao({ id: `it-p-${n}`, rotulo: "Material", opcoes, vazio: "Escolha o material…" })}` +
    `${campo({ id: `it-q-${n}`, rotulo: "Qtd.", tipo: "number", min: "0.01", step: "0.01", inputmode: "decimal" })}` +
    `<button type="button" class="icone-btn" data-remover aria-label="Remover este item">✕</button></div>`;
};

/** HTML do bloco de itens. Depois de pôr no DOM, chame ligarItens(form, opcoes). */
export const blocoItens = (opcoes, linhas = 1) =>
  `<fieldset class="itens" style="border:0;padding:0;margin:12px 0 0"><legend class="campo" style="font-weight:600;font-size:14px;padding:0">Itens</legend>` +
  `<div class="itens-form">${Array.from({ length: linhas }, () => linhaItem(opcoes)).join("")}</div>` +
  `<button type="button" class="link" data-adicionar>+ adicionar item</button></fieldset>`;

export function ligarItens(form, opcoes) {
  const lista = form.querySelector(".itens-form");
  form.querySelector("[data-adicionar]").addEventListener("click", () => {
    lista.insertAdjacentHTML("beforeend", linhaItem(opcoes));
    lista.lastElementChild.querySelector("select").focus();
  });
  lista.addEventListener("click", e => {
    const b = e.target.closest("[data-remover]");
    if (!b) return;
    if (lista.children.length > 1) b.closest(".item-form").remove();
    else b.closest(".item-form").querySelectorAll("select,input").forEach(x => { x.value = ""; });
  });
}

/** Lê as linhas preenchidas: [{produto, quantidade}] (linha sem material é ignorada) */
export function lerItens(form) {
  return [...form.querySelectorAll(".item-form")].map(l => ({
    produto: l.querySelector("select").value,
    quantidade: l.querySelector("input").value === "" ? 0 : Number(l.querySelector("input").value)
  })).filter(i => i.produto);
}

// ---------- Envio ----------
/** A gravação deu certo? Qualquer 2xx: criar devolve 201, mudar situação pode devolver 200. */
export const deuCerto = r => r.status >= 200 && r.status < 300;

/** Desliga o botão enquanto a chamada roda (evita clique duplo = gravação duplicada) */
export async function comBotao(botao, fn) {
  const texto = botao.textContent;
  botao.disabled = true;
  botao.textContent = "Gravando…";
  try { return await fn(); } finally { botao.disabled = false; botao.textContent = texto; }
}

/**
 * Mostra o resultado de uma gravação em `alvo`: sucesso (conteúdo de sucesso(corpo)) ou erro da API,
 * sempre com "Ver chamada da API" (é o que o entrevistador quer ver: o contrato).
 */
export function mostrarResultado(alvo, { metodo, caminho, corpo, r, titulo = "Gravado", sucesso = () => "" , tituloErro = "Não gravou" }) {
  const det = detalhesChamada(metodo, caminho, corpo, r);
  alvo.innerHTML = deuCerto(r)
    ? cartao(`<p>✓ ${esc((r.corpo && r.corpo.mensagem) || "Operação concluída.")}</p>${sucesso(r.corpo)}${det}`, { tom: "ok", titulo })
    : erroCaixa(`${tituloErro} (HTTP ${r.status || "sem resposta"})`, r, det);
  alvo.scrollIntoView({ block: "nearest", behavior: "smooth" });
}

/** Tabela padrão de itens movimentados (o que saiu/entrou de cada lote) */
export const tabelaItens = (itens, legenda = "") => tabela({
  legenda,
  colunas: [
    { rotulo: "Material", f: i => `${esc(i.descricao)}<span class="mut">${esc(i.produto)}</span>` },
    { rotulo: "Lote", f: i => (i.lote ? `${esc(i.lote)}<span class="mut">val. ${br(i.validade)}</span>` : `<span class="mut">sem lote</span>`) },
    { rotulo: "Qtd.", n: true, f: i => `${num(i.quantidade, 0)} ${esc(i.unidade || "")}` }
  ],
  linhas: itens
});

/**
 * Carrega e desenha: mostra "carregando", chama a API e entrega o corpo para desenhar (ou o erro).
 * Se outra consulta no mesmo alvo começou depois desta (filtro trocado rápido), esta resposta é
 * descartada e devolve null: a tela nunca mostra um resultado mais velho por cima de um mais novo.
 */
let seqCarga = 0;
export async function carregar(alvo, app, caminho, desenhar, tituloErro = "Não foi possível carregar") {
  const minha = String(++seqCarga);
  alvo.dataset.carga = minha;
  alvo.innerHTML = `<p class="carregando" role="status">Carregando…</p>`;
  const r = await app.chamar("GET", caminho);
  if (alvo.dataset.carga !== minha) return null;
  if (r.status !== 200) { alvo.innerHTML = erroCaixa(`${tituloErro} (HTTP ${r.status || "sem resposta"})`, r); return null; }
  desenhar(r.corpo);
  return r.corpo;
}
