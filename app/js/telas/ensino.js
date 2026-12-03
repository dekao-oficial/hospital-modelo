/*
 * Ensino: alunos, cursos, estágios nos hospitais do complexo e mensalidades da Faculdade (unidade 04).
 * Num hospital (01 a 03) a tela mostra primeiro os estagiários DAQUELE hospital e explica o que fica na faculdade.
 * Rotas: /cursos, /alunos, /alunos/:ra/situacao, /estagios, /estagios/:numero/avaliacao, /mensalidades (domínio acadêmico).
 */
import { esc, br, num, moeda, chip, kpis, tabela, cartao, campo, selecao, botao, lerFormulario, vazio, empilhadas } from "../ui.js";
import { montarAbas, comBotao, mostrarResultado, carregar, opcoesCC, opcoesFiliais } from "./comum.js";
import { somaDias } from "../nucleo/datas.js";

const API = "/api/hm/v1";
const ESCREVE = ["academico"];                  // matrícula, situação, estágio e nota
const GERA_MENSALIDADE = ["academico", "financeiro"];
const SITUACAO = { ativo: ["ativo", "ok"], trancado: ["trancado", "atencao"], formado: ["formado", "info"] };
const STATUS = { planejado: ["planejado", "info"], andamento: ["em andamento", "ok"], concluido: ["concluído", ""] };
const TITULO = { pago: ["pago", "ok"], parcial: ["pago em parte", "info"], vencido: ["vencido", "critico"], aberto: ["em aberto", ""] };
const nomeCurto = nome => nome.replace(/^Residência em /, "Res. ").replace(/^Especialização em /, "Esp. ");
const mesBR = comp => `${comp.slice(5, 7)}/${comp.slice(0, 4)}`;
const naFaculdade = app => app.unidade.tipo === "faculdade";

// Vai para a faculdade (unidade 04) e abre o destino: a casca troca a unidade como o seletor do alto faria
function irParaFaculdade(app, hash) {
  if (app.filial === "04") return app.navegar(hash);
  app.trocarFilial("04", hash);
}

export async function render(el, app, sub) {
  const fac = naFaculdade(app);
  const abas = fac
    ? [{ id: "alunos", rotulo: "Alunos" }, { id: "cursos", rotulo: "Cursos" }, { id: "estagios", rotulo: "Estágios" },
       { id: "mensalidades", rotulo: "Mensalidades", papeis: GERA_MENSALIDADE }]
    : [{ id: "estagios", rotulo: "Estagiários aqui" }, { id: "alunos", rotulo: "Alunos" }, { id: "cursos", rotulo: "Cursos" }];
  const lead = fac
    ? `Cursos, alunos, estágios nos três hospitais do complexo e mensalidades da <b>${esc(app.unidade.nome)}</b>.`
    : `Você está no <b>${esc(app.unidade.nome)}</b>: aqui aparecem os estagiários da faculdade que estão neste hospital, ` +
      `com o quadro de vagas de cada setor. Matrículas, situação dos alunos e mensalidades ficam na <b>Faculdade (unidade 04)</b>.`;
  const { ativa, corpo } = montarAbas(el, app, { id: "ensino", titulo: "Ensino", lead, abas, sub });
  if (!fac) {
    corpo.insertAdjacentHTML("beforebegin", `<div class="acoes" style="margin-top:8px">${botao("Ir para a faculdade (unidade 04)", { acao: "ir-fac", classe: "sec" })}</div>`);
    el.querySelector("[data-acao=ir-fac]").addEventListener("click", () => irParaFaculdade(app, "#/ensino/alunos"));
  }
  await ({ alunos, cursos, estagios, mensalidades })[ativa](corpo, app);
}

// ---------- Alunos ----------
async function alunos(el, app) {
  const fac = naFaculdade(app), escreve = fac && app.pode(ESCREVE);
  const rc = await app.chamar("GET", `${API}/cursos`);
  const lista = rc.status === 200 ? rc.corpo.cursos : [];
  const opcoesCurso = lista.map(c => [c.codigo, `${c.codigo} · ${c.nome}`]);
  const opcoesVaga = lista.map(c => [c.codigo, `${c.codigo} · ${c.nome} (${c.livres ? `${c.livres} vaga(s)` : "sem vagas"})`]);
  el.innerHTML =
    (escreve ? `<details class="card"><summary>+ Nova matrícula</summary><form id="f-mat" novalidate>
      <p class="mut">O curso precisa ter vaga: contam os alunos ativos e os trancados (quem tranca guarda a vaga). O RA é gerado pela API.</p>
      ${campo({ id: "nome", rotulo: "Nome completo", maxlength: "60", autocomplete: "off" })}
      ${selecao({ id: "curso", rotulo: "Curso", opcoes: opcoesVaga, vazio: "Escolha o curso…" })}
      <div class="linha">${campo({ id: "periodo", rotulo: "Período de entrada", tipo: "number", valor: "1", min: "1", step: "1", inputmode: "numeric" })}
      ${campo({ id: "bolsa", rotulo: "Bolsa (% de desconto)", tipo: "number", valor: "0", min: "0", max: "100", step: "1", inputmode: "numeric", ajuda: "Não se aplica a residência (residente não paga)." })}</div>
      <div class="acoes">${botao("Matricular", { tipo: "submit" })}</div></form></details>`
      : fac ? "" : cartao(`<p>ℹ Matrícula e mudança de situação são feitas na Faculdade (unidade 04). Daqui a lista é só para consulta.</p>`, { tom: "info" })) +
    `<div id="r-al"></div>
    <form class="filtros" id="f-busca" style="margin-top:14px">${selecao({ id: "fcurso", rotulo: "Curso", opcoes: opcoesCurso, vazio: "Todos" })}
      ${selecao({ id: "fsituacao", rotulo: "Situação", opcoes: [["ativo", "Ativos"], ["trancado", "Trancados"], ["formado", "Formados"]], vazio: "Todas" })}
      ${campo({ id: "fbusca", rotulo: "Nome ou RA", placeholder: "ex.: Mariana", autocomplete: "off" })}
      ${botao("Buscar", { tipo: "submit", classe: "sec" })}</form><div id="l-al"></div>`;
  const alvo = el.querySelector("#r-al"), listaEl = el.querySelector("#l-al"), filtro = el.querySelector("#f-busca");

  const consultar = () => {
    const q = new URLSearchParams();
    for (const k of ["curso", "situacao", "busca"]) if (filtro["f" + k].value.trim()) q.set(k, filtro["f" + k].value.trim());
    const qs = q.toString();
    return carregar(listaEl, app, `${API}/alunos${qs ? "?" + qs : ""}`, d => {
      listaEl.innerHTML = tabela({ legenda: `${d.total} aluno(s)`, vazio: "Nenhum aluno encontrado.", linhas: d.alunos, colunas: [
        { rotulo: "Aluno", f: a => `${esc(a.nome)}<span class="mut">RA ${esc(a.ra)} · desde ${br(a.ingresso)}</span>` },
        { rotulo: "Curso", f: a => `${esc(a.nomeCurso)}<span class="mut">${num(a.periodo)}º de ${num(a.duracaoSemestres)} períodos</span>` },
        { rotulo: "Situação", f: a => chip(...SITUACAO[a.situacao]) +
            (a.estagio ? `<span class="mut">estágio: ${esc(a.estagio.sigla)} · ${esc(a.estagio.descricaoSetor)} até ${br(a.estagio.fim)}</span>` : "") },
        { rotulo: "Mensalidade", n: true, f: a => a.tipoCurso === "residencia" ? `<span class="mut">não paga</span>`
            : `${a.situacao === "ativo" ? moeda(a.mensalidade) : "–"}${a.bolsa ? `<span class="mut">bolsa ${num(a.bolsa)}%</span>` : ""}` },
        ...(escreve ? [{ rotulo: "Ações", f: a => acoesAluno(a) }] : [])] });
    });
  };
  filtro.addEventListener("submit", e => { e.preventDefault(); consultar(); });
  filtro.fcurso.addEventListener("change", consultar);
  filtro.fsituacao.addEventListener("change", consultar);

  if (escreve) {
    const f = el.querySelector("#f-mat");
    f.addEventListener("submit", e => {
      e.preventDefault();
      comBotao(f.querySelector("[type=submit]"), async () => {
        const v = lerFormulario(f);
        const corpo = { nome: v.nome, curso: v.curso, periodo: v.periodo === "" ? 1 : v.periodo, bolsa: v.bolsa === "" ? 0 : v.bolsa };
        const r = await app.chamar("POST", `${API}/alunos`, corpo);
        mostrarResultado(alvo, { metodo: "POST", caminho: `${API}/alunos`, corpo, r, titulo: r.corpo.ra ? `Matrícula RA ${r.corpo.ra}` : "Gravado",
          sucesso: c => `<p class="mut">${esc(c.aluno.nome)} · ${esc(c.aluno.nomeCurso)}, ${num(c.aluno.periodo)}º período` +
            `${c.aluno.tipoCurso === "residencia" ? "" : ` · mensalidade ${moeda(c.aluno.mensalidade)}`}</p>` });
        if (r.status === 201) { app.toast(`Aluno matriculado: RA ${r.corpo.ra}`); f.reset(); consultar(); }
      });
    });
    listaEl.addEventListener("click", async e => {
      const b = e.target.closest("button[data-sit]");
      if (!b) return;
      const { ra, sit, nome } = b.dataset;
      const textos = { trancado: `Trancar a matrícula de ${nome} (RA ${ra})?\nA vaga continua reservada para o aluno.`,
                       ativo: `Reativar a matrícula de ${nome} (RA ${ra})?`,
                       formado: `Registrar a formatura de ${nome} (RA ${ra})?\nFormado não volta a ficar ativo e libera a vaga.` };
      if (!(await app.confirmar(textos[sit], { ok: b.textContent, perigo: sit === "formado" }))) return;
      await comBotao(b, async () => {
        const caminho = `${API}/alunos/${encodeURIComponent(ra)}/situacao`, corpo = { situacao: sit };
        const r = await app.chamar("POST", caminho, corpo);
        mostrarResultado(alvo, { metodo: "POST", caminho, corpo, r, titulo: `RA ${ra}: ${SITUACAO[sit][0]}`, tituloErro: "Não mudou" });
        if (r.status === 200) { app.toast(`RA ${ra}: ${SITUACAO[sit][0]}`); consultar(); }
      });
    });
  }
  await consultar();
}

function acoesAluno(a) {
  const b = (sit, texto) => `<button type="button" class="mini" data-ra="${esc(a.ra)}" data-nome="${esc(a.nome)}" data-sit="${sit}">${esc(texto)}</button>`;
  if (a.situacao === "ativo") return b("trancado", "Trancar") + (a.periodo >= a.duracaoSemestres ? " " + b("formado", "Formar") : "");
  if (a.situacao === "trancado") return b("ativo", "Reativar");
  return `<span class="mut">–</span>`;
}

// ---------- Cursos ----------
async function cursos(el, app) {
  await carregar(el, app, `${API}/cursos`, d => {
    const cs = d.cursos;
    const soma = k => cs.reduce((s, c) => s + c[k], 0);
    const lotados = cs.filter(c => c.livres === 0).length;
    el.innerHTML = kpis([
      { rotulo: "Cursos", valor: cs.length },
      { rotulo: "Alunos ativos", valor: soma("ativos") },
      { rotulo: "Vagas livres", valor: soma("livres"), detalhe: `de ${num(soma("vagas"))} no total` },
      { rotulo: "Cursos lotados", valor: lotados, tom: lotados ? "atencao" : "ok" }
    ]) + `<div class="grade" style="margin-top:14px">` +
      cartao(empilhadas({ titulo: "Ocupação das vagas por curso", categorias: cs.map(c => ({ rotulo: nomeCurto(c.nome), valores: c })),
        series: [{ id: "ativos", rotulo: "Ativos" }, { id: "trancados", rotulo: "Trancados (guardam a vaga)" }, { id: "livres", rotulo: "Vagas livres" }] })) +
      cartao(tabela({ linhas: cs, colunas: [
        { rotulo: "Curso", f: c => `${esc(c.nome)}<span class="mut">${esc(c.codigo)} · ${esc(c.nomeTipo)} · ${num(c.duracaoSemestres)} semestres</span>` },
        { rotulo: "Mensalidade", n: true, f: c => c.tipo === "residencia" ? `<span class="mut">não paga</span>` : moeda(c.mensalidade) },
        { rotulo: "Vagas", n: true, f: c => `${num(c.ocupadas)} de ${num(c.vagas)}<br>${c.livres ? chip(`${c.livres} livre(s)`, "ok") : chip("lotado", "atencao")}` }] })) + `</div>` +
      `<p class="mut" style="margin-top:10px">Vaga ocupada = aluno ativo ou trancado. Formado libera a vaga. Residente não paga mensalidade (recebe bolsa do programa).</p>`;
  });
}

// ---------- Estágios: quadro de rodízio, lista, novo estágio e nota ----------
async function estagios(el, app) {
  const fac = naFaculdade(app), escreve = app.pode(ESCREVE);
  const hosp = opcoesFiliais(app.cad).filter(([c]) => app.cad.filiais[c].tipo === "hospital");
  let opcoesAluno = [];
  if (escreve) {
    const r = await app.chamar("GET", `${API}/alunos?situacao=ativo`);
    if (r.status === 200) opcoesAluno = r.corpo.alunos.map(a => [a.ra, `${a.nome} · ${a.curso} ${a.periodo}º (RA ${a.ra})`]);
  }
  const filialPadrao = fac ? "01" : app.filial;
  el.innerHTML =
    (escreve ? `<details class="card"><summary>+ Agendar estágio</summary><form id="f-est" novalidate>
      <p class="mut">Limite por setor: até 3 estagiários ao mesmo tempo em UTI e neonatal, 4 nos demais. O mesmo aluno não pode ter dois estágios no mesmo período. O setor é um centro de custo do hospital escolhido.</p>
      ${selecao({ id: "ra", rotulo: "Aluno (ativo)", opcoes: opcoesAluno, vazio: "Escolha o aluno…" })}
      <div class="linha">${selecao({ id: "filial", rotulo: "Hospital", opcoes: hosp, valor: filialPadrao })}
      ${selecao({ id: "setor", rotulo: "Setor", opcoes: opcoesCC(app.cad, filialPadrao, { todos: true }), vazio: "Escolha o setor…" })}</div>
      ${campo({ id: "preceptor", rotulo: "Preceptor (quem supervisiona)", maxlength: "60", placeholder: "Dra. Nome Sobrenome", autocomplete: "off" })}
      <div class="linha">${campo({ id: "inicio", rotulo: "Início", tipo: "date", valor: app.hoje })}
      ${campo({ id: "fim", rotulo: "Fim", tipo: "date", valor: somaDias(app.hoje, 60) })}</div>
      <div class="acoes">${botao("Agendar estágio", { tipo: "submit" })}</div></form></details>` : "") +
    `<div id="r-est"></div><div id="q-est"></div>
    <div class="filtros" style="margin-top:14px">${selecao({ id: "status", rotulo: "Situação", opcoes: [["andamento", "Em andamento"], ["planejado", "Planejados"], ["concluido", "Concluídos"]], vazio: "Todos" })}</div>
    <div id="l-est"></div>`;
  const alvo = el.querySelector("#r-est"), quadroEl = el.querySelector("#q-est"), listaEl = el.querySelector("#l-est"), status = el.querySelector("#status");

  const consultar = () => carregar(listaEl, app, `${API}/estagios${status.value ? "?status=" + status.value : ""}`, d => {
    quadroEl.innerHTML = quadro(d, app, fac);
    listaEl.innerHTML = tabela({ legenda: `${d.estagios.length} estágio(s)${fac ? " nos três hospitais" : ` no ${app.unidade.sigla}`}`,
      vazio: "Nenhum estágio com este filtro.", linhas: d.estagios, colunas: [
        { rotulo: "Aluno", f: e => `${esc(e.nomeAluno)}<span class="mut">${esc(e.nomeCurso)} · ${num(e.periodo)}º · RA ${esc(e.ra)}</span>` },
        { rotulo: "Local", f: e => `${esc(e.sigla)} · ${esc(e.descricaoSetor)}<span class="mut">CC ${esc(e.setor)} · ${esc(e.preceptor)}</span>` },
        { rotulo: "Período", f: e => `${br(e.inicio)} a ${br(e.fim)}<span class="mut">${prazo(e)}</span>` },
        { rotulo: "Situação", f: e => chip(...STATUS[e.status]) + (e.aguardandoNota ? " " + chip("aguardando nota", "atencao") : "") },
        { rotulo: "Nota", n: true, f: e => e.nota !== null ? `<b>${num(e.nota, 1)}</b>`
            : e.avaliavel && escreve ? `<button type="button" class="mini" data-avaliar="${esc(e.numero)}" data-nome="${esc(e.nomeAluno)}">Avaliar</button>`
            : `<span class="mut">–</span>` }] });
  });
  status.addEventListener("change", consultar);

  // Nota: abre um formulário pequeno no lugar do resultado
  listaEl.addEventListener("click", e => {
    const b = e.target.closest("[data-avaliar]");
    if (!b) return;
    const numero = b.dataset.avaliar;
    alvo.innerHTML = cartao(`<form id="f-nota" novalidate><p class="mut">A nota (0 a 10) pode ser lançada a partir de 7 dias antes do fim do estágio. Depois de lançada, não muda.</p>
      ${campo({ id: "nota", rotulo: "Nota", tipo: "number", min: "0", max: "10", step: "0.1", inputmode: "decimal" })}
      <div class="acoes">${botao("Gravar nota", { tipo: "submit" })}${botao("Cancelar", { acao: "cancelar", classe: "sec" })}</div></form>`,
      { titulo: `Avaliar estágio ${numero} · ${b.dataset.nome}` });
    const f = alvo.querySelector("#f-nota");
    f.nota.focus();
    f.querySelector("[data-acao=cancelar]").addEventListener("click", () => { alvo.innerHTML = ""; });
    f.addEventListener("submit", ev => {
      ev.preventDefault();
      comBotao(f.querySelector("[type=submit]"), async () => {
        const v = lerFormulario(f);
        const caminho = `${API}/estagios/${encodeURIComponent(numero)}/avaliacao`, corpo = { nota: v.nota === "" ? null : v.nota };
        const r = await app.chamar("POST", caminho, corpo);
        mostrarResultado(alvo, { metodo: "POST", caminho, corpo, r, titulo: `Estágio ${numero}`, tituloErro: "Nota não gravada" });
        if (r.status === 200) { app.toast(`Nota do estágio ${numero} gravada`); consultar(); }
      });
    });
  });

  if (escreve) {
    const f = el.querySelector("#f-est");
    f.filial.addEventListener("change", () => {
      f.setor.innerHTML = `<option value="">Escolha o setor…</option>` +
        opcoesCC(app.cad, f.filial.value, { todos: true }).map(([v, t]) => `<option value="${esc(v)}">${esc(t)}</option>`).join("");
    });
    f.addEventListener("submit", e => {
      e.preventDefault();
      comBotao(f.querySelector("[type=submit]"), async () => {
        const corpo = lerFormulario(f);
        const r = await app.chamar("POST", `${API}/estagios`, corpo);
        mostrarResultado(alvo, { metodo: "POST", caminho: `${API}/estagios`, corpo, r, titulo: r.corpo.numero ? `Estágio ${r.corpo.numero}` : "Gravado",
          sucesso: c => `<p class="mut">${esc(c.estagio.nomeAluno)} · ${esc(c.estagio.sigla)} ${esc(c.estagio.descricaoSetor)} · ${br(c.estagio.inicio)} a ${br(c.estagio.fim)} · ${esc(STATUS[c.estagio.status][0])}</p>` });
        if (r.status === 201) { app.toast(`Estágio ${r.corpo.numero} agendado`); consultar(); }
      });
    });
  }
  await consultar();
}

const prazo = e => e.nota !== null ? `avaliado em ${br(e.avaliadoEm)}`
  : e.status === "planejado" ? `começa em ${br(e.inicio)}`
  : e.diasParaFim > 0 ? `termina em ${e.diasParaFim} dia(s)` : e.diasParaFim === 0 ? "termina hoje" : `terminou há ${-e.diasParaFim} dia(s)`;

// Quadro de rodízio: um bloco por setor, com quantos estagiários estão lá HOJE e o limite (texto, não só cor)
function quadro(d, app, fac) {
  const hoje = d.estagios.filter(e => e.emCampo);
  const porFilial = new Map();
  for (const o of d.ocupacao) {
    if (!porFilial.has(o.filial)) porFilial.set(o.filial, []);
    porFilial.get(o.filial).push(o);
  }
  const total = d.ocupacao.reduce((s, o) => s + o.emCampo, 0);
  const lotados = d.ocupacao.filter(o => o.emCampo >= o.limite).length;
  return kpis([
    { rotulo: fac ? "Estagiários em campo hoje" : "Estagiários aqui hoje", valor: total },
    { rotulo: "Setores lotados", valor: lotados, tom: lotados ? "atencao" : "ok", detalhe: "UTI e neonatal: 3; demais: 4" }
  ]) + `<div class="grade" style="margin-top:14px">` + [...porFilial].map(([filial, setores]) => {
    const f = app.cad.filiais[filial];
    const tiles = setores.map(o => {
      const nomes = hoje.filter(e => e.filial === filial && e.setor === o.setor).map(e => e.nomeAluno);
      const cheio = o.emCampo >= o.limite;
      const classe = cheio ? "bloqueado" : o.emCampo ? "ocupado" : "livre";
      const situacao = cheio ? "lotado" : `${o.limite - o.emCampo} vaga(s)`;
      const dica = `${o.descricao}: ${o.emCampo} de ${o.limite}${nomes.length ? " · " + nomes.join(", ") : ""}`;
      return `<div class="q ${classe}" tabindex="0" data-dica="${esc(dica)}"><b>${num(o.emCampo)}/${num(o.limite)}</b>${esc(o.descricao)}<br><small>${cheio ? "⛔ " : ""}${esc(situacao)}</small></div>`;
    }).join("");
    return cartao(`<div class="quadro">${tiles}</div>`, { titulo: `${f.sigla} · ${f.nome}` });
  }).join("") + `</div>`;
}

// ---------- Mensalidades (só na faculdade) ----------
async function mensalidades(el, app) {
  if (!naFaculdade(app)) { el.innerHTML = vazio("Mensalidades são da Faculdade (unidade 04)."); return; }
  const gera = app.pode(GERA_MENSALIDADE);
  el.innerHTML = `<form class="filtros" id="f-men" novalidate>${campo({ id: "competencia", rotulo: "Competência (mês)", tipo: "month", valor: app.hoje.slice(0, 7) })}
    ${gera ? botao("Gerar mensalidades", { tipo: "submit" }) : ""}</form>
    <p class="mut">Para cada aluno ativo de graduação ou pós: mensalidade do curso menos a bolsa. Cada uma vira um título a receber (SE1) da unidade 04, com vencimento no dia 10. Residente não paga; bolsa integral não gera título.</p>
    <div id="r-men"></div><div id="l-men"></div>`;
  const f = el.querySelector("#f-men"), alvo = el.querySelector("#r-men"), listaEl = el.querySelector("#l-men");
  let atual = null;

  const consultar = () => carregar(listaEl, app, `${API}/mensalidades?competencia=${encodeURIComponent(f.competencia.value)}`, d => {
    atual = d;
    listaEl.innerHTML = kpis([
      { rotulo: "Títulos", valor: d.titulos.length },
      { rotulo: "Total", valor: d.total, formato: "moeda" },
      { rotulo: "Recebido", valor: d.recebido, formato: "moeda" },
      { rotulo: "Em aberto", valor: d.emAberto, formato: "moeda", tom: d.titulos.some(t => t.situacao === "vencido") ? "atencao" : "" }
    ]) +
      (d.gerada ? "" : cartao(`<p>ℹ A competência ${esc(mesBR(d.competencia))} ainda não foi gerada.</p>` +
        `<p class="mut">Prévia: ${num(d.previa.quantidade)} título(s), total ${moeda(d.previa.total)}${d.previa.isentos ? ` · ${num(d.previa.isentos)} aluno(s) com bolsa integral não geram título` : ""}.</p>`, { tom: "info" })) +
      `<div class="grade" style="margin-top:14px">` +
      (d.gerada ? cartao(tabela({ legenda: `Mensalidades de ${mesBR(d.competencia)}`, linhas: d.titulos, colunas: [
        { rotulo: "Título", f: t => `${esc(t.numero)}<span class="mut">venc. ${br(t.vencimento)}</span>` },
        { rotulo: "Aluno", f: t => `${esc(t.cliente)}<span class="mut">RA ${esc(t.ra)}</span>` },
        { rotulo: "Valor", n: true, f: t => moeda(t.valor) + (t.saldo !== t.valor ? `<span class="mut">saldo ${moeda(t.saldo)}</span>` : "") },
        { rotulo: "Situação", f: t => chip(...TITULO[t.situacao]) }] })) : "") +
      cartao(tabela({ vazio: "Nenhuma competência gerada ainda.", linhas: d.competencias, colunas: [
        { rotulo: "Competência", f: c => esc(mesBR(c.competencia)) },
        { rotulo: "Títulos", n: true, f: c => num(c.quantidade) },
        { rotulo: "Total", n: true, f: c => moeda(c.total) },
        { rotulo: "Em aberto", n: true, f: c => moeda(c.emAberto) }] }), { titulo: "Competências já geradas" }) + `</div>`;
  });
  f.competencia.addEventListener("change", consultar);

  if (gera) f.addEventListener("submit", async e => {
    e.preventDefault();
    const competencia = f.competencia.value;
    const previa = atual && atual.competencia === competencia && atual.previa;
    const msg = `Gerar as mensalidades de ${competencia ? mesBR(competencia) : "?"}?` +
      (previa ? `\n${previa.quantidade} título(s) a receber, total ${moeda(previa.total)}, vencimento dia 10.` : "");
    if (!(await app.confirmar(msg, { ok: "Gerar" }))) return;
    comBotao(f.querySelector("[type=submit]"), async () => {
      const corpo = { competencia };
      const r = await app.chamar("POST", `${API}/mensalidades/gerar`, corpo);
      mostrarResultado(alvo, { metodo: "POST", caminho: `${API}/mensalidades/gerar`, corpo, r, titulo: `Mensalidades ${competencia ? mesBR(competencia) : ""}`,
        tituloErro: "Não gerou",
        sucesso: c => `<p class="mut">${num(c.quantidade)} título(s) a receber, total ${moeda(c.total)}, vencimento ${br(c.vencimento)}` +
          `${c.isentos.length ? ` · ${num(c.isentos.length)} com bolsa integral (sem título)` : ""}. Os títulos aparecem no Financeiro da unidade 04.</p>` });
      if (r.status === 201) { app.toast(`${r.corpo.quantidade} mensalidade(s) gerada(s)`); consultar(); }
    });
  });
  await consultar();
}
