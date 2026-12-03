/*
 * Patrimônio (ativo fixo) da unidade: bens com depreciação linear e valor contábil, ordens de manutenção
 * (abrir e concluir; a externa com custo vira título a pagar) e cadastro de bem.
 * Fontes ADVPL equivalentes: ATFA010/ATFA012 (cadastro SN1/SN3), ATFA050 (cálculo da depreciação), ATFA030 (baixa).
 */
import { esc, br, num, moeda, chip, kpis, tabela, cartao, campo, area, selecao, botao, lerFormulario, vazio } from "../ui.js";
import { montarAbas, carregar, mostrarResultado, comBotao, opcoesCC, opcoesFornecedores, deuCerto, podeAbrir as abreTela } from "./comum.js";

const ABRE = ["assistencial", "suprimentos", "financeiro"];   // abrir ordem de manutenção
const CONCLUI = ["suprimentos", "financeiro"];                  // concluir ordem
const FINANCEIRO = ["financeiro"];                              // cadastrar e dar baixa em bem
const ABAS = [
  { id: "bens", rotulo: "Bens" },
  { id: "manutencao", rotulo: "Manutenção" },
  { id: "abrir", rotulo: "Abrir ordem", papeis: ABRE },
  { id: "novo", rotulo: "Novo bem", papeis: FINANCEIRO }
];
// Grupos e vida útil padrão (a API confere; aqui só para o formulário)
const GRUPOS = [["Equipamento médico", 120], ["Mobiliário", 120], ["Informática", 60], ["Veículo", 60]];
const SITUACAO = {
  ativo: ["em uso", "ok"],
  manutencao: ["em manutenção", "atencao"],
  baixado: ["baixado", ""]
};

export async function render(el, app, sub) {
  const { ativa, corpo } = montarAbas(el, app, {
    id: "patrimonio", titulo: "Patrimônio", sub, abas: ABAS,
    lead: `Equipamentos, móveis, computadores e veículos de <b>${esc(app.unidade.nome)}</b>: quanto valem hoje (depreciação linear) e as ordens de manutenção.`
  });
  const extra = (sub || "").split("/")[1] || "";
  await ({ bens, manutencao, abrir, novo })[ativa](corpo, app, extra);
}

// ---------- Bens ----------
const situacaoBem = b => {
  const [txt, tom] = SITUACAO[b.situacao] || [b.situacao, ""];
  let h = chip(b.situacao === "manutencao" && b.ordemAberta ? `${txt} (OS ${b.ordemAberta})` : txt, tom);
  if (b.situacao === "baixado" && b.baixa) h += `<span class="mut">em ${br(b.baixa.data)}: ${esc(b.baixa.motivo)}</span>`;
  else if (b.preventivaVencida) h += `<br>${chip(`preventiva vencida em ${br(b.proximaPreventiva)}`, "atencao")}`;
  else if (b.proximaPreventiva) h += `<span class="mut">preventiva ${br(b.proximaPreventiva)}</span>`;
  return h;
};

async function bens(el, app) {
  el.innerHTML = `<div class="filtros">
      ${selecao({ id: "grupo", rotulo: "Grupo", opcoes: GRUPOS.map(([g]) => [g, g]), vazio: "Todos" })}
      ${selecao({ id: "situacao", rotulo: "Situação", opcoes: [["ativo", "Em uso"], ["manutencao", "Em manutenção"], ["baixado", "Baixados"]], vazio: "Todas" })}
    </div><div id="r-bens"></div><div id="r-acao"></div>`;
  const alvo = el.querySelector("#r-bens"), res = el.querySelector("#r-acao");
  const grupo = el.querySelector("#grupo"), sit = el.querySelector("#situacao");
  const podeAbrir = app.pode(ABRE), podeBaixar = app.pode(FINANCEIRO);
  let lista = [];

  const consultar = () => {
    const q = new URLSearchParams();
    if (grupo.value) q.set("grupo", grupo.value);
    if (sit.value) q.set("situacao", sit.value);
    return carregar(alvo, app, `/api/hm/v1/bens${q.toString() ? "?" + q : ""}`, d => {
      lista = d.bens;
      const t = d.totais;
      const acoes = b => b.situacao !== "ativo" ? "" :
        (podeAbrir ? botao("Abrir ordem", { acao: "abrir", classe: "mini", "data-codigo": b.codigo, "aria-label": `Abrir ordem de manutenção para ${b.descricao}` }) : "") + " " +
        (podeBaixar ? botao("Dar baixa", { acao: "baixa", classe: "mini", "data-codigo": b.codigo, "aria-label": `Dar baixa em ${b.descricao}` }) : "");
      alvo.innerHTML = kpis([
        { rotulo: "Valor de aquisição", valor: t.valor, formato: "moeda", detalhe: `${num(t.quantidade)} bem(ns) em uso ou em manutenção` },
        { rotulo: "Depreciação acumulada", valor: t.acumulada, formato: "moeda" },
        { rotulo: "Valor contábil", valor: t.contabil, formato: "moeda", detalhe: "aquisição − depreciação" },
        { rotulo: "Depreciação do mês", valor: t.depreciacaoMensal, formato: "moeda", link: abreTela(app, "#/custos") ? "#/custos/setor" : undefined, detalhe: "entra no custo do setor" }
      ]) + cartao(tabela({
        vazio: "Nenhum bem com esse filtro.",
        legenda: "Depreciação linear: valor ÷ vida útil, mês a mês, até zerar o valor contábil",
        colunas: [
          { rotulo: "Bem", f: b => `<b>${esc(b.descricao)}</b><span class="mut">plaqueta ${esc(b.codigo)} · ${esc(b.grupo)}</span>` },
          { rotulo: "Setor", f: b => `${esc(b.descricaoCC)}<span class="mut">CC ${esc(b.centroCusto)}</span>` },
          { rotulo: "Aquisição", n: true, f: b => `${moeda(b.valor)}<span class="mut">${br(b.aquisicao)} · vida ${num(b.vidaUtilMeses)} meses</span>` },
          { rotulo: "Depreciação acumulada", n: true, f: b => `${moeda(b.depreciacao.acumulada)}<span class="mut">` +
              (b.depreciacao.totalmenteDepreciado ? "totalmente depreciado" : `${moeda(b.depreciacao.mensal)}/mês · ${b.depreciacao.meses} de ${b.vidaUtilMeses} meses`) + `</span>` },
          { rotulo: "Valor contábil", n: true, f: b => moeda(b.depreciacao.contabil) },
          { rotulo: "Situação", f: situacaoBem },
          ...(podeAbrir || podeBaixar ? [{ rotulo: "Ações", f: acoes }] : [])
        ],
        linhas: d.bens
      }), { titulo: "Bens da unidade" });
    });
  };

  alvo.addEventListener("click", e => {
    const b = e.target.closest("[data-acao]");
    if (!b) return;
    if (b.dataset.acao === "abrir") app.navegar(`#/patrimonio/abrir/${b.dataset.codigo}`);
    if (b.dataset.acao === "baixa") {
      const bem = lista.find(x => x.codigo === b.dataset.codigo);
      if (bem) formularioBaixa(res, app, bem, consultar);
    }
  });
  grupo.addEventListener("change", consultar);
  sit.addEventListener("change", consultar);
  await consultar();
}

function formularioBaixa(res, app, b, recarregar) {
  const caminho = `/api/hm/v1/bens/${encodeURIComponent(b.codigo)}/baixa`;
  res.innerHTML = `<form class="card atencao" id="f-bx" novalidate>
    <h3>Baixa do bem ${esc(b.codigo)}</h3>
    <p><b>${esc(b.descricao)}</b><br><span class="mut">Valor contábil hoje: ${moeda(b.depreciacao.contabil)}. Depois da baixa a depreciação para e o bem sai do valor do patrimônio.</span></p>
    ${area({ id: "motivo", rotulo: "Motivo da baixa", maxlength: "120", placeholder: "Ex.: venda, perda, obsolescência, doação" })}
    <div class="acoes">${botao("Dar baixa", { tipo: "submit", classe: "go perigo" })}${botao("Cancelar", { acao: "cancelar", classe: "sec" })}</div></form>`;
  const f = res.querySelector("#f-bx");
  f.motivo.focus();
  f.querySelector("[data-acao=cancelar]").addEventListener("click", () => { res.innerHTML = ""; });
  f.addEventListener("submit", async e => {
    e.preventDefault();
    const corpo = { motivo: f.motivo.value.trim() };
    if (!(await app.confirmar(`Dar baixa no bem ${b.codigo} (${b.descricao})?\nNão dá para desfazer pelo app.`, { ok: "Dar baixa", perigo: true }))) return;
    await comBotao(f.querySelector("[type=submit]"), async () => {
      const r = await app.chamar("POST", caminho, corpo);
      mostrarResultado(res, { metodo: "POST", caminho, corpo, r, titulo: `Bem ${b.codigo}`,
        sucesso: c => `<p class="mut">Valor contábil na baixa: <b>${moeda(c.valorContabil)}</b></p>` });
      if (deuCerto(r)) { app.toast(`Bem ${b.codigo} baixado`); await recarregar(); }
    });
  });
  res.scrollIntoView({ block: "nearest", behavior: "smooth" });
}

// ---------- Ordens de manutenção ----------
async function manutencao(el, app) {
  el.innerHTML = `<div class="filtros">${selecao({ id: "status", rotulo: "Ordens", valor: "aberta",
      opcoes: [["aberta", "Abertas"], ["concluida", "Concluídas"], ["todas", "Todas"]] })}
      ${app.pode(ABRE) ? `<a class="go" href="#/patrimonio/abrir">Abrir ordem</a>` : ""}</div><div id="r-man"></div><div id="r-acao"></div>`;
  const alvo = el.querySelector("#r-man"), res = el.querySelector("#r-acao"), status = el.querySelector("#status");
  const podeConcluir = app.pode(CONCLUI);
  let lista = [];

  const parado = m => m.status === "aberta"
    ? chip(`parado há ${m.diasParado} dia(s)`, m.diasParado > 7 ? "atencao" : "info")
    : `<span class="mut">${m.diasParado} dia(s) parado</span>`;
  const situacaoOrdem = m => m.status === "aberta" ? chip("aberta", "atencao")
    : chip(`concluída em ${br(m.conclusao)}`, "ok") +
      `<span class="mut">${m.custo ? moeda(m.custo) : "sem custo"} · ${m.externa ? `externa (${esc(m.nomeFornecedor || m.fornecedor)})` : "interna"}</span>` +
      (m.titulo ? `<span class="mut">título a pagar ${esc(m.titulo)}</span>` : "");

  const consultar = () => carregar(alvo, app, `/api/hm/v1/manutencoes?status=${status.value}`, d => {
    lista = d.manutencoes;
    const abertas = d.manutencoes.filter(m => m.status === "aberta");
    alvo.innerHTML = (status.value !== "concluida" ? kpis([
      { rotulo: "Ordens abertas", valor: abertas.length, tom: abertas.length ? "atencao" : "ok" },
      { rotulo: "Paradas há mais de 7 dias", valor: abertas.filter(m => m.diasParado > 7).length, tom: abertas.some(m => m.diasParado > 7) ? "atencao" : "ok" }
    ]) : "") + cartao(tabela({
      vazio: status.value === "aberta" ? "Nenhuma ordem de manutenção aberta. Todos os equipamentos estão em uso." : "Nenhuma ordem de manutenção.",
      colunas: [
        { rotulo: "Ordem", f: m => `<b>OS ${esc(m.numero)}</b><span class="mut">aberta em ${br(m.abertura)}</span>` },
        { rotulo: "Bem", f: m => `${esc(m.descricaoBem)}<span class="mut">plaqueta ${esc(m.bem)}</span>` },
        { rotulo: "Serviço", f: m => `${chip(m.tipo, m.tipo === "corretiva" ? "atencao" : "info")}<span class="mut">${esc(m.descricao)}</span>` },
        { rotulo: "Tempo", f: parado },
        { rotulo: "Situação", f: situacaoOrdem },
        ...(podeConcluir ? [{ rotulo: "Ação", f: m => m.status === "aberta"
          ? botao("Concluir", { acao: "concluir", classe: "mini", "data-numero": m.numero, "aria-label": `Concluir a ordem ${m.numero}` }) : "" }] : [])
      ],
      linhas: d.manutencoes
    }), { titulo: "Ordens de manutenção" });
  });

  alvo.addEventListener("click", e => {
    const b = e.target.closest("[data-acao=concluir]");
    if (!b) return;
    const m = lista.find(x => x.numero === b.dataset.numero);
    if (m) formularioConcluir(res, app, m, consultar);
  });
  status.addEventListener("change", () => { res.innerHTML = ""; consultar(); });
  await consultar();
}

function formularioConcluir(res, app, m, recarregar) {
  const caminho = `/api/hm/v1/manutencoes/${encodeURIComponent(m.numero)}/concluir`;
  res.innerHTML = `<form class="card" id="f-cc" novalidate>
    <h3>Concluir a OS ${esc(m.numero)}</h3>
    <p><b>${esc(m.descricaoBem)}</b> <span class="mut">(plaqueta ${esc(m.bem)}) · ${esc(m.tipo)}: ${esc(m.descricao)}</span></p>
    ${campo({ id: "custo", rotulo: "Custo do serviço (R$)", tipo: "number", valor: "0", min: "0", step: "0.01", inputmode: "decimal", ajuda: "Zero se foi coberto pela garantia ou feito pela equipe interna sem peças." })}
    <label class="check"><input type="checkbox" id="externa" name="externa"> Serviço externo (feito por fornecedor)</label>
    ${selecao({ id: "fornecedor", rotulo: "Fornecedor", opcoes: opcoesFornecedores(app.cad), vazio: "Escolha o fornecedor…", disabled: true })}
    <p class="mut">Serviço externo com custo gera um <b>título a pagar</b> para o fornecedor, no prazo de pagamento dele. O bem volta a ficar em uso.</p>
    <div class="acoes">${botao("Concluir ordem", { tipo: "submit" })}${botao("Cancelar", { acao: "cancelar", classe: "sec" })}</div></form>`;
  const f = res.querySelector("#f-cc");
  f.externa.addEventListener("change", () => { f.fornecedor.disabled = !f.externa.checked; if (f.externa.checked) f.fornecedor.focus(); });
  f.querySelector("[data-acao=cancelar]").addEventListener("click", () => { res.innerHTML = ""; });
  f.addEventListener("submit", e => {
    e.preventDefault();
    comBotao(f.querySelector("[type=submit]"), async () => {
      const v = lerFormulario(f);
      const corpo = { custo: v.custo === "" ? 0 : v.custo, externa: v.externa };
      if (v.externa) corpo.fornecedor = v.fornecedor || "";
      const r = await app.chamar("POST", caminho, corpo);
      mostrarResultado(res, { metodo: "POST", caminho, corpo, r, titulo: `OS ${m.numero}`,
        sucesso: c => `<p class="mut">Bem ${esc(c.bem)} de volta em uso.${c.proximaPreventiva ? ` Próxima preventiva: ${br(c.proximaPreventiva)}.` : ""}</p>` +
          (c.titulo ? `<p>Título a pagar <b>${esc(c.titulo.numero)}</b>: ${moeda(c.titulo.valor)}, vence em ${br(c.titulo.vencimento)}.` +
            (app.pode(FINANCEIRO) ? ` <a href="#/financeiro/pagar">Ver no financeiro</a>` : "") + `</p>` : "") });
      if (deuCerto(r)) { app.toast(`OS ${m.numero} concluída`); await recarregar(); }
    });
  });
  res.scrollIntoView({ block: "nearest", behavior: "smooth" });
}

// ---------- Abrir ordem de manutenção ----------
async function abrir(el, app, codigo) {
  el.innerHTML = `<div id="r-ab"></div>`;
  const alvo = el.querySelector("#r-ab");
  await carregar(alvo, app, "/api/hm/v1/bens?situacao=ativo", d => {
    if (!d.bens.length) { alvo.innerHTML = vazio("Nenhum bem em uso nesta unidade (os que estão em manutenção já têm ordem aberta)."); return; }
    const opcoes = d.bens.map(b => [b.codigo, `${b.codigo} · ${b.descricao}${b.preventivaVencida ? " (preventiva vencida)" : ""}`]);
    alvo.innerHTML = `<form class="card" id="f-ab" novalidate>
      <p class="mut">O equipamento fica <b>em manutenção</b> até a ordem ser concluída. Só pode haver uma ordem aberta por bem.</p>
      ${selecao({ id: "bem", rotulo: "Bem (em uso)", opcoes, valor: codigo, vazio: "Escolha o bem…" })}
      ${selecao({ id: "tipo", rotulo: "Tipo", opcoes: [["corretiva", "Corretiva (quebrou ou está com defeito)"], ["preventiva", "Preventiva (revisão programada)"]], valor: "corretiva" })}
      ${area({ id: "descricao", rotulo: "O que aconteceu / o que fazer", maxlength: "120" })}
      <div class="acoes">${botao("Abrir ordem", { tipo: "submit" })}</div></form><div id="r-ab-res"></div>`;
    const f = alvo.querySelector("#f-ab"), res = alvo.querySelector("#r-ab-res");
    f.addEventListener("submit", e => {
      e.preventDefault();
      const v = lerFormulario(f);
      if (!v.bem) { app.toast("Escolha o bem.", "atencao"); f.bem.focus(); return; }
      comBotao(f.querySelector("[type=submit]"), async () => {
        const caminho = `/api/hm/v1/bens/${encodeURIComponent(v.bem)}/manutencoes`;
        const corpo = { tipo: v.tipo, descricao: v.descricao };
        const r = await app.chamar("POST", caminho, corpo);
        mostrarResultado(res, { metodo: "POST", caminho, corpo, r, titulo: r.corpo.numero ? `OS ${r.corpo.numero}` : "Ordem",
          sucesso: c => `<p class="mut">${esc(c.manutencao.descricaoBem)} (plaqueta ${esc(c.manutencao.bem)}) agora está em manutenção.</p>` +
            `<p><a href="#/patrimonio/manutencao">Ver ordens abertas</a></p>` });
        if (deuCerto(r)) {
          app.toast(`OS ${r.corpo.numero} aberta`);
          f.querySelector(`option[value="${CSS.escape(v.bem)}"]`)?.remove(); // o bem saiu de "em uso"
          f.reset();
        }
      });
    });
  });
}

// ---------- Novo bem ----------
async function novo(el, app) {
  el.innerHTML = `<form class="card" id="f-nv" novalidate>
    <p class="mut">A plaqueta (código de 6 dígitos) é gerada pela API. O centro de custo precisa ser analítico, desta unidade e não bloqueado.</p>
    ${campo({ id: "descricao", rotulo: "Descrição", maxlength: "60", placeholder: "Ex.: Eletrocardiógrafo de 12 canais" })}
    <div class="linha">${selecao({ id: "grupo", rotulo: "Grupo", opcoes: GRUPOS.map(([g, v]) => [g, `${g} (${v / 12} anos)`]), vazio: "Escolha…" })}
    ${selecao({ id: "centroCusto", rotulo: "Centro de custo", opcoes: opcoesCC(app.cad, app.filial, { todos: true }), vazio: "Escolha…" })}</div>
    <div class="linha">${campo({ id: "aquisicao", rotulo: "Data de aquisição", tipo: "date" })}
    ${campo({ id: "valor", rotulo: "Valor de aquisição (R$)", tipo: "number", min: "0.01", step: "0.01", inputmode: "decimal" })}</div>
    <div class="linha">${campo({ id: "vidaUtilMeses", rotulo: "Vida útil (meses)", tipo: "number", min: "1", max: "600", step: "1", inputmode: "numeric", ajuda: "Vazio = padrão do grupo." })}
    ${selecao({ id: "fornecedor", rotulo: "Fornecedor (opcional)", opcoes: opcoesFornecedores(app.cad), vazio: "Nenhum" })}</div>
    ${campo({ id: "proximaPreventiva", rotulo: "Próxima preventiva (opcional)", tipo: "date" })}
    <div class="acoes">${botao("Cadastrar bem", { tipo: "submit" })}</div></form><div id="r-nv"></div>`;
  const f = el.querySelector("#f-nv"), res = el.querySelector("#r-nv");
  f.grupo.addEventListener("change", () => {
    const g = GRUPOS.find(([nome]) => nome === f.grupo.value);
    f.vidaUtilMeses.placeholder = g ? `${g[1]} (padrão do grupo)` : "";
  });
  f.addEventListener("submit", e => {
    e.preventDefault();
    comBotao(f.querySelector("[type=submit]"), async () => {
      const v = lerFormulario(f);
      const corpo = { descricao: v.descricao, grupo: v.grupo, centroCusto: v.centroCusto, aquisicao: v.aquisicao, valor: v.valor === "" ? 0 : v.valor };
      if (v.vidaUtilMeses !== "") corpo.vidaUtilMeses = v.vidaUtilMeses;
      if (v.fornecedor) corpo.fornecedor = v.fornecedor;
      if (v.proximaPreventiva) corpo.proximaPreventiva = v.proximaPreventiva;
      const r = await app.chamar("POST", "/api/hm/v1/bens", corpo);
      mostrarResultado(res, { metodo: "POST", caminho: "/api/hm/v1/bens", corpo, r, titulo: r.corpo.codigo ? `Plaqueta ${r.corpo.codigo}` : "Bem",
        sucesso: c => {
          const d = c.bem.depreciacao;
          return `<p class="mut">${esc(c.bem.descricao)} · ${esc(c.bem.descricaoCC)} · vida útil ${num(c.bem.vidaUtilMeses)} meses (${num(d.taxaAnual)}% ao ano)</p>` +
            `<p>Depreciação de <b>${moeda(d.mensal)}</b> por mês. Hoje: acumulada ${moeda(d.acumulada)} (${d.meses} mês(es)), valor contábil <b>${moeda(d.contabil)}</b>.</p>`;
        } });
      if (deuCerto(r)) { app.toast(`Bem ${r.corpo.codigo} cadastrado`); f.reset(); }
    });
  });
}
