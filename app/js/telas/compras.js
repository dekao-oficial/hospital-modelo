/*
 * Compras: solicitação de compra (SC1), aprovação por alçada e pedido de compra (SC7).
 * Rotinas Protheus equivalentes: MATA110 (solicitação), MATA170 (sugestão pelo ponto de pedido),
 * alçada de aprovação e MATA121 (pedido). A nota de entrada fica na tela Recebimento.
 */
import { esc, br, num, moeda, chip, kpis, tabela, cartao, campo, selecao, area, botao, lerFormulario, vazio } from "../ui.js";
import { montarAbas, opcoesProdutos, opcoesCC, opcoesFornecedores, blocoItens, ligarItens, lerItens, comBotao, mostrarResultado, carregar, deuCerto } from "./comum.js";

const API = "/api/hm/v1";
const PODE_SOLICITAR = ["suprimentos", "farmacia", "assistencial", "academico"];
const PODE_SUGERIR = ["suprimentos", "farmacia"];
const PODE_COMPRAR = ["suprimentos"]; // aprovar, reprovar e gerar pedido (a Gestão passa em tudo)

const PERFIL = { gestor: "Gestão", suprimentos: "Suprimentos", farmacia: "Farmácia", assistencial: "Assistencial", academico: "Acadêmico", financeiro: "Financeiro" };
const SITUACAO_SC = { aberta: ["aguardando aprovação", "atencao"], aprovada: ["aprovada", "ok"], reprovada: ["reprovada", "critico"], atendida: ["virou pedido", "info"] };
const SITUACAO_PC = { aberto: ["aberto", "info"], parcial: ["entrega parcial", "atencao"], atendido: ["recebido", "ok"] };

export async function render(el, app, sub) {
  // quantas esperam aprovação (número na aba Aprovar)
  let pendentes = 0;
  if (app.pode(PODE_COMPRAR)) {
    const r = await app.chamar("GET", `${API}/solicitacoes?status=aberta`);
    if (r.status === 200) pendentes = r.corpo.solicitacoes.length;
  }
  const { ativa, corpo } = montarAbas(el, app, {
    id: "compras", titulo: "Compras", sub,
    abas: [
      { id: "solicitacoes", rotulo: "Solicitações" },
      { id: "nova", rotulo: "Nova solicitação", papeis: PODE_SOLICITAR },
      { id: "aprovar", rotulo: "Aprovar", papeis: PODE_COMPRAR, badge: pendentes || "" },
      { id: "pedidos", rotulo: "Pedidos" }
    ],
    lead: `Solicitação, aprovação e pedido de compra de <b>${esc(app.unidade.nome)}</b>. A nota fiscal do fornecedor entra na tela Recebimento.`
  });
  await ({ solicitacoes, nova, aprovar, pedidos })[ativa](corpo, app);
}

// ---------- Peças desta tela ----------
const chipDe = (mapa, status) => chip(...(mapa[status] || [status, ""]));
const chipAlcada = acima => acima ? chip("acima da alçada: só a Gestão aprova", "atencao") : chip("dentro da alçada de Compras", "ok");

const itensResumo = itens => itens.map(i => `<span class="mut">${num(i.quantidade)} ${esc(i.unidade)} · ${esc(i.descricao)}</span>`).join("");

const tabelaSC = itens => tabela({ colunas: [
  { rotulo: "Material", f: i => `${esc(i.descricao)}<span class="mut">${esc(i.produto)}</span>` },
  { rotulo: "Qtd.", n: true, f: i => `${num(i.quantidade)} ${esc(i.unidade)}` },
  { rotulo: "Custo", n: true, f: i => moeda(i.custo) },
  { rotulo: "Valor", n: true, f: i => moeda(i.valor) }], linhas: itens });

const tabelaPC = itens => tabela({ colunas: [
  { rotulo: "Material", f: i => `${esc(i.descricao)}<span class="mut">${esc(i.produto)}</span>` },
  { rotulo: "Qtd.", n: true, f: i => `${num(i.quantidade)} ${esc(i.unidade)}` },
  { rotulo: "Preço", n: true, f: i => moeda(i.preco) },
  { rotulo: "Total", n: true, f: i => moeda(i.total) }], linhas: itens });

function situacaoSC(s) {
  const d = s.decisao;
  return chipDe(SITUACAO_SC, s.status) + (s.status === "aberta" && s.acimaAlcada ? ` ${chip("só a Gestão aprova", "atencao")}` : "") +
    (d ? `<span class="mut">${s.status === "reprovada" ? "reprovada" : "aprovada"} por ${esc(PERFIL[d.papel] || d.papel)} em ${br(d.data)}</span>` : "") +
    (d && d.motivo ? `<span class="mut">Motivo: ${esc(d.motivo)}</span>` : "") +
    (s.pedido ? `<span class="mut">pedido ${esc(s.pedido)}</span>` : "");
}

// Resultado de uma solicitação gravada (manual ou sugerida)
const resumoGravada = (c, app) =>
  `<p>Valor estimado <b>${moeda(c.valor)}</b> ${chipAlcada(c.acimaAlcada)}</p>${tabelaSC(c.itens)}` +
  (c.ignorados && c.ignorados.length ? `<p class="mut">Já estavam em sugestão aberta: ${c.ignorados.map(i => `${esc(i.produto)} (solicitação ${esc(i.solicitacao)})`).join(", ")}</p>` : "") +
  (app.pode(PODE_COMPRAR) ? `<div class="acoes"><a class="go" href="#/compras/aprovar">Ir para a aprovação</a></div>` : "");

// ---------- Solicitações (lista) ----------
async function solicitacoes(el, app) {
  el.innerHTML = `<div class="filtros">${selecao({ id: "status", rotulo: "Situação", opcoes: [["", "Todas"], ["aberta", "Aguardando aprovação"],
    ["aprovada", "Aprovadas (sem pedido)"], ["atendida", "Viraram pedido"], ["reprovada", "Reprovadas"]] })}</div><div id="r-sc"></div>`;
  const alvo = el.querySelector("#r-sc"), st = el.querySelector("#status");
  const consultar = () => carregar(alvo, app, `${API}/solicitacoes${st.value ? "?status=" + st.value : ""}`, d => {
    const abertas = d.solicitacoes.filter(s => s.status === "aberta");
    const aprovadas = d.solicitacoes.filter(s => s.status === "aprovada").length;
    alvo.innerHTML = (st.value ? "" : kpis([
      { rotulo: "Aguardando aprovação", valor: abertas.length, tom: abertas.length ? "atencao" : "ok", link: app.pode(PODE_COMPRAR) ? "#/compras/aprovar" : undefined },
      { rotulo: "Valor aguardando", valor: abertas.reduce((s, x) => s + x.valor, 0), formato: "moeda" },
      { rotulo: "Aprovadas sem pedido", valor: aprovadas, tom: aprovadas ? "atencao" : "", link: "#/compras/pedidos" }
    ])) + tabela({ vazio: "Nenhuma solicitação encontrada.", legenda: `${d.solicitacoes.length} solicitação(ões) · alçada de Compras: ${moeda(d.alcada)}`, colunas: [
      { rotulo: "Solicitação", f: s => `<b>${esc(s.numero)}</b><span class="mut">${br(s.emissao)}${s.origem === "sugestao" ? " · ponto de pedido" : ""}</span><span class="mut">por ${esc(PERFIL[s.solicitante] || s.solicitante)}</span>` },
      { rotulo: "Centro de custo", f: s => `${esc(s.centroCusto)}<span class="mut">${esc(s.descricaoCC)}</span>` },
      { rotulo: "Itens", f: s => itensResumo(s.itens) },
      { rotulo: "Valor estimado", n: true, f: s => moeda(s.valor) },
      { rotulo: "Situação", f: situacaoSC }], linhas: d.solicitacoes });
  });
  st.addEventListener("change", consultar);
  await consultar();
}

// ---------- Nova solicitação (manual ou sugerida pelo ponto de pedido) ----------
const cartaoPrevia = p => cartao(
  `<p class="mut">Materiais desta unidade abaixo do ponto de pedido (os mesmos do alerta do estoque). A sugestão pede ` +
  `<b>2 × ponto de pedido − saldo</b>, arredondado para cima, no centro de custo ${esc(p.centroCusto)} · ${esc(p.descricaoCC)}.</p>` +
  tabela({ vazio: "Nenhum material abaixo do ponto de pedido.", colunas: [
    { rotulo: "Material", f: i => `${esc(i.descricao)}<span class="mut">${esc(i.produto)}</span>` },
    { rotulo: "Saldo / ponto", n: true, f: i => `${num(i.saldo)} / ${num(i.pontoPedido)}` },
    { rotulo: "Sugerido", n: true, f: i => i.solicitacao ? `<span class="mut">já na solicitação ${esc(i.solicitacao)}</span>` : `${num(i.quantidade)} ${esc(i.unidade)}` }],
    linhas: p.itens }), { titulo: "Sugestão pelo ponto de pedido" });

async function nova(el, app) {
  const opcoes = opcoesProdutos(app.cad);
  const podeSugerir = app.pode(PODE_SUGERIR);
  // a prévia traz a alçada e o centro de custo do almoxarifado/farmácia da unidade
  const pr = await app.chamar("GET", `${API}/solicitacoes/sugestao`);
  const previa = pr.status === 200 ? pr.corpo : null;
  const alcada = previa ? previa.alcada : 5000;
  el.innerHTML = `<form class="card" id="f-sc" novalidate>
    <p class="mut">O setor diz o que precisa; Compras aprova (até ${moeda(alcada)}; acima disso, só a Gestão) e transforma em pedido para um fornecedor. O valor é estimado pelo custo do cadastro.</p>
    ${selecao({ id: "centroCusto", rotulo: "Centro de custo", opcoes: opcoesCC(app.cad, app.filial, { todos: true }), vazio: "Escolha…", valor: podeSugerir && previa ? previa.centroCusto : "" })}
    ${blocoItens(opcoes, 2)}
    <p id="estimativa" aria-live="polite"></p>
    ${area({ id: "observacao", rotulo: "Observação", maxlength: "120" })}
    <div class="acoes">${botao("Enviar solicitação", { tipo: "submit" })}${podeSugerir ? botao("Sugerir pelo ponto de pedido", { acao: "sugerir", classe: "sec" }) : ""}</div>
  </form><div id="r-sc"></div><div id="previa">${podeSugerir && previa ? cartaoPrevia(previa) : ""}</div>`;
  const f = el.querySelector("#f-sc"), alvo = el.querySelector("#r-sc"), est = el.querySelector("#estimativa");
  ligarItens(f, opcoes);

  // valor estimado enquanto digita (a API recalcula e é quem decide)
  const estimar = () => {
    const total = lerItens(f).reduce((s, i) => s + (i.quantidade > 0 && app.cad.produtos[i.produto] ? i.quantidade * app.cad.produtos[i.produto].custo : 0), 0);
    est.innerHTML = total > 0 ? `Valor estimado: <b>${moeda(total)}</b> ${chipAlcada(total > alcada)}` : "";
  };
  f.addEventListener("input", estimar);
  f.addEventListener("change", estimar);
  f.addEventListener("click", e => { if (e.target.closest("[data-remover]")) estimar(); });

  f.addEventListener("submit", e => {
    e.preventDefault();
    comBotao(f.querySelector("[type=submit]"), async () => {
      const v = lerFormulario(f);
      const corpo = { centroCusto: v.centroCusto, itens: lerItens(f), observacao: v.observacao };
      const r = await app.chamar("POST", `${API}/solicitacoes`, corpo);
      mostrarResultado(alvo, { metodo: "POST", caminho: `${API}/solicitacoes`, corpo, r, titulo: `Solicitação ${r.corpo.numero || ""}`, sucesso: c => resumoGravada(c, app) });
      if (deuCerto(r)) app.toast(`Solicitação ${r.corpo.numero} enviada para aprovação`);
    });
  });

  const bSug = f.querySelector("[data-acao=sugerir]");
  if (bSug) bSug.addEventListener("click", () => comBotao(bSug, async () => {
    // mostra o que vai ser pedido antes de gravar; sem nada novo, deixa a API explicar (422/409)
    const p = await app.chamar("GET", `${API}/solicitacoes/sugestao`);
    const novos = p.status === 200 ? p.corpo.itens.filter(i => !i.solicitacao) : [];
    if (novos.length) {
      const lista = novos.map(i => `- ${i.produto} ${i.descricao}: ${num(i.quantidade)} ${i.unidade}`).join("\n");
      const msg = `Criar uma solicitação no centro de custo ${p.corpo.centroCusto} (${p.corpo.descricaoCC}) com ${novos.length} material(is) abaixo do ponto de pedido?\n\n${lista}\n\nValor estimado: ${moeda(p.corpo.valor)}`;
      if (!await app.confirmar(msg, { ok: "Criar solicitação" })) return;
    }
    const r = await app.chamar("POST", `${API}/solicitacoes/sugestao`);
    mostrarResultado(alvo, { metodo: "POST", caminho: `${API}/solicitacoes/sugestao`, r, titulo: `Solicitação ${r.corpo.numero || ""} (ponto de pedido)`, sucesso: c => resumoGravada(c, app) });
    if (deuCerto(r)) {
      app.toast(`Solicitação ${r.corpo.numero} sugerida pelo ponto de pedido`);
      const nova = await app.chamar("GET", `${API}/solicitacoes/sugestao`);
      if (nova.status === 200) el.querySelector("#previa").innerHTML = cartaoPrevia(nova.corpo);
    }
  }));
}

// ---------- Aprovar (alçada) ----------
const cartaoAprovar = s => `<div class="card${s.acimaAlcada ? " atencao" : ""}" data-sc="${esc(s.numero)}">
  <h3>Solicitação ${esc(s.numero)} · ${moeda(s.valor)}</h3>
  <p class="mut">${br(s.emissao)} · CC ${esc(s.centroCusto)} ${esc(s.descricaoCC)} · pedida por ${esc(PERFIL[s.solicitante] || s.solicitante)}${s.origem === "sugestao" ? " · sugestão pelo ponto de pedido" : ""}</p>
  <p>${chipAlcada(s.acimaAlcada)}</p>
  ${tabelaSC(s.itens)}
  ${s.observacao ? `<p class="mut">Observação: ${esc(s.observacao)}</p>` : ""}
  ${campo({ id: `motivo-${s.numero}`, rotulo: "Motivo (obrigatório para reprovar)", maxlength: "120", placeholder: "Ex.: quantidade acima do consumo do setor", autocomplete: "off" })}
  <div class="acoes">${botao("Aprovar", { acao: "aprovar" })}${botao("Reprovar", { acao: "reprovar", classe: "sec" })}</div></div>`;

async function aprovar(el, app) {
  el.innerHTML = `<div id="regra"></div><div id="r-ap"></div><div id="l-ap"></div>`;
  const regra = el.querySelector("#regra"), res = el.querySelector("#r-ap"), lista = el.querySelector("#l-ap");
  const aba = el.parentElement && el.parentElement.querySelector('[data-seg="aprovar"]');
  const desenhar = () => carregar(lista, app, `${API}/solicitacoes?status=aberta`, d => {
    regra.innerHTML = cartao(
      `<p>Compras aprova solicitações de até <b>${moeda(d.alcada)}</b>. Acima disso, só o perfil <b>Gestão</b> aprova: ` +
      `a API recusa com 403 mesmo que o botão seja usado. Reprovar exige motivo.</p>` +
      `<p class="mut">Você está como ${esc(PERFIL[app.papel] || app.papel)}: ${app.papel === "gestor" ? "pode aprovar qualquer valor" : `aprova até ${moeda(d.alcada)}`}.</p>`,
      { titulo: "Regra de aprovação (alçada)" });
    lista.innerHTML = d.solicitacoes.length ? d.solicitacoes.map(cartaoAprovar).join("") : vazio("Nenhuma solicitação aguardando aprovação.");
    if (aba) aba.innerHTML = `Aprovar${d.solicitacoes.length ? ` <span class="badge">${d.solicitacoes.length}</span>` : ""}`;
  });
  lista.addEventListener("click", e => {
    const b = e.target.closest("[data-acao]");
    if (!b) return;
    const card = b.closest("[data-sc]"), numero = card.dataset.sc, aprova = b.dataset.acao === "aprovar";
    comBotao(b, async () => {
      const caminho = `${API}/solicitacoes/${encodeURIComponent(numero)}/${aprova ? "aprovar" : "reprovar"}`;
      const corpo = aprova ? undefined : { motivo: card.querySelector("input").value.trim() };
      const r = await app.chamar("POST", caminho, corpo);
      mostrarResultado(res, { metodo: "POST", caminho, corpo, r, titulo: `Solicitação ${numero} ${aprova ? "aprovada" : "reprovada"}`,
        tituloErro: `Solicitação ${numero}: não gravou`,
        sucesso: () => aprova && app.pode(PODE_COMPRAR) ? `<div class="acoes"><a class="go" href="#/compras/pedidos">Gerar pedido de compra</a></div>` : "" });
      if (deuCerto(r)) { app.toast(`Solicitação ${numero} ${aprova ? "aprovada" : "reprovada"}`); await desenhar(); }
    });
  });
  await desenhar();
}

// ---------- Pedidos (lista + novo pedido a partir de solicitações aprovadas) ----------
async function pedidos(el, app) {
  const podeCriar = app.pode(PODE_COMPRAR);
  el.innerHTML = (podeCriar ? `<div id="f-pc"></div><div id="r-pc"></div>` : "") +
    `<div class="filtros" style="margin-top:14px">${selecao({ id: "status", rotulo: "Situação", opcoes: [["", "Todos"], ["aberto,parcial", "A receber"], ["atendido", "Recebidos"]] })}</div><div id="l-pc"></div>`;
  const lista = el.querySelector("#l-pc"), st = el.querySelector("#status");
  const listar = () => carregar(lista, app, `${API}/pedidos${st.value ? "?status=" + st.value : ""}`, d => {
    lista.innerHTML = tabela({ vazio: "Nenhum pedido de compra.", legenda: `${d.pedidos.length} pedido(s)`, colunas: [
      { rotulo: "Pedido", f: p => `<b>${esc(p.numero)}</b><span class="mut">emitido ${br(p.emissao)}</span>` },
      { rotulo: "Fornecedor", f: p => `${esc(p.nomeFornecedor)}<span class="mut">${esc(p.fornecedor)}</span>` },
      { rotulo: "Entrega prevista", f: p => `${br(p.entrega)}${p.atrasado ? `<br>${chip("atrasado", "critico")}` : ""}` },
      { rotulo: "Itens (recebido / pedido)", f: p => p.itens.map(i => `<span class="mut">${num(i.recebido)} / ${num(i.quantidade)} ${esc(i.unidade)} · ${esc(i.descricao)}</span>`).join("") },
      { rotulo: "Valor", n: true, f: p => `${moeda(p.valor)}${p.valorPendente > 0 && p.valorPendente < p.valor ? `<span class="mut">falta ${moeda(p.valorPendente)}</span>` : ""}` },
      { rotulo: "Situação", f: p => chipDe(SITUACAO_PC, p.status) + (p.notas.length ? `<span class="mut">NF ${p.notas.map(n => esc(n.numero) + "/" + esc(n.serie)).join(", ")}</span>` : "") +
          (p.solicitacoes.length ? `<span class="mut">solicitação ${p.solicitacoes.map(esc).join(", ")}</span>` : "") }],
      linhas: d.pedidos });
  });
  st.addEventListener("change", listar);
  if (podeCriar) await formPedido(el.querySelector("#f-pc"), el.querySelector("#r-pc"), app, listar);
  await listar();
}

async function formPedido(wrap, alvo, app, depois) {
  const desenhar = () => carregar(wrap, app, `${API}/solicitacoes?status=aprovada`, d => {
    if (!d.solicitacoes.length) {
      wrap.innerHTML = cartao(vazio("Nenhuma solicitação aprovada esperando pedido.") + `<p class="mut">Solicitações aprovadas na aba Aprovar aparecem aqui.</p>`, { titulo: "Novo pedido de compra" });
      return;
    }
    wrap.innerHTML = `<form class="card" id="f-novo-pc" novalidate><h3>Novo pedido de compra</h3>
      <p class="mut">Junte solicitações aprovadas desta unidade num pedido para um fornecedor. O mesmo material de várias solicitações vira uma linha só. Preço = custo do cadastro; entrega prevista em 7 dias.</p>
      <fieldset style="border:0;padding:0;margin:8px 0 0"><legend style="font-weight:600;font-size:14px;padding:0">Solicitações aprovadas</legend>
      ${d.solicitacoes.map(s => `<label class="check"><input type="checkbox" name="sc" value="${esc(s.numero)}" data-valor="${s.valor}">` +
        `<span>${esc(s.numero)} · ${esc(s.descricaoCC)} · ${moeda(s.valor)}<small class="mut" style="display:block;font-weight:400">${s.itens.map(i => `${num(i.quantidade)} ${esc(i.unidade)} ${esc(i.descricao)}`).join(" · ")}</small></span></label>`).join("")}
      </fieldset>
      ${selecao({ id: "fornecedor", rotulo: "Fornecedor", opcoes: opcoesFornecedores(app.cad), vazio: "Escolha o fornecedor…" })}
      <p id="total-pc" class="mut" aria-live="polite"></p>
      <div class="acoes">${botao("Gerar pedido de compra", { tipo: "submit" })}</div></form>`;
    const f = wrap.querySelector("#f-novo-pc"), tot = wrap.querySelector("#total-pc");
    const marcadas = () => [...f.querySelectorAll("input[name=sc]:checked")];
    f.addEventListener("change", () => {
      const m = marcadas();
      tot.innerHTML = m.length ? `${m.length} solicitação(ões) · valor estimado <b>${moeda(m.reduce((s, x) => s + Number(x.dataset.valor), 0))}</b>` : "";
    });
    f.addEventListener("submit", e => {
      e.preventDefault();
      comBotao(f.querySelector("[type=submit]"), async () => {
        const corpo = { solicitacoes: marcadas().map(x => x.value), fornecedor: f.querySelector("#fornecedor").value };
        const r = await app.chamar("POST", `${API}/pedidos`, corpo);
        mostrarResultado(alvo, { metodo: "POST", caminho: `${API}/pedidos`, corpo, r, titulo: `Pedido de compra ${r.corpo.numero || ""}`,
          sucesso: c => `<p>${esc(c.nomeFornecedor)} · entrega prevista em <b>${br(c.entrega)}</b> · ${moeda(c.valor)}</p>${tabelaPC(c.itens)}` +
            (app.pode(["suprimentos", "farmacia"]) ? `<div class="acoes"><a class="go" href="#/recebimento/pendentes">Ver em Recebimento</a></div>` : "") });
        if (deuCerto(r)) { app.toast(`Pedido ${r.corpo.numero} gravado`); await desenhar(); await depois(); }
      });
    });
  });
  await desenhar();
}
