/*
 * Casca do app: conexão (demonstração ou API), sessão (unidade + perfil), menu e navegação.
 *
 * Navegação por hash: #/tela/sub  (ex.: #/estoque/alertas). Cada tela é um módulo carregado só
 * quando aberto e recebe uma <section> nova a cada abertura: uma resposta que chega atrasada
 * cai numa seção que já saiu da página e não bagunça a tela atual.
 *
 * Toda tela recebe o objeto "app" (o contrato está em docs/07-sistema-app.md):
 *   app.chamar(metodo, caminho, corpo) -> Promise<{status, corpo}>   (igual nos dois modos)
 *   app.filial, app.papel, app.cad (cadastros), app.hoje, app.pode(papeis), app.navegar(hash)
 *   app.toast(msg, tom), app.confirmar(msg, opcoes), app.recarregarCadastros(), app.buscar()
 */
import { TELAS, GRUPOS } from "./telas/registro.js";
import { esc, toast, confirmar, instalarDicas, carregando, erroCaixa, botao } from "./ui.js";
import { icone } from "./icones.js";
import { hojeISO } from "./nucleo/datas.js";

const $ = s => document.querySelector(s);
const ler = (chave, padrao) => { try { return JSON.parse(localStorage.getItem(chave)) ?? padrao; } catch { return padrao; } };
const gravar = (chave, valor) => { try { localStorage.setItem(chave, JSON.stringify(valor)); } catch { /* modo privado */ } };

const NOMES_PAPEL = { gestor: "Gestão", assistencial: "Assistencial", farmacia: "Farmácia", suprimentos: "Suprimentos", financeiro: "Financeiro", academico: "Acadêmico", rh: "RH" };
// Atalhos da barra inferior (celular), por perfil: o que cada um mais usa
const ATALHOS = {
  gestor: ["painel", "leitos", "estoque", "financeiro"],
  assistencial: ["painel", "leitos", "cirurgias", "farmacia"],
  farmacia: ["painel", "farmacia", "estoque", "recebimento"],
  suprimentos: ["painel", "estoque", "compras", "recebimento"],
  financeiro: ["painel", "financeiro", "custos", "patrimonio"],
  academico: ["painel", "ensino", "pesquisa", "estoque"],
  rh: ["painel", "rh", "escala", "folha"]
};

// Tema: "auto" segue o aparelho; claro/escuro fixam (o CSS usa light-dark(), então basta o color-scheme da raiz)
const TEMAS = ["auto", "claro", "escuro"];
// A barra do navegador/sistema no celular (meta theme-color) acompanha o topo: verde claro ou o verde-noite do tema escuro
const escuroNoAparelho = matchMedia("(prefers-color-scheme: dark)");
const aplicarTema = t => {
  document.documentElement.style.colorScheme = t === "claro" ? "light" : t === "escuro" ? "dark" : "";
  const escuro = t === "escuro" || (t !== "claro" && escuroNoAparelho.matches);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", escuro ? "#0b3d2a" : "#00a86b");
};
aplicarTema(ler("hm-tema", "auto"));
escuroNoAparelho.addEventListener("change", () => aplicarTema(ler("hm-tema", "auto")));

const sessao = { filial: "01", papel: "gestor", ...ler("hm-sessao", {}) };
let conexao = ler("hm-conexao", null); // {modo: "demo" | "api", base}
let demo = null;                       // o "servidor" no navegador (só no modo demonstração)
let cad = null;                        // cadastros: unidades, produtos, CCs, kits, fornecedores, perfis

// ---------- Adaptador: a MESMA chamada nos dois modos ----------
async function chamar(metodo, caminho, corpo) {
  if (conexao.modo !== "api") {
    if (!demo) demo = (await import("./demo.js")).criarDemo();
    return demo.chamar(metodo, caminho, corpo, { filial: sessao.filial, papel: sessao.papel });
  }
  const base = (conexao.base || "").replace(/\/+$/, "");
  try {
    const resp = await fetch(base + caminho, {
      method: metodo,
      // tenantId = "empresa,filial", como o REST do Protheus espera. X-HM-Papel é só da simulação
      // (no Protheus, quem é o usuário vem do token de login, nunca de um header que o app escolhe).
      headers: { "Content-Type": "application/json", tenantId: `01,${sessao.filial}`, "X-HM-Papel": sessao.papel },
      body: corpo === undefined ? undefined : JSON.stringify(corpo)
    });
    let dados;
    try { dados = await resp.json(); } catch { dados = { erro: `Resposta sem JSON (HTTP ${resp.status}).` }; }
    return { status: resp.status, corpo: dados };
  } catch (e) {
    return { status: 0, corpo: { erro: `Sem conexao com a API (${base || location.origin}). ${e.message}` } };
  }
}

async function prepararConexao() {
  if (conexao && (conexao.modo === "demo" || conexao.modo === "api")) return;
  conexao = { modo: "demo", base: "" };
  // Sem escolha salva: se este endereço tem config.json (a API simulada serve um), usa a API.
  try {
    const r = await fetch("config.json", { cache: "no-store" });
    if (r.ok) { const c = await r.json(); if (c.modo === "api") conexao = { modo: "api", base: c.base || "" }; }
  } catch { /* GitHub Pages: não tem config.json, fica na demonstração */ }
}

async function recarregarCadastros() {
  const r = await chamar("GET", "/api/hm/v1/cadastros");
  if (r.status !== 200) { cad = null; return r; }
  cad = r.corpo;
  if (!cad.filiais[sessao.filial]) sessao.filial = Object.keys(cad.filiais)[0];
  if (!cad.papeis[sessao.papel]) sessao.papel = "gestor";
  desenharCasca();
  return r;
}

const pode = papeis => sessao.papel === "gestor" || !papeis || papeis.includes(sessao.papel);

const app = {
  chamar,
  get filial() { return sessao.filial; },
  get papel() { return sessao.papel; },
  get cad() { return cad; },
  get hoje() { return hojeISO(); },
  get modo() { return conexao.modo; },
  get conexao() { return { ...conexao }; },
  get unidade() { return cad ? cad.filiais[sessao.filial] : null; },
  pode,
  navegar: hash => { if (location.hash === hash) renderizar(); else location.hash = hash; },
  toast, confirmar, recarregarCadastros,
  get tema() { const t = ler("hm-tema", "auto"); return TEMAS.includes(t) ? t : "auto"; },
  definirTema(t) { if (!TEMAS.includes(t)) return; gravar("hm-tema", t); aplicarTema(t); },
  // Busca global (lupa do alto ou "/"): o módulo só é baixado na primeira vez
  async buscar() { if (!cad) return; (await import("./busca.js")).abrirBusca(app); },
  // Troca a unidade (como o seletor do alto) e, se pedido, vai para outra tela
  trocarFilial(filial, hash = location.hash) {
    if (!cad || !cad.filiais[filial]) return false;
    sessao.filial = filial;
    gravar("hm-sessao", sessao);
    desenharCasca();
    toast(`Unidade: ${cad.filiais[filial].nome}`, "info");
    app.navegar(hash);
    return true;
  },
  async definirConexao(nova) {
    conexao = { modo: nova.modo === "api" ? "api" : "demo", base: nova.base || "" };
    gravar("hm-conexao", conexao);
    await iniciarDados();
  },
  async reiniciarDemo() {
    if (conexao.modo === "api") return chamar("POST", "/demo/reiniciar");
    if (!demo) demo = (await import("./demo.js")).criarDemo();
    demo.reiniciar();
    return { status: 200, corpo: { mensagem: "Dados de demonstracao reiniciados." } };
  }
};

// ---------- Casca: marca, unidade/perfil, menu lateral, barra inferior ----------
function seletores(sufixo) {
  if (!cad) return "";
  const un = Object.entries(cad.filiais).map(([c, f]) => `<option value="${esc(c)}"${c === sessao.filial ? " selected" : ""}>${esc(f.sigla)} · ${esc(f.nome)}</option>`).join("");
  const pp = Object.keys(cad.papeis).map(p => `<option value="${esc(p)}"${p === sessao.papel ? " selected" : ""}>${esc(NOMES_PAPEL[p] || p)}</option>`).join("");
  return `<label class="sr" for="un-${sufixo}">Unidade</label><select id="un-${sufixo}" data-ctx="filial">${un}</select>` +
         `<label class="sr" for="pp-${sufixo}">Perfil</label><select id="pp-${sufixo}" data-ctx="papel" title="Perfil de acesso (simulado)">${pp}</select>`;
}

function desenharCasca() {
  const un = cad ? cad.filiais[sessao.filial] : null;
  $("#abrirMenu").innerHTML = icone("menu");
  $("#abrirBusca").innerHTML = icone("lupa");
  $("#marca").innerHTML = `${icone("cruz")}<span><h1>Complexo Hospital Modelo</h1><small>${un ? esc(un.nome) : "Sistema integrado"}</small></span>`;
  $("#ctxDesk").innerHTML = seletores("d");
  $("#ctxMobile").innerHTML = seletores("m");
  const api = conexao.modo === "api";
  const modo = $("#modo");
  modo.className = "modo" + (api ? " api" : "");
  modo.textContent = api ? "API" : "demonstração";
  modo.title = api ? `Dados da API ${conexao.base || location.host}` : "Dados simulados, guardados só neste aparelho";

  const visiveis = TELAS.filter(t => pode(t.papeis));
  $("#lateral").innerHTML =
    `<div class="cab-lateral"><b>Módulos</b><button class="icone-btn fechar" type="button" id="fecharMenu" aria-label="Fechar menu">${icone("fechar")}</button></div>` +
    GRUPOS.map(g => {
      const itens = visiveis.filter(t => t.grupo === g);
      return itens.length ? `<h2 class="grupo">${esc(g)}</h2>` + itens.map(t => `<a href="#/${t.id}" data-tela="${t.id}">${icone(t.icone)}${esc(t.titulo)}</a>`).join("") : "";
    }).join("");
  $("#fecharMenu").addEventListener("click", fecharMenu);

  const atalhos = (ATALHOS[sessao.papel] || ATALHOS.gestor).map(id => TELAS.find(t => t.id === id)).filter(t => t && pode(t.papeis));
  $("#barraInf").innerHTML = atalhos.map(t => `<a href="#/${t.id}" data-tela="${t.id}">${icone(t.icone)}<span>${esc(t.curto || t.titulo.split(" ")[0])}</span></a>`).join("") +
    `<button type="button" id="maisMenu" aria-controls="lateral" aria-expanded="false">${icone("mais")}<span>Menu</span></button>`;
  $("#barraInf").style.gridTemplateColumns = `repeat(${atalhos.length + 1},1fr)`;
  $("#maisMenu").addEventListener("click", abrirMenu);
  marcarMenu(rotaAtual().id);
}

function marcarMenu(id) {
  document.querySelectorAll("[data-tela]").forEach(a => {
    if (a.dataset.tela === id) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
  });
}

let abridor = null; // botão que abriu o menu (topo ou barra inferior): o foco volta para ele ao fechar
function abrirMenu(e) {
  abridor = (e && e.currentTarget) || null;
  $("#lateral").classList.add("aberta");
  $("#veu").hidden = false;
  $("#abrirMenu").setAttribute("aria-expanded", "true");
  if ($("#maisMenu")) $("#maisMenu").setAttribute("aria-expanded", "true");
  const atual = $("#lateral [aria-current=page]") || $("#lateral a");
  if (atual) atual.focus();
}
function fecharMenu() {
  if (!$("#lateral").classList.contains("aberta")) return;
  $("#lateral").classList.remove("aberta");
  $("#veu").hidden = true;
  $("#abrirMenu").setAttribute("aria-expanded", "false");
  if ($("#maisMenu")) $("#maisMenu").setAttribute("aria-expanded", "false");
  // O menu fechado fica invisível: o foco não pode ficar preso lá dentro (Esc, véu, botão fechar).
  // Na navegação, o hashchange leva o foco para o conteúdo logo depois.
  const volta = abridor && abridor.isConnected ? abridor : $("#abrirMenu");
  if (volta && volta.offsetParent !== null) volta.focus();
}

// ---------- Navegação ----------
function rotaAtual() {
  const [id, ...resto] = location.hash.replace(/^#\/?/, "").split("/");
  return { id: id || "painel", sub: resto.join("/") };
}

let geracao = 0;
async function renderizar() {
  const { id, sub } = rotaAtual();
  const tela = TELAS.find(t => t.id === id) || TELAS[0];
  marcarMenu(tela.id);
  fecharMenu();
  document.title = `${tela.titulo} · Complexo Hospital Modelo`;
  const minha = ++geracao;
  const main = $("#conteudo");
  const sec = document.createElement("section");
  sec.dataset.tela = tela.id;
  sec.innerHTML = carregando();
  main.replaceChildren(sec);

  if (!cad && tela.id !== "sobre") {
    sec.innerHTML = erroCaixa("Não foi possível carregar os cadastros", { corpo: { erro: "A API não respondeu. Confira a conexão." } },
      `<div class="acoes"><a class="go" href="#/sobre">Ver conexão</a>${botao("Tentar de novo", { acao: "tentar", classe: "sec" })}</div>`);
    sec.querySelector("[data-acao=tentar]").addEventListener("click", iniciarDados);
    return;
  }
  if (!pode(tela.papeis)) {
    sec.innerHTML = `<h2>${esc(tela.titulo)}</h2><div class="card atencao"><p>⚠ O perfil <b>${esc(NOMES_PAPEL[sessao.papel])}</b> não acessa esta tela.</p>` +
      `<p class="mut">Troque o perfil no alto da página para ver como cada área usa o sistema. A API também confere: esconder do menu é conforto, não segurança.</p><a class="go" href="#/painel">Ir para o painel</a></div>`;
    return;
  }
  try {
    const modulo = await tela.carregar();
    if (minha !== geracao) return; // o usuário já foi para outra tela
    await modulo.render(sec, app, sub);
  } catch (e) {
    console.error(e);
    if (minha === geracao) sec.innerHTML = erroCaixa(`Não foi possível abrir ${tela.titulo}`, { corpo: { erro: e.message } });
  }
}

async function iniciarDados() {
  const r = await recarregarCadastros();
  if (r.status !== 200) desenharCasca();
  renderizar();
}

// ---------- Eventos globais ----------
function trocarContexto(e) {
  const s = e.target.closest("select[data-ctx]");
  if (!s) return;
  sessao[s.dataset.ctx] = s.value;
  gravar("hm-sessao", sessao);
  desenharCasca();
  // desenharCasca troca os <select>: devolve o foco ao novo, senão quem usa teclado volta ao início da página
  const novo = document.getElementById(s.id);
  if (novo) novo.focus();
  const tela = TELAS.find(t => t.id === rotaAtual().id);
  if (tela && !pode(tela.papeis)) location.hash = "#/painel"; else renderizar();
  toast(s.dataset.ctx === "filial" ? `Unidade: ${cad.filiais[sessao.filial].nome}` : `Perfil: ${NOMES_PAPEL[sessao.papel]}`, "info");
}

async function iniciar() {
  instalarDicas();
  // "Pular para o conteúdo" é href="#conteudo": deixar o navegador seguir trocaria o hash e a tela (iria para o painel)
  $(".pular").addEventListener("click", e => { e.preventDefault(); $("#conteudo").focus(); });
  document.addEventListener("change", trocarContexto);
  $("#abrirMenu").addEventListener("click", abrirMenu);
  $("#veu").addEventListener("click", fecharMenu);
  document.addEventListener("keydown", e => {
    if (e.key === "Escape") fecharMenu();
    // "/" abre a busca, menos quando a pessoa está digitando num campo
    const digitando = e.target.closest && e.target.closest("input,textarea,select,[contenteditable]");
    if (e.key === "/" && !digitando && !e.ctrlKey && !e.metaKey && !e.altKey && !document.querySelector("dialog[open]")) { e.preventDefault(); app.buscar(); }
  });
  $("#abrirBusca").addEventListener("click", () => app.buscar());
  // Sem internet: no modo API nada grava; no modo demonstração o app segue (tudo roda no aparelho)
  const rede = () => {
    document.body.classList.toggle("offline", !navigator.onLine);
    if (!navigator.onLine) toast(conexao && conexao.modo === "api" ? "Sem internet: a API não responde até a conexão voltar." : "Sem internet: a demonstração continua funcionando neste aparelho.", "atencao");
  };
  window.addEventListener("offline", rede);
  window.addEventListener("online", () => { document.body.classList.remove("offline"); toast("Conexão de volta.", "ok"); });
  window.addEventListener("hashchange", () => { renderizar(); window.scrollTo(0, 0); $("#conteudo").focus({ preventScroll: true }); });
  await prepararConexao();
  await iniciarDados();
  if (!navigator.onLine) rede(); // abriu já sem internet (o app veio do cache do service worker)
  // a busca é baixada à parte; buscá-la agora evita perder as primeiras letras digitadas depois do "/"
  setTimeout(() => import("./busca.js").catch(() => {}), 1500);
  // Versão nova do app: é o próprio sw.js que recarrega as janelas abertas (funciona até em página da versão antiga)
  if ("serviceWorker" in navigator && location.protocol.startsWith("http")) navigator.serviceWorker.register("sw.js").catch(() => {});
}

iniciar();
