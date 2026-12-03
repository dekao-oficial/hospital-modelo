/*
 * Estoque da unidade: saldo com lotes (FEFO), posição e valor, requisição de kit cirúrgico,
 * requisição avulsa, transferência entre unidades, histórico e alertas.
 * Fontes ADVPL equivalentes: HMESTAPI (saldo/requisições/alertas), U_HMRQKIT, U_HMLOTES, HMEST004.
 */
import { esc, br, num, moeda, chip, kpis, tabela, barras, cartao, campo, selecao, area, botao, lerFormulario, vazio } from "../ui.js";
import { montarAbas, opcoesProdutos, opcoesCC, opcoesFiliais, blocoItens, ligarItens, lerItens, comBotao, mostrarResultado, tabelaItens, carregar, nomeCC, deuCerto } from "./comum.js";

const ABAS = [
  { id: "saldo", rotulo: "Saldo" },
  { id: "posicao", rotulo: "Posição" },
  { id: "kit", rotulo: "Requisitar kit", papeis: ["assistencial", "farmacia"] },
  { id: "avulsa", rotulo: "Requisição avulsa", papeis: ["assistencial", "farmacia", "academico"] },
  { id: "transferencia", rotulo: "Transferir", papeis: ["farmacia"] },
  { id: "requisicoes", rotulo: "Requisições" },
  { id: "movimentos", rotulo: "Movimentos" },
  { id: "alertas", rotulo: "Alertas" }
];

const TM = { "501": "Requisição", "502": "Dispensação", "999": "Transferência (saída)", "499": "Transferência (entrada)" };

export async function render(el, app, sub) {
  const { ativa, corpo } = montarAbas(el, app, {
    id: "estoque", titulo: "Estoque", sub, abas: ABAS,
    lead: `Materiais e medicamentos de <b>${esc(app.unidade.nome)}</b>. Saída sempre pelo lote que vence primeiro (FEFO).`
  });
  // #/estoque/saldo/<código> (vem da busca global) abre o saldo já no material
  const [, produto] = (sub || "").split("/");
  await ({ saldo, posicao, kit, avulsa, transferencia, requisicoes, movimentos, alertas })[ativa](corpo, app, produto);
}

// ---------- Saldo de um material ----------
async function saldo(el, app, pedido) {
  const inicial = pedido && app.cad.produtos[pedido] ? pedido : "MAT000101";
  el.innerHTML = `<form class="card" id="f-saldo">${selecao({ id: "produto", rotulo: "Material", opcoes: opcoesProdutos(app.cad), valor: inicial })}</form><div id="r-saldo"></div>`;
  const f = el.querySelector("#f-saldo"), alvo = el.querySelector("#r-saldo");
  const consultar = () => carregar(alvo, app, `/api/hm/v1/saldo?produto=${encodeURIComponent(f.produto.value)}`, s => {
    const abaixo = s.saldo < s.pontoPedido;
    const naoEstoca = !s.pontoPedido && !s.saldo;
    alvo.innerHTML = cartao(
      `<p class="mut">${esc(s.produto)} · armazém ${esc(s.local)}</p><p class="big">${num(s.saldo)} <small style="font-size:16px">${esc(s.unidade)}</small></p>` +
      `<p>${naoEstoca ? chip("esta unidade não estoca este material") : abaixo ? chip(`abaixo do ponto de pedido (${num(s.pontoPedido)})`, "atencao") : chip(`ponto de pedido ${num(s.pontoPedido)}`, "ok")}</p>` +
      (s.lotes.length
        ? tabela({ legenda: "Lotes válidos, na ordem em que saem (FEFO)", colunas: [
            { rotulo: "Lote", f: l => `${esc(l.lote)} ${l.primeiro ? chip("sai primeiro", "info") : ""}` },
            { rotulo: "Validade", f: l => br(l.validade) },
            { rotulo: "Disponível", n: true, f: l => num(l.disponivel) }], linhas: s.lotes.map((l, i) => ({ ...l, primeiro: i === 0 })) })
        : `<p class="mut">${app.cad.produtos[s.produto].rastro === "L" ? "Nenhum lote válido com saldo." : "Material sem controle de lote."}</p>`),
      { titulo: s.descricao, tom: abaixo ? "atencao" : "" });
  });
  f.produto.addEventListener("change", consultar);
  await consultar();
}

// ---------- Posição de estoque ----------
async function posicao(el, app) {
  el.innerHTML = `<div class="filtros">${selecao({ id: "tipo", rotulo: "Tipo", opcoes: [["", "Todos"], ["MC", "Material de consumo"], ["ME", "Medicamento"]] })}</div><div id="r-pos"></div>`;
  const alvo = el.querySelector("#r-pos"), tipo = el.querySelector("#tipo");
  const consultar = () => carregar(alvo, app, `/api/hm/v1/estoque${tipo.value ? "?tipo=" + tipo.value : ""}`, d => {
    const abaixo = d.itens.filter(i => i.saldo < i.pontoPedido).length;
    const vencido = d.itens.reduce((s, i) => s + i.vencido * i.custoMedio, 0);
    const top = [...d.itens].sort((a, b) => b.valor - a.valor).slice(0, 8);
    alvo.innerHTML = kpis([
      { rotulo: "Valor em estoque", valor: d.valorTotal, formato: "moeda" },
      { rotulo: "Itens", valor: d.itens.length },
      { rotulo: "Abaixo do ponto de pedido", valor: abaixo, tom: abaixo ? "atencao" : "ok", link: "#/estoque/alertas" },
      { rotulo: "Valor vencido na prateleira", valor: vencido, formato: "moeda", tom: vencido ? "critico" : "ok" }
    ]) + `<div class="grade" style="margin-top:14px">` +
      cartao(barras({ titulo: "Valor em estoque: os 8 maiores", dados: top.map(i => ({ rotulo: i.descricao, valor: i.valor, detalhe: `${num(i.saldo)} ${i.unidade}` })), formato: "moeda" })) +
      cartao(tabela({ colunas: [
        { rotulo: "Material", f: i => `${esc(i.descricao)}<span class="mut">${esc(i.produto)} · arm. ${esc(i.local)}</span>` },
        { rotulo: "Saldo", n: true, f: i => `${num(i.saldo)} ${esc(i.unidade)}` },
        { rotulo: "Situação", f: i => i.vencido > 0 ? chip(`${num(i.vencido)} vencido`, "critico") : i.saldo < i.pontoPedido ? chip("repor", "atencao")
            : !i.pontoPedido && !i.saldo ? chip("não estoca") : chip("ok", "ok") },
        { rotulo: "Valor", n: true, f: i => moeda(i.valor) }], linhas: d.itens })) + `</div>`;
  });
  tipo.addEventListener("change", consultar);
  await consultar();
}

// ---------- Requisição de kit (U_HMRQKIT) ----------
async function kit(el, app) {
  const kits = Object.entries(app.cad.kits).map(([c, k]) => [c, `${c} · ${k.desc}${k.bloq ? " (bloqueado)" : ""}`]);
  el.innerHTML = `<form class="card" id="f-kit" novalidate>
    <p class="mut">Baixa todos os itens do kit de uma vez, lote a lote (FEFO), no centro de custo do setor. Se faltar qualquer item, nada é gravado.</p>
    ${selecao({ id: "kit", rotulo: "Kit cirúrgico", opcoes: kits, vazio: "Escolha o kit…" })}
    <div class="linha">${campo({ id: "quantidade", rotulo: "Quantidade de kits", tipo: "number", valor: "1", min: "1", step: "1", inputmode: "numeric" })}
    ${selecao({ id: "centroCusto", rotulo: "Centro de custo", opcoes: opcoesCC(app.cad, app.filial, { todos: true }), vazio: "Padrão do kit" })}</div>
    ${campo({ id: "cirurgia", rotulo: "Número da cirurgia", valor: "", placeholder: "CIR2026004501", maxlength: "15", ajuda: "Mesma cirurgia + mesmo kit = requisição duplicada (a API recusa, a não ser que seja complementar)." })}
    <div class="acoes">${botao("Requisitar kit", { tipo: "submit" })}</div></form><div id="r-kit"></div>`;
  const f = el.querySelector("#f-kit"), alvo = el.querySelector("#r-kit");
  f.kit.addEventListener("change", () => {
    const k = app.cad.kits[f.kit.value];
    f.centroCusto.value = k && k.cc && app.cad.ccs[app.filial][k.cc] ? k.cc : "";
  });
  const enviar = async complementar => {
    const v = lerFormulario(f);
    const corpo = { kit: v.kit, quantidade: v.quantidade === "" ? 0 : v.quantidade, cirurgia: v.cirurgia };
    if (v.centroCusto) corpo.centroCusto = v.centroCusto;
    if (complementar) corpo.complementar = true;
    const r = await app.chamar("POST", "/api/hm/v1/requisicoes", corpo);
    mostrarResultado(alvo, { metodo: "POST", caminho: "/api/hm/v1/requisicoes", corpo, r, titulo: r.corpo.numero ? `Requisição ${r.corpo.numero}` : "Gravado",
      sucesso: c => `<p class="mut">Documento ${esc(c.documento)}</p>${tabelaItens(c.itens)}` });
    if (deuCerto(r)) app.toast(`Requisição ${r.corpo.numero} gravada`);
    if (r.status === 409) {
      alvo.querySelector(".card").insertAdjacentHTML("beforeend", `<div class="acoes">${botao("Requisitar mesmo assim (complementar)", { acao: "comp", classe: "sec" })}</div>`);
      const bComp = alvo.querySelector("[data-acao=comp]");
      bComp.addEventListener("click", async () => {
        // comBotao: o botão fica desligado enquanto grava (dois cliques = duas requisições complementares)
        if (await app.confirmar("Gravar uma requisição COMPLEMENTAR do mesmo kit para esta cirurgia?\nUse só quando o primeiro kit não bastou.", { ok: "Gravar complementar" })) await comBotao(bComp, () => enviar(true));
      });
    }
  };
  f.addEventListener("submit", e => { e.preventDefault(); comBotao(f.querySelector("[type=submit]"), () => enviar(false)); });
}

// ---------- Requisição avulsa (setor ou projeto de pesquisa) ----------
async function avulsa(el, app) {
  const opcoes = opcoesProdutos(app.cad);
  const ehFaculdade = app.unidade.tipo === "faculdade";
  let projetos = [];
  if (ehFaculdade) {
    const r = await app.chamar("GET", "/api/hm/v1/projetos");
    if (r.status === 200) projetos = (r.corpo.projetos || []).filter(p => p.status === "ativo").map(p => [p.codigo, `${p.codigo} · ${p.titulo}`]);
  }
  el.innerHTML = `<form class="card" id="f-av" novalidate>
    <p class="mut">Materiais para um setor, sem kit (reposição de posto, aula prática, projeto de pesquisa).</p>
    ${selecao({ id: "centroCusto", rotulo: "Centro de custo", opcoes: opcoesCC(app.cad, app.filial, { todos: true }), vazio: "Escolha…" })}
    ${ehFaculdade ? selecao({ id: "projeto", rotulo: "Projeto de pesquisa (opcional)", opcoes: projetos, vazio: "Nenhum" }) : ""}
    ${blocoItens(opcoes, 2)}
    ${area({ id: "observacao", rotulo: "Observação", maxlength: "120" })}
    <div class="acoes">${botao("Requisitar", { tipo: "submit" })}</div></form><div id="r-av"></div>`;
  const f = el.querySelector("#f-av"), alvo = el.querySelector("#r-av");
  ligarItens(f, opcoes);
  f.addEventListener("submit", e => {
    e.preventDefault();
    comBotao(f.querySelector("[type=submit]"), async () => {
      const v = lerFormulario(f);
      const corpo = { centroCusto: v.centroCusto, itens: lerItens(f), observacao: v.observacao };
      if (v.projeto) corpo.projeto = v.projeto;
      const r = await app.chamar("POST", "/api/hm/v1/requisicoes-avulsas", corpo);
      mostrarResultado(alvo, { metodo: "POST", caminho: "/api/hm/v1/requisicoes-avulsas", corpo, r, titulo: `Documento ${r.corpo.documento || ""}`, sucesso: c => tabelaItens(c.itens) });
      if (deuCerto(r)) app.toast(`Requisição ${r.corpo.documento} gravada`);
    });
  });
}

// ---------- Transferência entre unidades ----------
async function transferencia(el, app) {
  const opcoes = opcoesProdutos(app.cad);
  el.innerHTML = `<form class="card" id="f-tr" novalidate>
    <p class="mut">Sai desta unidade pelo lote que vence primeiro e entra na outra com o mesmo lote e validade. Transferência não é consumo: não pesa no custo do setor.</p>
    ${selecao({ id: "destino", rotulo: "Unidade de destino", opcoes: opcoesFiliais(app.cad, app.filial), vazio: "Escolha…" })}
    ${blocoItens(opcoes, 1)}
    <div class="acoes">${botao("Transferir", { tipo: "submit" })}</div></form><div id="r-tr"></div>`;
  const f = el.querySelector("#f-tr"), alvo = el.querySelector("#r-tr");
  ligarItens(f, opcoes);
  f.addEventListener("submit", e => {
    e.preventDefault();
    comBotao(f.querySelector("[type=submit]"), async () => {
      const corpo = { destino: f.destino.value, itens: lerItens(f) };
      const r = await app.chamar("POST", "/api/hm/v1/transferencias", corpo);
      mostrarResultado(alvo, { metodo: "POST", caminho: "/api/hm/v1/transferencias", corpo, r, titulo: `Transferência ${r.corpo.documento || ""}`, sucesso: c => tabelaItens(c.itens) });
      if (deuCerto(r)) app.toast(`Transferência ${r.corpo.documento} gravada`);
    });
  });
}

// ---------- Requisições de kit ----------
async function requisicoes(el, app) {
  el.innerHTML = `<form class="filtros" id="f-rq">${campo({ id: "cirurgia", rotulo: "Buscar por cirurgia", placeholder: "CIR2026004498" })}
    ${selecao({ id: "dias", rotulo: "Período", opcoes: [["7", "7 dias"], ["30", "30 dias"], ["90", "90 dias"]], valor: "30" })}
    ${botao("Buscar", { tipo: "submit", classe: "sec" })}</form><div id="r-rq"></div>`;
  const f = el.querySelector("#f-rq"), alvo = el.querySelector("#r-rq");
  const consultar = () => {
    const q = f.cirurgia.value.trim() ? `cirurgia=${encodeURIComponent(f.cirurgia.value.trim())}` : `dias=${f.dias.value}`;
    return carregar(alvo, app, `/api/hm/v1/requisicoes?${q}`, d => {
      alvo.innerHTML = d.requisicoes.length ? d.requisicoes.map(z => cartao(
        `<p class="mut">${br(z.data)} · cirurgia <b>${esc(z.cirurgia)}</b> · CC ${esc(z.centroCusto)} ${esc(z.descricaoCC)} · doc. ${esc(z.documento)} ${z.complementar ? chip("complementar", "info") : ""}</p>` + tabelaItens(z.itens),
        { titulo: `${z.numero} · ${z.descricaoKit} × ${z.quantidade}` })).join("") : vazio("Nenhuma requisição de kit encontrada.");
    });
  };
  f.addEventListener("submit", e => { e.preventDefault(); consultar(); });
  await consultar();
}

// ---------- Movimentos (SD3) ----------
async function movimentos(el, app) {
  el.innerHTML = `<div class="filtros">${selecao({ id: "dias", rotulo: "Período", opcoes: [["1", "Hoje e ontem"], ["7", "7 dias"], ["30", "30 dias"]], valor: "7" })}
    ${selecao({ id: "produto", rotulo: "Material", opcoes: opcoesProdutos(app.cad), vazio: "Todos" })}</div><div id="r-mv"></div>`;
  const alvo = el.querySelector("#r-mv"), dias = el.querySelector("#dias"), prod = el.querySelector("#produto");
  const consultar = () => carregar(alvo, app, `/api/hm/v1/movimentos?dias=${dias.value}${prod.value ? "&produto=" + prod.value : ""}`, d => {
    alvo.innerHTML = tabela({ vazio: "Nenhum movimento no período.", legenda: `${d.movimentos.length} movimento(s)${d.movimentos.length >= 500 ? " (os 500 mais recentes)" : ""}`, colunas: [
      { rotulo: "Data", f: m => `${br(m.emissao)}<span class="mut">doc. ${esc(m.doc)}</span>` },
      { rotulo: "Tipo", f: m => `${esc(TM[m.tm] || "TM " + m.tm)}<span class="mut">TM ${esc(m.tm)}</span>` },
      { rotulo: "Material", f: m => `${esc(m.descricao)}<span class="mut">${esc(m.produto)}${m.lote ? " · lote " + esc(m.lote) : ""}</span>` },
      { rotulo: "Destino", f: m => `${m.centroCusto ? esc(m.centroCusto) + " " + esc(nomeCC(app.cad, app.filial, m.centroCusto)) : ""}${m.projeto ? `<span class="mut">projeto ${esc(m.projeto)}</span>` : ""}${m.paciente ? `<span class="mut">paciente ${esc(m.paciente)}</span>` : ""}<span class="mut">${esc(m.origem)}</span>` },
      { rotulo: "Qtd.", n: true, f: m => `${num(m.quantidade)} ${esc(m.unidade)}` },
      { rotulo: "Custo", n: true, f: m => moeda(m.custo) }], linhas: d.movimentos });
  });
  dias.addEventListener("change", consultar);
  prod.addEventListener("change", consultar);
  await consultar();
}

// ---------- Alertas (job HMEST004) ----------
async function alertas(el, app) {
  el.innerHTML = `<div class="filtros">${selecao({ id: "dias", rotulo: "Avisar validade em até", opcoes: [["15", "15 dias"], ["30", "30 dias"], ["60", "60 dias"], ["90", "90 dias"]], valor: "30" })}</div><div id="r-al"></div>`;
  const alvo = el.querySelector("#r-al"), dias = el.querySelector("#dias");
  const consultar = () => carregar(alvo, app, `/api/hm/v1/alertas?dias=${dias.value}`, a => {
    alvo.innerHTML = `<div class="grade">` +
      cartao(tabela({ vazio: "Nenhum lote vencido ou vencendo no período.", colunas: [
        { rotulo: "Material", f: l => `${esc(l.descricao)}<span class="mut">${esc(l.produto)} · lote ${esc(l.lote)}</span>` },
        { rotulo: "Validade", f: l => `${br(l.validade)}<br>${l.vencido ? chip(`vencido há ${-l.dias} dia(s)`, "critico") : chip(`vence em ${l.dias} dia(s)`, l.dias <= 7 ? "atencao" : "info")}` },
        { rotulo: "Saldo", n: true, f: l => num(l.saldo) }], linhas: a.lotes }), { titulo: `Lotes vencidos ou vencendo em até ${a.dias} dias` }) +
      cartao(tabela({ vazio: "Nenhum material abaixo do ponto de pedido.", colunas: [
        { rotulo: "Material", f: p => `${esc(p.descricao)}<span class="mut">${esc(p.produto)}</span>` },
        { rotulo: "Saldo", n: true, f: p => `${num(p.saldo)} ${esc(p.unidade)}` },
        { rotulo: "Ponto de pedido", n: true, f: p => num(p.pontoPedido) }], linhas: a.pontoPedido }) +
        (a.pontoPedido.length && app.pode(["suprimentos", "farmacia", "assistencial", "academico"]) ? `<div class="acoes"><a class="go" href="#/compras/nova">Pedir reposição (solicitação de compra)</a></div>` : ""),
        { titulo: "Abaixo do ponto de pedido" }) + `</div>`;
  });
  dias.addEventListener("change", consultar);
  await consultar();
}
