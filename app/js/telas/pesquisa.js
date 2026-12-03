/*
 * Pesquisa: projetos da Faculdade (unidade 04) com a verba de MATERIAIS de cada um.
 * Fluxo 5 do sistema (Pesquisa -> estoque -> custos): a requisição avulsa com o código do projeto baixa o
 * estoque da faculdade (SD3 com projeto = código) e esse consumo é o que gasta a verba.
 * Rotas: /projetos, /projetos/:codigo, /projetos/:codigo/situacao (domínio acadêmico) e /requisicoes-avulsas (estoque).
 */
import { esc, br, num, moeda, chip, kpis, tabela, cartao, campo, selecao, botao, lerFormulario, vazio, barras, medidor } from "../ui.js";
import { montarAbas, comBotao, mostrarResultado, carregar, opcoesCC, deuCerto } from "./comum.js";
import { somaMeses } from "../nucleo/datas.js";

const API = "/api/hm/v1";
const ESCREVE = ["academico"];
const STATUS = { ativo: ["ativo", "ok"], suspenso: ["suspenso", "atencao"], encerrado: ["encerrado", ""] };
const VERBA = { ok: "", atencao: "atencao", critico: "critico" };
const naFaculdade = app => app.filial === "04";

const ABAS = [
  { id: "projetos", rotulo: "Projetos" },
  { id: "projeto", rotulo: "Detalhe" },
  { id: "novo", rotulo: "Novo projeto", papeis: ESCREVE }
];

// Vai para a faculdade (unidade 04) e abre o destino: a casca troca a unidade como o seletor do alto faria
function irParaFaculdade(app, hash) {
  if (naFaculdade(app)) return app.navegar(hash);
  app.trocarFilial("04", hash);
}

export async function render(el, app, sub) {
  const lead = `Projetos de pesquisa da Faculdade (unidade 04). A verba de cada projeto é para <b>materiais</b>: ` +
    `toda requisição de estoque com o código do projeto entra no consumo (SD3) e gasta a verba.` +
    (naFaculdade(app) ? "" : ` Você está no <b>${esc(app.unidade.nome)}</b>: daqui dá para consultar; cadastrar, mudar a situação e requisitar materiais é na unidade 04.`);
  const { ativa, corpo } = montarAbas(el, app, { id: "pesquisa", titulo: "Pesquisa", lead, abas: ABAS, sub });
  await ({ projetos, projeto, novo })[ativa](corpo, app, (sub || "").split("/")[1] || "");
}

// ---------- Mudança de situação (suspender, reativar, encerrar): usada na lista e no detalhe ----------
const podeMudar = app => app.pode(ESCREVE) && naFaculdade(app);
function botoesSituacao(p) {
  const b = (status, texto, classe = "mini") => `<button type="button" class="${classe}" data-prj="${esc(p.codigo)}" data-status="${status}">${esc(texto)}</button>`;
  if (p.status === "ativo") return b("suspenso", "Suspender") + " " + b("encerrado", "Encerrar");
  if (p.status === "suspenso") return b("ativo", "Reativar") + " " + b("encerrado", "Encerrar");
  return `<span class="mut">Encerrado: não volta a ficar ativo.</span>`;
}

function ligarSituacao(container, alvo, app, depois) {
  container.addEventListener("click", async e => {
    const b = e.target.closest("button[data-prj]");
    if (!b) return;
    const { prj, status } = b.dataset;
    const textos = {
      suspenso: `Suspender o projeto ${prj}?\nEnquanto suspenso, o estoque não aceita requisição com este projeto.`,
      ativo: `Reativar o projeto ${prj}?`,
      encerrado: `Encerrar o projeto ${prj}?\nÉ definitivo: um projeto encerrado não volta a ficar ativo.`
    };
    if (!(await app.confirmar(textos[status], { ok: b.textContent, perigo: status === "encerrado" }))) return;
    await comBotao(b, async () => {
      const caminho = `${API}/projetos/${encodeURIComponent(prj)}/situacao`, corpo = { status };
      const r = await app.chamar("POST", caminho, corpo);
      mostrarResultado(alvo, { metodo: "POST", caminho, corpo, r, titulo: `Projeto ${prj}: ${STATUS[status][0]}`, tituloErro: "Não mudou" });
      if (deuCerto(r)) { app.toast(`Projeto ${prj}: ${STATUS[status][0]}`); depois(); }
    });
  });
}

// Como requisitar materiais para um projeto (fluxo Pesquisa -> estoque -> custos)
function cartaoRequisicao(app) {
  if (!app.pode(ESCREVE)) return "";
  const texto = `<p>Os materiais de um projeto saem do <b>estoque da faculdade</b> pela requisição avulsa: escolha o centro de custo ` +
    `<b>440101 · Pesquisa Clínica</b> e o projeto (só os ativos aparecem). O custo de cada item entra no consumo do projeto.</p>`;
  return naFaculdade(app)
    ? cartao(`${texto}<div class="acoes"><a class="go" href="#/estoque/avulsa">Requisitar materiais</a></div>`, { titulo: "Requisitar materiais para um projeto" })
    : cartao(`${texto}<p class="mut">A requisição baixa o estoque da unidade em que você está. Como os projetos são da FMCS, o botão troca a unidade para 04 ` +
        `(o mesmo seletor do alto da tela) e abre a requisição avulsa.</p><div class="acoes">${botao("Trocar para a FMCS e requisitar", { acao: "ir-req" })}</div>`,
        { titulo: "Requisitar materiais para um projeto", tom: "info" });
}

// ---------- Lista de projetos ----------
async function projetos(el, app) {
  el.innerHTML = `<div id="r-prj"></div><div id="l-prj"></div>`;
  const alvo = el.querySelector("#r-prj"), listaEl = el.querySelector("#l-prj");
  const consultar = () => carregar(listaEl, app, `${API}/projetos`, d => {
    const ativos = d.projetos.filter(p => p.status === "ativo");
    const pctAtivos = d.verbaAtivos > 0 ? (d.consumoAtivos / d.verbaAtivos) * 100 : 0;
    const perto = d.projetos.filter(p => p.status !== "encerrado" && p.situacaoVerba !== "ok").length;
    const ordem = { ativo: 0, suspenso: 1, encerrado: 2 };
    const lista = [...d.projetos].sort((a, b) => ordem[a.status] - ordem[b.status] || a.codigo.localeCompare(b.codigo));
    listaEl.innerHTML = kpis([
      { rotulo: "Projetos ativos", valor: ativos.length, detalhe: `${d.projetos.length} no total` },
      { rotulo: "Verba de materiais (ativos)", valor: d.verbaAtivos, formato: "moeda" },
      { rotulo: "Consumido (ativos)", valor: d.consumoAtivos, formato: "moeda", detalhe: `${num(pctAtivos, 1)}% da verba` },
      { rotulo: "Perto ou acima da verba", valor: perto, tom: perto ? "atencao" : "ok", detalhe: "85% ou mais usado" }
    ]) + `<div class="grade" style="margin-top:14px">` + lista.map(p => cartao(
      `<p>${chip(...STATUS[p.status])} <span class="mut">${esc(p.codigo)} · ${esc(p.coordenador)}</span></p>` +
      medidor({ rotulo: "Verba de materiais", valor: p.consumo, total: p.orcamento }) +
      `<p class="mut">${esc(p.financiador)} · ${br(p.inicio)} a ${br(p.fim)}${p.status === "ativo" && p.diasParaFim >= 0 ? ` (faltam ${num(p.diasParaFim)} dias)` : ""}<br>` +
      `CC ${esc(p.centroCusto)} ${esc(p.descricaoCC)} · saldo ${moeda(p.saldo)}</p>` +
      `<div class="acoes"><a href="#/pesquisa/projeto/${encodeURIComponent(p.codigo)}">Ver consumo e movimentos</a>${podeMudar(app) ? botoesSituacao(p) : ""}</div>`,
      { titulo: p.titulo, tom: p.status === "encerrado" ? "" : VERBA[p.situacaoVerba] })).join("") + `</div>` + cartaoRequisicao(app);
    const ir = listaEl.querySelector("[data-acao=ir-req]");
    if (ir) ir.addEventListener("click", () => irParaFaculdade(app, "#/estoque/avulsa"));
  });
  if (podeMudar(app)) ligarSituacao(listaEl, alvo, app, consultar);
  await consultar();
}

// ---------- Detalhe: consumo por material e movimentos da SD3 ----------
async function projeto(el, app, codigo) {
  const r = await app.chamar("GET", `${API}/projetos`);
  if (r.status !== 200) { await carregar(el, app, `${API}/projetos`, () => {}); return; }
  const lista = r.corpo.projetos;
  if (!lista.length) { el.innerHTML = vazio("Nenhum projeto cadastrado."); return; }
  const cod = lista.some(p => p.codigo === codigo) ? codigo : (lista.find(p => p.status === "ativo") || lista[0]).codigo;
  el.innerHTML = `<div class="filtros">${selecao({ id: "prj", rotulo: "Projeto", valor: cod,
      opcoes: lista.map(p => [p.codigo, `${p.codigo} · ${p.titulo}${p.status !== "ativo" ? ` (${STATUS[p.status][0]})` : ""}`]) })}</div>
    <div id="r-det"></div><div id="d-det"></div>`;
  el.querySelector("#prj").addEventListener("change", e => app.navegar(`#/pesquisa/projeto/${encodeURIComponent(e.target.value)}`));
  const alvo = el.querySelector("#r-det"), det = el.querySelector("#d-det");
  const consultar = () => carregar(det, app, `${API}/projetos/${encodeURIComponent(cod)}`, p => {
    det.innerHTML = cartao(
      `<p>${chip(...STATUS[p.status])} <span class="mut">${esc(p.codigo)}</span></p>` +
      tabela({ linhas: [
        ["Coordenação", esc(p.coordenador)], ["Financiador", esc(p.financiador)], ["Vigência", `${br(p.inicio)} a ${br(p.fim)}`],
        ["Centro de custo", `${esc(p.centroCusto)} · ${esc(p.descricaoCC)} (unidade ${esc(p.filial)})`],
        ["Verba de materiais", moeda(p.orcamento)], ["Consumido", `${moeda(p.consumo)} · saldo ${moeda(p.saldo)}`]],
        colunas: [{ rotulo: "Campo", f: l => esc(l[0]) }, { rotulo: "Valor", f: l => l[1] }] }) +
      medidor({ rotulo: "Verba de materiais usada", valor: p.consumo, total: p.orcamento }) +
      (podeMudar(app) ? `<div class="acoes">${botoesSituacao(p)}</div>` : ""),
      { titulo: p.titulo, tom: p.status === "encerrado" ? "" : VERBA[p.situacaoVerba] }) +
      `<div class="grade" style="margin-top:14px">` +
      cartao(barras({ titulo: "Consumo por material (R$)", formato: "moeda", vazio: "Nenhum material requisitado para este projeto.",
        dados: p.porProduto.map(x => ({ rotulo: x.descricao, valor: x.custo, detalhe: `${num(x.quantidade)} ${x.unidade}` })) })) +
      cartao(tabela({ legenda: `${p.movimentos.length} movimento(s) na SD3 com o projeto ${p.codigo}`, vazio: "Nenhum movimento.", linhas: p.movimentos, colunas: [
        { rotulo: "Data", f: m => `${br(m.emissao)}<span class="mut">doc. ${esc(m.doc)}</span>` },
        { rotulo: "Material", f: m => `${esc(m.descricao)}<span class="mut">${esc(m.produto)}${m.lote ? " · lote " + esc(m.lote) : ""}</span>` },
        { rotulo: "Qtd.", n: true, f: m => `${num(m.quantidade)} ${esc(m.unidade)}` },
        { rotulo: "Custo", n: true, f: m => moeda(m.custo) }] }), { titulo: "Movimentos (SD3)" }) + `</div>` + cartaoRequisicao(app);
    const ir = det.querySelector("[data-acao=ir-req]");
    if (ir) ir.addEventListener("click", () => irParaFaculdade(app, "#/estoque/avulsa"));
  });
  if (podeMudar(app)) ligarSituacao(det, alvo, app, consultar);
  await consultar();
}

// ---------- Novo projeto ----------
async function novo(el, app) {
  if (!naFaculdade(app)) {
    el.innerHTML = cartao(`<p>ℹ Projetos de pesquisa são cadastrados na Faculdade (unidade 04): o centro de custo do projeto é de lá e a API recusa o cadastro em outra unidade.</p>` +
      `<div class="acoes">${botao("Ir para a faculdade (unidade 04)", { acao: "ir-fac" })}</div>`, { tom: "info" });
    el.querySelector("[data-acao=ir-fac]").addEventListener("click", () => irParaFaculdade(app, "#/pesquisa/novo"));
    return;
  }
  el.innerHTML = `<form class="card" id="f-prj" novalidate>
    <p class="mut">A verba é só de materiais (o que sai do estoque). O código do projeto (PRJ…) é gerado pela API.</p>
    ${campo({ id: "titulo", rotulo: "Título", maxlength: "90", autocomplete: "off" })}
    <div class="linha">${campo({ id: "coordenador", rotulo: "Coordenação", maxlength: "60", placeholder: "Profa. Dra. Nome Sobrenome", autocomplete: "off" })}
    ${campo({ id: "financiador", rotulo: "Financiador", maxlength: "60", valor: "Edital interno de pesquisa" })}</div>
    <div class="linha">${selecao({ id: "centroCusto", rotulo: "Centro de custo (unidade 04)", opcoes: opcoesCC(app.cad, "04", { todos: true }), valor: "440101" })}
    ${campo({ id: "orcamento", rotulo: "Verba de materiais (R$)", tipo: "number", min: "0.01", step: "0.01", inputmode: "decimal" })}</div>
    <div class="linha">${campo({ id: "inicio", rotulo: "Início", tipo: "date", valor: app.hoje })}
    ${campo({ id: "fim", rotulo: "Fim", tipo: "date", valor: somaMeses(app.hoje, 12) })}</div>
    <div class="acoes">${botao("Cadastrar projeto", { tipo: "submit" })}</div></form><div id="r-novo"></div>`;
  const f = el.querySelector("#f-prj"), alvo = el.querySelector("#r-novo");
  f.addEventListener("submit", e => {
    e.preventDefault();
    comBotao(f.querySelector("[type=submit]"), async () => {
      const v = lerFormulario(f);
      const corpo = { ...v, orcamento: v.orcamento === "" ? 0 : v.orcamento };
      const r = await app.chamar("POST", `${API}/projetos`, corpo);
      mostrarResultado(alvo, { metodo: "POST", caminho: `${API}/projetos`, corpo, r, titulo: r.corpo.codigo ? `Projeto ${r.corpo.codigo}` : "Gravado",
        sucesso: c => `<p class="mut">${esc(c.projeto.titulo)} · verba ${moeda(c.projeto.orcamento)} · ${br(c.projeto.inicio)} a ${br(c.projeto.fim)}</p>` +
          `<div class="acoes"><a class="go" href="#/pesquisa/projeto/${encodeURIComponent(c.codigo)}">Ver projeto</a></div>` });
      if (deuCerto(r)) { app.toast(`Projeto ${r.corpo.codigo} cadastrado`); f.reset(); }
    });
  });
}
