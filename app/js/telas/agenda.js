/*
 * Ambulatório: agenda do dia (horários de cada médico; chegada, atendimento, falta e cancelamento),
 * marcação de consulta e indicadores (faltas, ocupação da agenda, cobrança por convênio).
 * As regras ficam na API (dominios/agenda.js): os botões de cada consulta saem de consulta.acoes, calculado
 * pela MESMA função que a rota usa para aceitar ou recusar. A tela não decide regra nenhuma.
 * Rotas da tela: #/agenda/dia/<data>/<médico>  ·  #/agenda/marcar/<data>/<médico>/<hora>  ·  #/agenda/indicadores
 */
import { esc, br, num, moeda, chip, kpis, tabela, cartao, cabecalho, campo, selecao, area, botao, lerFormulario, vazio, barras, empilhadas } from "../ui.js";
import { montarAbas, carregar, mostrarResultado, comBotao, deuCerto, podeAbrir } from "./comum.js";
import { somaDias, diaSemana } from "../nucleo/datas.js";

const API = "/api/hm/v1/consultas";
const ESCREVE = ["assistencial"];
const ABAS = [
  { id: "dia", rotulo: "Agenda do dia" },
  { id: "marcar", rotulo: "Marcar consulta", papeis: ESCREVE },
  { id: "indicadores", rotulo: "Indicadores" }
];
// Situação da consulta: texto, tom do chip e classe do quadro de horários (.quadro .q, a mesma do mapa de leitos)
const STATUS = {
  agendada: { rotulo: "Agendada", tom: "info", classe: "ocupado", icone: "●" },
  confirmada: { rotulo: "Confirmada", tom: "info", classe: "ocupado", icone: "☎" },
  chegou: { rotulo: "Na recepção", tom: "atencao", classe: "higienizacao", icone: "⏱" },
  atendida: { rotulo: "Atendida", tom: "ok", classe: "", icone: "✓" },
  faltou: { rotulo: "Faltou", tom: "critico", classe: "bloqueado", icone: "✕" },
  cancelada: { rotulo: "Cancelada", tom: "", classe: "", icone: "–" }
};
const AUSENCIA = { ferias: "férias", afastado: "afastamento", desligado: "desligado(a)", "antes da admissao": "antes da admissão",
                   "inapto no ASO": "inapto no ASO", "nao encontrado": "não encontrado" };
const DIAS = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
const COMO_COBRA = { particular: "título a receber (SE1) para o paciente", convenio: "faturamento do convênio (guia TISS, lote mensal)",
                     sus: "produção SUS (BPA), sem cobrança do paciente" };

const ehData = s => /^\d{4}-\d{2}-\d{2}$/.test(s || "");
const decodificar = s => { try { return decodeURIComponent(s); } catch { return s; } };
const util = d => { const s = diaSemana(d); return s >= 1 && s <= 5; };
const proximoUtil = (d, passo = 1) => { let x = somaDias(d, passo); while (!util(x)) x = somaDias(x, passo); return x; };
const diaMes = d => d.slice(8, 10) + "/" + d.slice(5, 7);
const ausente = m => AUSENCIA[m] || m;
// Rola até o elemento deixando espaço para o cabeçalho fixo do app
const levarAte = el => window.scrollTo({ top: Math.max(0, el.getBoundingClientRect().top + window.scrollY - 76), behavior: "smooth" });
const cobranca = c => c.retornoGratuito ? "retorno sem cobrança"
  : c.cobranca === "sus" ? "SUS · sem cobrança do paciente"
  : `${c.convenio} · ${moeda(c.valor)}${c.cobranca === "particular" ? " (título a receber no atendimento)" : " (faturamento do convênio)"}`;

export async function render(el, app, sub) {
  if (app.unidade.tipo !== "hospital") {
    el.innerHTML = cabecalho("Ambulatório") + cartao(
      `<p><b>${esc(app.unidade.nome)}</b> é a faculdade do complexo: não tem ambulatório nem médicos na agenda (os professores são da função docente).</p>` +
      `<p class="mut">Troque a unidade no alto da tela (HGM, HMI ou HEM) para ver a agenda, marcar e atender consultas.</p>`,
      { titulo: "Sem ambulatório nesta unidade" });
    return;
  }
  const { ativa, corpo } = montarAbas(el, app, {
    id: "agenda", titulo: "Ambulatório", sub, abas: ABAS,
    lead: `Consultas de <b>${esc(app.unidade.nome)}</b>, de segunda a sexta. Médico de férias ou afastado no RH não tem horário no dia.`
  });
  const resto = (sub || "").split("/").slice(1).map(decodificar);
  await ({ dia, marcar, indicadores })[ativa](corpo, app, resto);
}

// ---------- Agenda do dia ----------
function quadroHorario(m, h, escreve) {
  const hora = `<b>${esc(h.hora)}</b>`;
  if (h.situacao === "livre") {
    const corpo = `${hora}✓ Livre`;
    return escreve
      ? `<button type="button" class="q livre" data-livre="${esc(h.hora)}" data-medico="${esc(m.matricula)}" aria-label="${esc(`${h.hora}: livre. Marcar consulta com ${m.nome}`)}">${corpo}</button>`
      : `<div class="q livre" role="img" aria-label="${esc(`${h.hora}: livre`)}">${corpo}</div>`;
  }
  if (h.situacao === "encerrado")
    // apagado pela borda tracejada, não por opacidade (opacity .6 deixava o texto com contraste 2,9:1)
    return `<div class="q encerrado" role="img" aria-label="${esc(`${h.hora}: horário já passou, sem consulta`)}">${hora}<span class="mut">já passou</span></div>`;
  const c = h.consulta, s = STATUS[c.status];
  const remarcar = h.foraDaGrade || c.ausenciaMedico;
  return `<button type="button" class="q ${s.classe}" data-numero="${esc(c.numero)}" aria-label="${esc(`${h.hora}: ${s.rotulo}, ${c.nomePaciente}${remarcar ? ", remarcar" : ""}. Abrir a consulta`)}">` +
    `${hora}${s.icone} ${esc(s.rotulo)}<br>${esc(c.nomePaciente)}<br><small>${c.tipo === "retorno" ? "retorno" : "1ª consulta"} · ${esc(c.convenio)}</small>` +
    `${remarcar ? "<br><small>⚠ remarcar</small>" : ""}</button>`;
}

function cartaoMedico(m, escreve, comLivres) {
  const periodos = m.periodos.map(p => `${p.rotulo} ${p.inicio}–${p.fim}`).join(" e ");
  let h = `<p class="mut">${esc(m.especialidade || "Médico(a)")} · ${esc(periodos)} · ${num(m.ocupados)} consulta(s) · ${num(m.livres)} livre(s)</p>`;
  if (m.ausencia) h += `<p>${chip(`ausente: ${ausente(m.ausencia)}`, "critico")} <span class="mut">sem horários neste dia${m.ocupados ? ". Remarque as consultas abaixo com os pacientes." : "."}</span></p>`;
  const hs = m.horarios.filter(x => comLivres || x.situacao === "ocupado");
  h += hs.length ? `<div class="quadro">${hs.map(x => quadroHorario(m, x, escreve)).join("")}</div>`
    : m.ausencia ? "" : vazio(comLivres ? "Sem horários neste dia." : "Nenhuma consulta neste dia.");
  return cartao(h, { titulo: m.nome, tom: m.ausencia && m.ocupados ? "critico" : "" });
}

async function dia(el, app, [dataPedida, medicoPedido]) {
  const escreve = app.pode(ESCREVE);
  const o = await carregar(el, app, `${API}/opcoes`, () => {});
  if (!o) return;
  if (!o.medicos.length) { el.innerHTML = vazio("Nenhum médico nesta unidade: cadastre no RH (função médico) para abrir a agenda."); return; }
  const medicoOk = o.medicos.some(m => m.matricula === medicoPedido) ? medicoPedido : "";
  el.innerHTML = `<form class="filtros" id="f-dia">
      ${campo({ id: "data", rotulo: "Dia", tipo: "date", valor: ehData(dataPedida) ? dataPedida : app.hoje })}
      ${selecao({ id: "medico", rotulo: "Médico", vazio: "Todos os médicos", valor: medicoOk,
        opcoes: o.medicos.map(m => [m.matricula, `${m.nome} · ${m.especialidade || "médico"}`]) })}
      ${botao("◀ Anterior", { acao: "ant", classe: "sec", "aria-label": "Dia útil anterior" })}${botao("Hoje", { acao: "hoje", classe: "sec" })}${botao("Próximo ▶", { acao: "prox", classe: "sec", "aria-label": "Próximo dia útil" })}
    </form>
    <label class="check"><input type="checkbox" id="livres" checked> Mostrar horários livres</label>
    <div id="r-acao"><div id="r-res"></div><div id="r-painel"></div></div><div id="r-dia"></div>`;
  const f = el.querySelector("#f-dia"), livres = el.querySelector("#livres"), alvo = el.querySelector("#r-dia");
  const res = el.querySelector("#r-res"), painelEl = el.querySelector("#r-painel");
  let atual = null;

  const desenhar = () => {
    const d = atual, r = d.resumo;
    const titulo = `${DIAS[diaSemana(d.data)]}, ${br(d.data)}${d.data === app.hoje ? " (hoje)" : ""}`;
    const canceladas = d.canceladas.length ? cartao(tabela({ colunas: [
      { rotulo: "Hora", f: c => `<b>${esc(c.hora)}</b>` },
      { rotulo: "Paciente", f: c => `${esc(c.nomePaciente)}<span class="mut">pront. ${esc(c.prontuario)} · ${esc(c.nomeMedico)}</span>` },
      { rotulo: "Motivo", f: c => `${esc(c.motivoCancelamento)}<span class="mut">cancelada em ${br(c.canceladaEm)}</span>` }
    ], linhas: d.canceladas }), { titulo: "Canceladas neste dia (o horário ficou livre)" }) : "";
    if (!d.diaUtil) {
      alvo.innerHTML = cartao(`<p>O ambulatório atende de segunda a sexta.</p><div class="acoes">${botao("Ir para o próximo dia útil", { acao: "util" })}</div>`,
        { titulo: `${titulo[0].toUpperCase()}${titulo.slice(1)}: sem ambulatório` }) + canceladas;
      return;
    }
    const passou = d.data < app.hoje;
    alvo.innerHTML = `<h3 style="margin-top:14px">${esc(titulo[0].toUpperCase() + titulo.slice(1))}</h3>` + kpis([
      { rotulo: "Consultas", valor: r.consultas, detalhe: `${r.confirmadas} confirmada(s) · ${r.agendadas} só agendada(s)` },
      { rotulo: "Na recepção", valor: r.recepcao, tom: r.recepcao ? "atencao" : "", detalhe: "chegaram e aguardam o médico" },
      { rotulo: "Atendidas", valor: r.atendidas, tom: r.atendidas ? "ok" : "" },
      { rotulo: "Faltas", valor: r.faltas, tom: r.faltas ? "atencao" : "" },
      { rotulo: "Horários livres", valor: r.livres, detalhe: `de ${r.vagas} na grade` }
    ]) +
      (passou && r.agendadas + r.confirmadas + r.recepcao ? `<p>${chip("dia que já passou", "atencao")} Consultas sem desfecho: registre o atendimento ou a falta.</p>` : "") +
      (d.medicos.length ? d.medicos.map(m => cartaoMedico(m, escreve, livres.checked)).join("") : vazio("Nenhum médico com agenda neste dia.")) + canceladas;
  };

  const listar = () => {
    const q = new URLSearchParams({ data: f.data.value || app.hoje });
    if (f.medico.value) q.set("medico", f.medico.value);
    return carregar(alvo, app, `${API}/agenda?${q}`, d => { atual = d; desenhar(); });
  };

  // Painel da consulta escolhida: detalhes e as ações que a API deixa fazer agora
  function abrirPainel(c) {
    const s = STATUS[c.status];
    const botoes = escreve ? [
      c.acoes.chegada && botao("Registrar chegada", { acao: "chegada" }),
      c.acoes.atender && botao("Registrar atendimento", { acao: "atender" }),
      c.acoes.confirmar && botao("Confirmar presença", { acao: "confirmar", classe: "sec" }),
      c.acoes.falta && botao("Registrar falta", { acao: "falta", classe: "sec" }),
      c.acoes.cancelar && botao("Cancelar consulta", { acao: "cancelar", classe: "sec" })
    ].filter(Boolean) : [];
    const porque = botoes.length || !escreve ? "" : `<p class="mut">${
      c.status === "atendida" ? "Consulta encerrada: atendimento registrado."
      : c.status === "faltou" ? "Consulta encerrada: falta registrada."
      : c.status === "cancelada" ? "Consulta cancelada."
      : c.data > app.hoje ? "A chegada só pode ser registrada no dia da consulta."
      : "Nada a registrar agora."}</p>`;
    painelEl.innerHTML = cartao(
      `<p><b>${esc(c.nomePaciente)}</b> <span class="mut">pront. ${esc(c.prontuario)}${c.idade !== null ? ` · ${num(c.idade)} anos` : ""}</span></p>` +
      `<p>${chip(s.rotulo, s.tom)} ${c.tipo === "retorno" ? chip(c.retornoGratuito ? "retorno sem cobrança" : "retorno cobrado", "info") : chip("1ª consulta")}</p>` +
      `<p class="mut">${br(c.data)} às ${esc(c.hora)} · ${esc(c.nomeMedico)} (${esc(c.especialidade || "médico")})</p>` +
      `<p class="mut">Cobrança: ${esc(cobranca(c))}${c.titulo ? ` · título a receber ${esc(c.titulo)}` : ""}${c.chegada ? ` · chegou às ${esc(c.chegada)}` : ""}</p>` +
      (c.motivoCancelamento ? `<p class="mut">Cancelada em ${br(c.canceladaEm)}: ${esc(c.motivoCancelamento)}</p>` : "") +
      (c.ausenciaMedico ? `<p>${chip(`médico ausente no dia: ${ausente(c.ausenciaMedico)}`, "critico")} <span class="mut">Cancele (motivo: médico ausente) e marque em outro dia ou com outro médico.</span></p>` : "") +
      porque + `<div class="acoes" data-consulta="${esc(c.numero)}">${botoes.join("")}${botao("Fechar", { acao: "fechar", classe: "sec" })}</div><div id="r-cancelar"></div>`,
      { titulo: `Consulta ${c.numero}`, tom: c.ausenciaMedico ? "critico" : "" });
    painelEl.querySelector("[data-consulta]").addEventListener("click", e => {
      const b = e.target.closest("[data-acao]");
      if (!b) return;
      if (b.dataset.acao === "fechar") {
        painelEl.innerHTML = ""; res.innerHTML = "";
        // volta o foco ao horário da consulta no quadro (senão o foco some com o painel)
        const volta = alvo.querySelector(`[data-numero="${CSS.escape(c.numero)}"]`);
        if (volta) volta.focus();
        return;
      }
      if (b.dataset.acao === "cancelar") return pedirMotivo(c);
      executar(c, b.dataset.acao, b);
    });
    // O painel abre acima do quadro: o foco vai para o título dele (teclado e leitor de tela chegam às ações)
    const titulo = painelEl.querySelector("h3");
    if (titulo) { titulo.tabIndex = -1; titulo.focus({ preventScroll: true }); }
    levarAte(el.querySelector("#r-acao"));
  }

  const AVISO = { confirmar: "Presença confirmada", chegada: "Chegada registrada", atender: "Atendimento registrado", falta: "Falta registrada", cancelar: "Consulta cancelada" };

  async function executar(c, acao, b, corpo) {
    if (acao === "falta" && !(await app.confirmar(`Registrar a FALTA de ${c.nomePaciente} na consulta das ${c.hora} (${br(c.data)})?\nNão dá para desfazer pelo app.`,
      { ok: "Registrar falta", perigo: true }))) return;
    if (acao === "atender" && c.cobranca === "particular" && c.valor > 0 &&
        !(await app.confirmar(`Registrar o atendimento de ${c.nomePaciente}?\n\nConsulta particular: gera um título a receber de ${moeda(c.valor)} para o paciente.`,
          { ok: "Atender e gerar título" }))) return;
    const caminho = `${API}/${encodeURIComponent(c.numero)}/${acao}`;
    await comBotao(b, async () => {
      const r = await app.chamar("POST", caminho, corpo);
      mostrarResultado(res, { metodo: "POST", caminho, corpo, r, titulo: `Consulta ${c.numero}`, tituloErro: "Não gravou",
        sucesso: x => x.titulo ? `<p>Título a receber <b>${esc(x.titulo.numero)}</b>: ${moeda(x.titulo.valor)} para ${esc(x.titulo.cliente)}, vence em ${br(x.titulo.vencimento)}.` +
          (podeAbrir(app, "#/financeiro") ? ` <a href="#/financeiro/receber">Ver no financeiro</a>` : "") + `</p>` : "" });
      if (deuCerto(r)) {
        app.toast(`${AVISO[acao]} (consulta ${c.numero})`, acao === "falta" || acao === "cancelar" ? "info" : "ok");
        painelEl.innerHTML = "";
        await listar();
        if (r.corpo.consulta) abrirPainel(r.corpo.consulta);
      }
    });
  }

  function pedirMotivo(c) {
    const alvoMotivo = painelEl.querySelector("#r-cancelar");
    alvoMotivo.innerHTML = `<form id="f-cn" novalidate>
      ${area({ id: "motivo", rotulo: "Motivo do cancelamento", maxlength: "120", placeholder: c.ausenciaMedico ? "Ex.: médico ausente (férias); remarcar" : "Ex.: paciente pediu para remarcar" })}
      <div class="acoes">${botao("Cancelar a consulta", { tipo: "submit", classe: "go perigo" })}${botao("Voltar", { acao: "voltar", classe: "sec" })}</div></form>`;
    const fc = alvoMotivo.querySelector("#f-cn");
    fc.motivo.focus();
    fc.querySelector("[data-acao=voltar]").addEventListener("click", () => { alvoMotivo.innerHTML = ""; });
    fc.addEventListener("submit", async e => {
      e.preventDefault();
      if (!(await app.confirmar(`Cancelar a consulta ${c.numero} (${c.hora}, ${c.nomePaciente})?\nO horário fica livre. Para atender depois, marque de novo.`,
        { ok: "Cancelar a consulta", cancelar: "Voltar", perigo: true }))) return;
      await executar(c, "cancelar", fc.querySelector("[type=submit]"), { motivo: fc.motivo.value.trim() });
    });
  }

  const acharConsulta = numero => {
    for (const m of (atual ? atual.medicos : [])) for (const h of m.horarios) if (h.consulta && h.consulta.numero === numero) return h.consulta;
    return null;
  };
  alvo.addEventListener("click", e => {
    const b = e.target.closest("[data-livre],[data-numero],[data-acao=util]");
    if (!b) return;
    if (b.dataset.acao === "util") { f.data.value = proximoUtil(f.data.value || app.hoje); res.innerHTML = painelEl.innerHTML = ""; listar(); return; }
    if (b.dataset.livre) { app.navegar(`#/agenda/marcar/${f.data.value || app.hoje}/${b.dataset.medico}/${b.dataset.livre}`); return; }
    const c = acharConsulta(b.dataset.numero);
    if (c) { res.innerHTML = ""; abrirPainel(c); }
  });
  f.addEventListener("submit", e => e.preventDefault());
  f.addEventListener("change", () => { res.innerHTML = painelEl.innerHTML = ""; listar(); });
  f.addEventListener("click", e => {
    const b = e.target.closest("[data-acao]");
    if (!b) return;
    const base = f.data.value || app.hoje;
    f.data.value = b.dataset.acao === "hoje" ? app.hoje : proximoUtil(base, b.dataset.acao === "ant" ? -1 : 1);
    res.innerHTML = painelEl.innerHTML = "";
    listar();
  });
  livres.addEventListener("change", () => { if (atual) desenhar(); });
  await listar();
}

// ---------- Marcar consulta ----------
async function marcar(el, app, [dataPre, medicoPre, horaPre]) {
  const o = await carregar(el, app, `${API}/opcoes`, () => {});
  if (!o) return;
  if (!o.medicos.length) { el.innerHTML = vazio("Nenhum médico nesta unidade: cadastre no RH (função médico) para abrir a agenda."); return; }
  const par = o.parametros;
  const max = somaDias(app.hoje, par.janelaDias);
  const dataIni = ehData(dataPre) && dataPre >= app.hoje && dataPre <= max ? dataPre : util(app.hoje) ? app.hoje : proximoUtil(app.hoje);
  const medicoIni = o.medicos.some(m => m.matricula === medicoPre) ? medicoPre : "";
  el.innerHTML = `<form class="card" id="f-mc" novalidate>
    <p class="mut">Horários de ${num(par.duracao)} minutos, de segunda a sexta, até ${num(par.janelaDias)} dias à frente.
      Retorno com o mesmo médico até ${num(par.retornoDias)} dias depois de uma consulta atendida não é cobrado (um retorno por consulta).</p>
    ${selecao({ id: "medico", rotulo: "Médico", vazio: "Escolha o médico…", valor: medicoIni,
      opcoes: o.medicos.map(m => [m.matricula, `${m.nome} · ${m.especialidade || "médico"} (${m.periodos.map(p => p.rotulo).join(" e ")})`]) })}
    <div class="linha">${campo({ id: "data", rotulo: "Data", tipo: "date", valor: dataIni, min: app.hoje, max })}
    ${selecao({ id: "hora", rotulo: "Horário livre", opcoes: [], vazio: "Escolha médico e data…" })}</div>
    <p class="mut" id="mc-grade" role="status" style="margin-top:6px"></p>
    ${selecao({ id: "prontuario", rotulo: "Paciente", vazio: "Escolha o paciente…",
      opcoes: o.pacientes.map(p => [p.prontuario, `${p.nome} · pront. ${p.prontuario} · ${p.idade} anos · ${p.convenio}`]) })}
    <div class="linha">${selecao({ id: "tipo", rotulo: "Tipo", valor: "primeira", opcoes: [["primeira", "Primeira consulta"], ["retorno", "Retorno"]] })}
    ${selecao({ id: "convenio", rotulo: "Convênio", opcoes: [], vazio: "Escolha o paciente…" })}</div>
    <div id="mc-previa" role="status"></div>
    <div class="acoes">${botao("Marcar consulta", { tipo: "submit" })}</div></form><div id="r-mc"></div>`;
  const f = el.querySelector("#f-mc"), res = el.querySelector("#r-mc"), grade = el.querySelector("#mc-grade"), previa = el.querySelector("#mc-previa");
  let pedido = 0, horaDesejada = horaPre || "";

  // Horários livres do médico no dia: a própria agenda da API (a mesma conta que a marcação confere)
  async function atualizarHorarios() {
    const minha = ++pedido;
    f.hora.innerHTML = `<option value="">${f.medico.value ? "Carregando…" : "Escolha médico e data…"}</option>`;
    grade.textContent = "";
    if (!f.medico.value || !ehData(f.data.value)) return;
    const r = await app.chamar("GET", `${API}/agenda?data=${encodeURIComponent(f.data.value)}&medico=${encodeURIComponent(f.medico.value)}`);
    if (minha !== pedido) return; // trocaram médico ou data no meio: vale a consulta mais nova
    if (r.status !== 200) { f.hora.innerHTML = `<option value="">—</option>`; grade.textContent = (r.corpo && r.corpo.erro) || "Não foi possível carregar a agenda."; return; }
    const m = r.corpo.medicos[0];
    const livres = m ? m.horarios.filter(h => h.situacao === "livre") : [];
    f.hora.innerHTML = `<option value="">${livres.length ? "Escolha o horário…" : "Nenhum horário livre"}</option>` +
      livres.map(h => `<option value="${esc(h.hora)}"${h.hora === horaDesejada ? " selected" : ""}>${esc(h.hora)} · ${h.periodo === "manha" ? "manhã" : "tarde"}</option>`).join("");
    horaDesejada = "";
    grade.textContent = !r.corpo.diaUtil ? "Sem ambulatório aos sábados e domingos."
      : m && m.ausencia ? `Médico ausente neste dia (${ausente(m.ausencia)}): escolha outro dia ou outro médico.`
      : `${livres.length} horário(s) livre(s) de ${m ? m.vagas : 0} na grade (${m ? m.periodos.map(p => `${p.rotulo} ${p.inicio}–${p.fim}`).join(" e ") : ""}).`;
  }

  function atualizarConvenios() {
    const p = o.pacientes.find(x => x.prontuario === f.prontuario.value);
    const lista = p ? [...new Set([p.convenio, "Particular"])] : [];
    f.convenio.innerHTML = p ? lista.map(c => `<option value="${esc(c)}">${esc(c)}${c === p.convenio ? " (do cadastro)" : ""}</option>`).join("")
      : `<option value="">Escolha o paciente…</option>`;
  }

  // Prévia do valor (a API confere de novo ao gravar)
  function atualizarPrevia() {
    const p = o.pacientes.find(x => x.prontuario === f.prontuario.value);
    if (!p || !f.medico.value || !ehData(f.data.value)) { previa.innerHTML = ""; return; }
    const conv = o.convenios.find(c => c.nome === f.convenio.value);
    if (!conv) { previa.innerHTML = ""; return; }
    let texto = "", tom = "info";
    if (f.tipo.value === "retorno") {
      const origem = o.retornos.find(x => x.prontuario === p.prontuario && x.medico === f.medico.value && x.data < f.data.value && x.limite >= f.data.value);
      if (origem) { texto = `Retorno sem cobrança: consulta ${origem.numero} atendida em ${diaMes(origem.data)} com este médico (vale até ${diaMes(origem.limite)}).`; tom = "ok"; }
      else { texto = `Sem consulta atendida com este médico nos ${par.retornoDias} dias antes desta data (ou o retorno gratuito já foi usado): o retorno é cobrado como consulta. `; tom = "atencao"; }
    }
    if (!(f.tipo.value === "retorno" && tom === "ok"))
      texto += conv.cobranca === "sus" ? "SUS: sem cobrança do paciente." : `${conv.nome}: ${moeda(conv.valor)}, ${COMO_COBRA[conv.cobranca]}.`;
    previa.innerHTML = `<p style="margin-top:10px">${chip("prévia", tom)} ${esc(texto)}</p>`;
  }

  f.medico.addEventListener("change", () => { atualizarHorarios(); atualizarPrevia(); });
  f.data.addEventListener("change", () => { atualizarHorarios(); atualizarPrevia(); });
  f.prontuario.addEventListener("change", () => { atualizarConvenios(); atualizarPrevia(); });
  f.tipo.addEventListener("change", atualizarPrevia);
  f.convenio.addEventListener("change", atualizarPrevia);
  f.addEventListener("submit", e => {
    e.preventDefault();
    comBotao(f.querySelector("[type=submit]"), async () => {
      const v = lerFormulario(f);
      const corpo = { medico: v.medico, prontuario: v.prontuario, data: v.data, hora: v.hora, tipo: v.tipo };
      if (v.convenio) corpo.convenio = v.convenio;
      const r = await app.chamar("POST", API, corpo);
      mostrarResultado(res, { metodo: "POST", caminho: API, corpo, r, titulo: r.corpo && r.corpo.numero ? `Consulta ${r.corpo.numero}` : "Consulta", tituloErro: "Não marcou",
        sucesso: x => {
          const c = x.consulta;
          return `<p>${esc(c.nomePaciente)} · ${br(c.data)} às ${esc(c.hora)}<br><span class="mut">${esc(c.nomeMedico)} (${esc(c.especialidade)}) · ${c.tipo === "retorno" ? "retorno" : "1ª consulta"} · ${esc(cobranca(c))}</span></p>` +
            `<div class="acoes"><a class="go" href="#/agenda/dia/${esc(c.data)}/${esc(c.medico)}">Ver na agenda do dia</a></div>`;
        } });
      if (deuCerto(r)) { app.toast(`Consulta ${r.corpo.numero} marcada`); await atualizarHorarios(); }
    });
  });
  atualizarConvenios();
  await atualizarHorarios();
}

// ---------- Indicadores ----------
async function indicadores(el, app) {
  await carregar(el, app, `${API}/indicadores`, d => {
    const fx = d.faltas, oc = d.ocupacao, h = d.hoje.porStatus;
    const total = h.agendada + h.confirmada + h.chegou + h.atendida + h.faltou;
    const alta = fx.desfechos >= fx.minimo && fx.taxa >= fx.limite;
    const dias = oc.porDia.filter(x => x.vagas);
    el.innerHTML = kpis([
      { rotulo: "Consultas hoje", valor: total, detalhe: d.hoje.diaUtil ? `${h.atendida} atendida(s) · ${h.chegou} na recepção · ${h.faltou} falta(s)` : "sem ambulatório no fim de semana" },
      { rotulo: `Taxa de faltas (${fx.dias} dias)`, valor: fx.taxa, formato: "pct", tom: alta ? "atencao" : fx.desfechos >= fx.minimo ? "ok" : "",
        detalhe: `${fx.faltas} falta(s) em ${fx.desfechos} consulta(s) com desfecho` },
      { rotulo: `Agenda ocupada (${oc.dias} dias)`, valor: oc.taxa, formato: "pct", detalhe: `${oc.marcadas} de ${oc.vagas} horário(s) marcados` },
      { rotulo: "A remarcar", valor: d.pendentes.medicoAusente, tom: d.pendentes.medicoAusente ? "critico" : "ok", detalhe: "consultas com médico ausente no dia" },
      { rotulo: "Sem desfecho", valor: d.pendentes.semDesfecho, tom: d.pendentes.semDesfecho ? "atencao" : "ok", detalhe: "de dias anteriores" }
    ]) +
      `<p class="mut">Taxa de faltas = faltas ÷ (atendidas + faltas). Atenção a partir de ${num(fx.limite)}% (com pelo menos ${num(fx.minimo)} consultas no período).</p>` +
      `<div class="grade" style="margin-top:14px">` +
      cartao(empilhadas({ titulo: `Agenda de hoje a ${oc.dias - 1} dias à frente (dias úteis)`,
        series: [{ id: "marcadas", rotulo: "Marcadas" }, { id: "livres", rotulo: "Livres" }],
        categorias: dias.map(x => ({ rotulo: `${DIAS[diaSemana(x.data)].slice(0, 3)} ${diaMes(x.data)}`, valores: { marcadas: x.marcadas, livres: x.vagas - x.marcadas } })) })) +
      cartao(barras({ titulo: `Taxa de faltas por médico (${fx.dias} dias)`, formato: "pct", max: 100, rotuloItem: "Médico",
        dados: d.porMedico.map(m => ({ rotulo: m.nome, valor: m.taxaFaltas, detalhe: `${m.faltas} de ${m.faltas + m.atendidas}` })),
        vazio: "Nenhuma consulta com desfecho no período." })) +
      `</div>` +
      cartao(tabela({ vazio: "Nenhum médico.", colunas: [
        { rotulo: "Médico", f: m => `<b>${esc(m.nome)}</b><span class="mut">${esc(m.especialidade || "médico")}${m.ausenteHoje ? ` · hoje: ${esc(ausente(m.ausenteHoje))}` : ""}</span>` },
        { rotulo: "Atendidas", n: true, f: m => num(m.atendidas) },
        { rotulo: "Faltas", n: true, f: m => `${num(m.faltas)}<span class="mut">${num(m.taxaFaltas, 1)}%</span>` },
        { rotulo: "Próximos 7 dias", n: true, f: m => `${num(m.marcadas)} de ${num(m.vagas)}<span class="mut">${num(m.ocupacao, 1)}% ocupada</span>` }
      ], linhas: d.porMedico }), { titulo: "Por médico" }) +
      cartao(tabela({ colunas: [
        { rotulo: "Convênio", f: x => `<b>${esc(x.convenio)}</b><span class="mut">${esc(COMO_COBRA[x.cobranca])}</span>` },
        { rotulo: "Atendidas", n: true, f: x => `${num(x.consultas)}${x.retornosGratuitos ? `<span class="mut">${num(x.retornosGratuitos)} retorno(s) sem cobrança</span>` : ""}` },
        { rotulo: "Valor", n: true, f: x => (x.cobranca === "sus" ? `<span class="mut">sem cobrança</span>` : moeda(x.valor)) }
      ], linhas: d.faturamento.porConvenio }) +
        `<p class="mut">Particular: ${moeda(d.faturamento.particular)} em ${num(d.faturamento.titulos)} título(s) a receber. Convênios: ${moeda(d.faturamento.aFaturarConvenios)} a faturar no lote do mês.` +
        (podeAbrir(app, "#/financeiro") ? ` <a href="#/financeiro/receber">Ver títulos no financeiro</a>` : "") + `</p>`,
        { titulo: `Consultas atendidas nos últimos ${fx.dias} dias, por convênio` });
  });
}
