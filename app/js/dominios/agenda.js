/*
 * Ambulatório (agenda de consultas) de cada unidade: grade de horários dos médicos, marcação, confirmação,
 * chegada (check-in), atendimento, falta e cancelamento.
 *
 * Integra com:
 *   - RH: os médicos são os funcionários da unidade com função de grupo "medico" (0003), com especialidade;
 *     médico ausente no dia (férias, afastamento, desligado, ASO inapto: rh.ausencia) NÃO tem horário;
 *   - assistencial: o paciente é do complexo (um prontuário só) e o convênio vem do cadastro dele;
 *   - financeiro: consulta PARTICULAR atendida gera título a receber (SE1) para o paciente.
 *
 * E.consultas [{filial, numero, data, hora, medico (matrícula), prontuario, convenio, tipo ("primeira"|"retorno"),
 *               status, valor, origem?, chegada?, titulo?, motivoCancelamento?, canceladaEm?}]      dono: agenda
 *   status: agendada -> confirmada -> chegou -> atendida;  agendada|confirmada -> faltou | cancelada
 *   Campos com "?" só existem quando têm valor (estado pequeno no localStorage); a API devolve todos.
 *
 * Grade (CALCULADA, não gravada: médico admitido no RH já tem agenda; de férias, some da agenda sozinho):
 *   - só dias úteis (segunda a sexta; feriado: decisão no checklist);
 *   - manhã 08:00-12:00 e tarde 13:00-17:00, uma consulta a cada DURACAO (20) minutos = 12 horários por período;
 *   - médico lotado no ambulatório da unidade (AMBULATORIO: unidade 03, CC 320101) atende manhã e tarde;
 *     os outros médicos fazem UM período de ambulatório por dia útil, alternando pela ordem da matrícula
 *     na unidade (1º manhã, 2º tarde, 3º manhã...).
 *
 * Cobrança no atendimento:
 *   - Particular: título a receber (SE1) para o paciente, no prazo do particular do complexo (5 dias);
 *   - convênio: não gera título por consulta; o valor da tabela vai para o faturamento do convênio
 *     (guia de consulta do padrão TISS, em lote mensal: fora deste módulo);
 *   - SUS: sem cobrança do paciente (gratuidade: Lei 8.080/90, art. 43); a produção vai para o BPA (SIA/SUS).
 *   - Retorno com o MESMO médico até 30 dias depois de uma consulta atendida: valor zero (um por consulta).
 *
 * No Protheus isso seria o módulo de Gestão Hospitalar (SIGAHSP), que tem agenda ambulatorial própria;
 * aqui é uma versão simplificada (tabelas e rotinas do HSP: conferir no TDN antes de citar).
 */
import { ok, erro, proximo, arred, texto, ehObjeto, semAcento, chaveBusca } from "../nucleo/util.js";
import { somaDias, diasEntre, isoValido, diaSemana, idade } from "../nucleo/datas.js";
import { existe, descCC, criarTituloReceber } from "./cadastros.js";
import { paciente, CONVENIOS, PARTICULAR, PRAZO_PARTICULAR } from "./assistencial.js";
import { funcionario, grupoDe, ausencia } from "./rh.js";

export const id = "agenda";

// ---------- Parâmetros ----------
export const DURACAO = 20;            // minutos por consulta
export const PERIODOS = {
  manha: { rotulo: "manhã", inicio: "08:00", fim: "12:00" },
  tarde: { rotulo: "tarde", inicio: "13:00", fim: "17:00" }
};
const AMBULATORIO = { "03": "320101" }; // CC do ambulatório da unidade: quem é lotado nele atende os dois períodos
export const JANELA_DIAS = 60;        // agenda aberta até 60 dias à frente
export const RETORNO_DIAS = 30;       // retorno sem cobrança até 30 dias depois da consulta atendida (regra da casa / contrato)
export const DIAS_FALTAS = 30;        // janela da taxa de faltas
export const LIMITE_FALTAS = 20;      // % de faltas: daqui para cima, alerta
const MINIMO_DESFECHOS = 10;          // com poucas consultas a taxa não diz nada (3 consultas, 1 falta = 33%)
export const DIAS_OCUPACAO = 7;       // ocupação da agenda: hoje e os próximos 6 dias
export const SUS = "SUS";
// Valor da consulta por convênio: tabela FICTÍCIA. A de verdade vem do contrato com cada operadora (e, no SUS, da SIGTAP)
export const VALOR_CONSULTA = { "SUS": 0, "Plano Modelo Saúde": 180, "Convênio Exemplo": 150, "Particular": 300 };
export const TIPOS = ["primeira", "retorno"];
export const STATUS = ["agendada", "confirmada", "chegou", "atendida", "faltou", "cancelada"];
const ATIVAS = ["agendada", "confirmada"]; // ainda vão acontecer
const ACOES = ["confirmar", "chegada", "atender", "falta", "cancelar"];
const TAM_MOTIVO = 120;
const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;
// Situação em texto ASCII, para as mensagens da API
const SITUACAO_MSG = { agendada: "agendada", confirmada: "confirmada", chegou: "com o paciente na recepcao", atendida: "atendida",
                       faltou: "com falta registrada", cancelada: "cancelada" };

// ---------- Apoio ----------
const dois = n => String(n).padStart(2, "0");
const minutos = h => { const [a, b] = h.split(":").map(Number); return a * 60 + b; };
const hhmm = m => `${dois(Math.floor(m / 60))}:${dois(m % 60)}`;
const lista = E => (Array.isArray(E.consultas) ? E.consultas : []);
const acharConsulta = (E, filial, numero) => lista(E).find(c => c.filial === filial && c.numero === numero);

/** Hora local "HH:MM" do momento da chamada (ctx.agora vem em ISO/UTC; ctx.hoje já é a data local). */
export const horaDe = agora => {
  const d = new Date(agora);
  return Number.isNaN(d.getTime()) ? "00:00" : `${dois(d.getHours())}:${dois(d.getMinutes())}`;
};
export const diaUtil = data => { const d = diaSemana(data); return d >= 1 && d <= 5; };
// O horário da consulta já chegou? (o dia passou, ou é hoje e a hora já chegou)
const horarioChegou = (c, hoje, hora) => c.data < hoje || (c.data === hoje && c.hora <= hora);

// ---------- Médicos e grade ----------
export const medicosDa = (E, filial) => (E.funcionarios || [])
  .filter(f => f.filial === filial && grupoDe(E, f) === "medico")
  .sort((a, b) => a.matricula.localeCompare(b.matricula));
const medicoDaUnidade = (E, filial, matricula) => {
  const f = funcionario(E, filial, matricula);
  return f && grupoDe(E, f) === "medico" ? f : null;
};
const doAmbulatorio = f => existe(AMBULATORIO, f.filial) && AMBULATORIO[f.filial] === f.centroCusto;

/** Períodos de ambulatório do médico: ["manha", "tarde"], ["manha"] ou ["tarde"] */
export function gradeDe(E, f) {
  if (doAmbulatorio(f)) return ["manha", "tarde"];
  const outros = medicosDa(E, f.filial).filter(x => !doAmbulatorio(x));
  return [Math.max(0, outros.findIndex(x => x.matricula === f.matricula)) % 2 === 0 ? "manha" : "tarde"];
}

/** Horários da grade num dia, sem olhar ausência nem consultas: [{hora, periodo}] */
export function horarios(E, f, data) {
  if (!diaUtil(data)) return [];
  const r = [];
  for (const p of gradeDe(E, f)) {
    const { inicio, fim } = PERIODOS[p];
    for (let m = minutos(inicio); m + DURACAO <= minutos(fim); m += DURACAO) r.push({ hora: hhmm(m), periodo: p });
  }
  return r;
}
const periodoDaHora = hora => (hora < PERIODOS.tarde.inicio ? "manha" : "tarde");
const descreverGrade = periodos => periodos.map(p => `${semAcento(PERIODOS[p].rotulo)} ${PERIODOS[p].inicio}-${PERIODOS[p].fim}`).join(" e ");

// Por que o médico da consulta não atende nesse dia ("" = atende). Texto ASCII (vem do rh.ausencia).
const ausenciaMedico = (E, c, data = c.data) => {
  const f = funcionario(E, c.filial, c.medico);
  return f ? ausencia(E, f, data) : "nao encontrado";
};

// ---------- Valor e retorno ----------
export const cobrancaDe = convenio => (convenio === PARTICULAR ? "particular" : convenio === SUS ? "sus" : "convenio");

/**
 * Consulta que dá direito a retorno sem cobrança: ATENDIDA com o mesmo médico até RETORNO_DIAS antes da data
 * do retorno, que não seja ela mesma um retorno gratuito e que ainda não tenha retorno gratuito marcado (um por consulta).
 * Retorno cancelado ou com falta devolve o direito.
 */
export function origemRetorno(E, { filial, medico, prontuario, data }) {
  const usadas = new Set(lista(E).filter(c => c.origem && !["cancelada", "faltou"].includes(c.status)).map(c => c.origem));
  return lista(E)
    .filter(c => c.filial === filial && c.medico === medico && c.prontuario === prontuario && c.status === "atendida" && !c.origem &&
                 c.data < data && diasEntre(c.data, data) <= RETORNO_DIAS && !usadas.has(c.numero))
    .sort((a, b) => b.data.localeCompare(a.data) || b.numero.localeCompare(a.numero))[0] || null;
}

/** Valor da consulta: tabela do convênio; retorno com consulta de origem = 0 */
export function valorDa(E, { filial, medico, prontuario, data, tipo, convenio }) {
  const origem = tipo === "retorno" ? origemRetorno(E, { filial, medico, prontuario, data }) : null;
  return { valor: origem ? 0 : VALOR_CONSULTA[convenio], origem: origem ? origem.numero : "" };
}

// ---------- Máquina de estados (a mesma regra decide a rota e os botões da tela) ----------
/** Por que a ação não pode ser feita agora: [status HTTP, mensagem] ou null (pode). hora = hora local "HH:MM". */
export function recusa(E, c, acao, hoje, hora) {
  const n = c.numero, sit = SITUACAO_MSG[c.status] || c.status;
  const ativa = ATIVAS.includes(c.status);
  if (acao === "atender") {
    if (c.status === "atendida") return [409, `Consulta ${n} ja foi atendida.`];
    if (c.status !== "chegou") return [409, `Consulta ${n} esta ${sit}: registre a chegada do paciente antes do atendimento.`];
    return null;
  }
  if (acao === "confirmar") {
    if (c.status === "confirmada") return [409, `Consulta ${n} ja esta confirmada.`];
    if (c.status !== "agendada") return [409, `Consulta ${n} esta ${sit}: so consulta agendada pode ser confirmada.`];
    const aus = ausenciaMedico(E, c);
    if (aus) return [422, `O medico da consulta ${n} estara ausente em ${c.data} (${aus}): remarque em vez de confirmar.`];
    if (horarioChegou(c, hoje, hora)) return [422, `O horario da consulta ${n} ja chegou (${c.data} ${c.hora}): nao ha o que confirmar.`];
    return null;
  }
  if (acao === "chegada") {
    if (!ativa) return [409, `Consulta ${n} esta ${sit}: a chegada so vale para consulta agendada ou confirmada.`];
    if (c.data > hoje) return [422, `A consulta ${n} eh em ${c.data}: a chegada so pode ser registrada no dia.`];
    if (c.data < hoje) return [422, `A consulta ${n} foi em ${c.data}: a chegada so vale no dia. Registre a falta.`];
    const aus = ausenciaMedico(E, c);
    if (aus) return [422, `O medico da consulta ${n} esta ausente hoje (${aus}): remarque a consulta.`];
    return null;
  }
  if (acao === "falta") {
    if (c.status === "chegou") return [409, `O paciente da consulta ${n} chegou: registre o atendimento, nao a falta.`];
    if (!ativa) return [409, `Consulta ${n} esta ${sit}: so consulta agendada ou confirmada pode virar falta.`];
    const aus = ausenciaMedico(E, c);
    if (aus) return [422, `O medico estava ausente em ${c.data} (${aus}): a falta nao eh do paciente. Cancele a consulta.`];
    if (!horarioChegou(c, hoje, hora)) return [422, `A consulta ${n} eh em ${c.data} as ${c.hora}: a falta so pode ser registrada depois do horario.`];
    return null;
  }
  if (acao === "cancelar") {
    if (!ativa) return [409, `Consulta ${n} esta ${sit}: so consulta agendada ou confirmada pode ser cancelada.`];
    // Médico ausente: o hospital cancela a qualquer hora (a falta não é do paciente)
    if (horarioChegou(c, hoje, hora) && !ausenciaMedico(E, c)) return [422, `O horario da consulta ${n} ja chegou: registre a chegada ou a falta do paciente.`];
    return null;
  }
  return [400, `Acao ${semAcento(acao)} desconhecida.`];
}

// ---------- Visões (o que sai na API) ----------
function visao(E, c, hoje, hora) {
  const p = paciente(E, c.prontuario), f = funcionario(E, c.filial, c.medico);
  const acoes = {};
  for (const a of ACOES) acoes[a] = !recusa(E, c, a, hoje, hora);
  return {
    filial: c.filial, numero: c.numero, data: c.data, hora: c.hora, periodo: periodoDaHora(c.hora),
    medico: c.medico, nomeMedico: f ? f.nome : "", especialidade: f ? f.especialidade || "" : "",
    prontuario: c.prontuario, nomePaciente: p ? p.nome : "", idade: p ? idade(p.nascimento, hoje) : null,
    convenio: c.convenio, cobranca: cobrancaDe(c.convenio), tipo: c.tipo, retornoGratuito: !!c.origem, origem: c.origem || "",
    status: c.status, valor: c.valor, titulo: c.titulo || "", chegada: c.chegada || "",
    motivoCancelamento: c.motivoCancelamento || "", canceladaEm: c.canceladaEm || "",
    ausenciaMedico: ATIVAS.includes(c.status) && c.data >= hoje ? ausenciaMedico(E, c) : "",
    acoes
  };
}

const visaoMedico = (E, f, hoje) => ({
  matricula: f.matricula, nome: f.nome, especialidade: f.especialidade || "", centroCusto: f.centroCusto,
  descricaoCC: descCC(E, f.filial, f.centroCusto), ambulatorio: doAmbulatorio(f),
  periodos: gradeDe(E, f).map(p => ({ periodo: p, ...PERIODOS[p] })), ausenteHoje: ausencia(E, f, hoje)
});

// Médicos que aparecem na agenda de um dia: os não desligados naquela data e qualquer um com consulta no dia
const medicosDoDia = (E, filial, data) => medicosDa(E, filial).filter(f =>
  !["desligado", "antes da admissao"].includes(ausencia(E, f, data)) ||
  lista(E).some(c => c.filial === filial && c.medico === f.matricula && c.data === data && c.status !== "cancelada"));

/** Agenda de um médico num dia: horários livres, encerrados (já passaram) e ocupados, mais consultas fora da grade */
function agendaDoMedico(E, f, data, hoje, hora) {
  const aus = ausencia(E, f, data);
  const grade = aus ? [] : horarios(E, f, data);
  const doDia = new Map(lista(E).filter(c => c.filial === f.filial && c.medico === f.matricula && c.data === data && c.status !== "cancelada")
    .map(c => [c.hora, c]));
  const linhas = grade.map(s => {
    const c = doDia.get(s.hora);
    doDia.delete(s.hora);
    const situacao = c ? "ocupado" : data < hoje || (data === hoje && s.hora <= hora) ? "encerrado" : "livre";
    return { hora: s.hora, periodo: s.periodo, situacao, foraDaGrade: false, consulta: c ? visao(E, c, hoje, hora) : null };
  });
  // Consulta que ficou fora da grade (médico entrou de férias depois da marcação): aparece para remarcar
  for (const c of doDia.values())
    linhas.push({ hora: c.hora, periodo: periodoDaHora(c.hora), situacao: "ocupado", foraDaGrade: true, consulta: visao(E, c, hoje, hora) });
  linhas.sort((a, b) => a.hora.localeCompare(b.hora));
  return { ...visaoMedico(E, f, hoje), ausencia: aus, horarios: linhas, vagas: grade.length,
           ocupados: linhas.filter(l => l.situacao === "ocupado").length, livres: linhas.filter(l => l.situacao === "livre").length };
}

// ---------- Números (indicadores, alertas e a aba Indicadores) ----------
/** Faltas nos últimos DIAS_FALTAS dias (até hoje): faltas / (atendidas + faltas) */
export function faltas(E, filial, hoje, medico = "") {
  const desde = somaDias(hoje, -DIAS_FALTAS);
  const ds = lista(E).filter(c => c.filial === filial && c.data >= desde && c.data <= hoje && (!medico || c.medico === medico) &&
                                   (c.status === "atendida" || c.status === "faltou"));
  const n = ds.filter(c => c.status === "faltou").length, desfechos = ds.length;
  return { atendidas: desfechos - n, faltas: n, desfechos, taxa: desfechos ? arred((n / desfechos) * 100, 1) : 0 };
}

/** Ocupação da agenda de hoje até dias-1 à frente: consultas marcadas (não canceladas) / horários da grade dos médicos presentes */
export function ocupacao(E, filial, hoje, dias = DIAS_OCUPACAO, medico = "") {
  const medicos = medicosDa(E, filial).filter(f => !medico || f.matricula === medico);
  const porDia = [];
  for (let i = 0; i < dias; i++) {
    const data = somaDias(hoje, i);
    let vagas = 0, marcadas = 0;
    for (const f of medicos) {
      if (ausencia(E, f, data)) continue;
      const hs = new Set(horarios(E, f, data).map(h => h.hora));
      vagas += hs.size;
      marcadas += lista(E).filter(c => c.filial === filial && c.medico === f.matricula && c.data === data && c.status !== "cancelada" && hs.has(c.hora)).length;
    }
    porDia.push({ data, vagas, marcadas });
  }
  const vagas = porDia.reduce((s, d) => s + d.vagas, 0), marcadas = porDia.reduce((s, d) => s + d.marcadas, 0);
  return { vagas, marcadas, taxa: vagas ? arred((marcadas / vagas) * 100, 1) : 0, porDia };
}

// Consultas ainda por acontecer marcadas com médico que estará ausente no dia (remarcar)
const comMedicoAusente = (E, filial, hoje) =>
  lista(E).filter(c => c.filial === filial && ATIVAS.includes(c.status) && c.data >= hoje && ausenciaMedico(E, c))
    .sort((a, b) => a.data.localeCompare(b.data) || a.hora.localeCompare(b.hora));
// Dias anteriores ainda sem desfecho (nem atendida, nem falta, nem cancelada)
const semDesfecho = (E, filial, hoje) =>
  lista(E).filter(c => c.filial === filial && c.data < hoje && [...ATIVAS, "chegou"].includes(c.status))
    .sort((a, b) => a.data.localeCompare(b.data) || a.hora.localeCompare(b.hora));

const pctBR = n => String(n).replace(".", ",");
const SAUDE = new Set(["afastado", "inapto no ASO"]);
const AUSENCIA_TEXTO = { ferias: "férias", afastado: "afastamento", desligado: "desligamento", "antes da admissao": "antes da admissão",
                         "inapto no ASO": "inapto no ASO", "nao encontrado": "médico não encontrado" };

export function alertas(E, filial, hoje) {
  if (!medicosDa(E, filial).length) return [];
  const r = [];
  const ausentes = comMedicoAusente(E, filial, hoje);
  if (ausentes.length) {
    const nomes = [...new Set(ausentes.map(c => {
      const f = funcionario(E, filial, c.medico);
      // O painel mostra o alerta a TODOS os perfis: afastamento e ASO inapto são dado de saúde (LGPD, art. 11),
      // então aqui o motivo sai só como "indisponível". Quem precisa do motivo (RH) vê na ficha.
      const m = ausenciaMedico(E, c);
      return `${f ? f.nome : c.medico} (${SAUDE.has(m) ? "indisponível" : AUSENCIA_TEXTO[m] || m})`;
    }))];
    r.push({ tom: ausentes.some(c => c.data === hoje) ? "critico" : "atencao", modulo: "Ambulatório", link: `#/agenda/dia/${ausentes[0].data}`,
             texto: `${ausentes.length} consulta(s) marcada(s) com médico ausente no dia: ${nomes.join("; ")}. Remarque com os pacientes` });
  }
  const pend = semDesfecho(E, filial, hoje);
  if (pend.length) r.push({ tom: "atencao", modulo: "Ambulatório", link: `#/agenda/dia/${pend[0].data}`,
    texto: `${pend.length} consulta(s) de dias anteriores sem desfecho: registre o atendimento ou a falta` });
  const fx = faltas(E, filial, hoje);
  if (fx.desfechos >= MINIMO_DESFECHOS && fx.taxa >= LIMITE_FALTAS)
    r.push({ tom: "atencao", modulo: "Ambulatório", link: "#/agenda/indicadores",
             texto: `Faltas em ${pctBR(fx.taxa)}% das consultas dos últimos ${DIAS_FALTAS} dias (atenção a partir de ${LIMITE_FALTAS}%): confirme as consultas na véspera` });
  return r;
}

export function indicadores(E, filial, hoje) {
  if (!medicosDa(E, filial).length) return [];
  const deHoje = lista(E).filter(c => c.filial === filial && c.data === hoje && c.status !== "cancelada");
  const atendidas = deHoje.filter(c => c.status === "atendida").length, recepcao = deHoje.filter(c => c.status === "chegou").length;
  const fx = faltas(E, filial, hoje), oc = ocupacao(E, filial, hoje);
  return [
    { rotulo: "Consultas hoje", valor: deHoje.length, link: "#/agenda/dia",
      detalhe: diaUtil(hoje) ? `${atendidas} atendida(s) · ${recepcao} na recepção` : "sem ambulatório no fim de semana" },
    { rotulo: `Faltas em consultas (${DIAS_FALTAS} dias)`, valor: fx.taxa, formato: "pct", link: "#/agenda/indicadores",
      tom: fx.desfechos >= MINIMO_DESFECHOS && fx.taxa >= LIMITE_FALTAS ? "atencao" : "",
      detalhe: `${fx.faltas} falta(s) em ${fx.desfechos} consulta(s) com desfecho` },
    { rotulo: `Agenda ocupada (${DIAS_OCUPACAO} dias)`, valor: oc.taxa, formato: "pct", link: "#/agenda/indicadores",
      detalhe: `${oc.marcadas} de ${oc.vagas} horário(s)` }
  ];
}

// Busca global: consultas da unidade por paciente (nome ou prontuário) ou número da consulta, mais recentes primeiro
export function buscar(E, filial, q, papel) {
  if (!["assistencial", "financeiro", "gestor"].includes(papel)) return [];
  // Número da consulta e prontuário têm 6 dígitos: "53" = "000053", como na busca de pacientes
  const s = chaveBusca(q), num = /^\d{1,6}$/.test(q) ? q.padStart(6, "0") : q;
  return lista(E).filter(c => c.filial === filial && c.status !== "cancelada").filter(c => {
    const p = paciente(E, c.prontuario);
    return c.numero === num || c.prontuario === num || (s.length >= 3 && p && chaveBusca(p.nome).includes(s));
  }).sort((a, b) => b.data.localeCompare(a.data) || b.hora.localeCompare(a.hora)).slice(0, 8).map(c => {
    const p = paciente(E, c.prontuario), f = funcionario(E, filial, c.medico);
    return { tipo: "Consulta", titulo: `${p ? p.nome : c.prontuario} · ${c.data.split("-").reverse().join("/")} ${c.hora}`,
             detalhe: `${c.numero} · ${f ? `${f.nome} (${f.especialidade || "médico"})` : c.medico} · ${c.status}`,
             link: `#/agenda/dia/${c.data}/${c.medico}` };
  });
}

// ---------- Semente ----------
function sorteador(seed) {
  let s = seed;
  return () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
}
const MOTIVOS_CANCELAMENTO = ["Paciente pediu para remarcar", "Paciente com exame ainda pendente", "Paciente viajando na data"];
// Desfecho das consultas passadas por contagem (não por sorteio): a taxa de faltas fica igual em qualquer dia.
// A cada FALTA_CADA consultas da unidade, uma falta (01: 1 em 3, acende o alerta); a cada 20, uma cancelada.
const FALTA_CADA = { "01": 3, "02": 7, "03": 8 };
const DENSIDADE_PASSADO = { "01": 0.5, "02": 0.3, "03": 0.2 };  // chance de uma consulta por período nos dias passados

function gerarTitulo(E, c, p, f, emissao) {
  return criarTituloReceber(E, {
    filial: c.filial, cliente: p.nome, valor: c.valor, emissao, vencimento: somaDias(emissao, PRAZO_PARTICULAR), prontuario: p.prontuario,
    historico: `Consulta ${c.numero} (${f ? f.especialidade || "ambulatório" : c.medico})`, origem: `Consulta ${c.numero}`
  });
}

/*
 * Determinística (sorteador fixo) e relativa a hoje: últimos 30 dias (atendidas, faltas, algumas canceladas) e
 * de hoje até 6 dias à frente (agendadas e confirmadas; hoje, o primeiro paciente da manhã já na recepção).
 * Respeita a grade, os dias úteis e o rh.ausencia; um paciente não tem duas consultas no mesmo período do dia,
 * nem consulta no dia em que tem cirurgia; hoje e à frente, prefere quem não está internado.
 * Particular atendida gera o título a receber (pago no dia se já venceu: nada fica vencido por causa da semente).
 */
export function semente(E, hoje) {
  E.consultas = [];
  if (!Array.isArray(E.funcionarios) || !Array.isArray(E.pacientes) || !E.pacientes.length) return;
  const sorte = sorteador(2611);
  const pacientes = [...E.pacientes].sort((a, b) => a.prontuario.localeCompare(b.prontuario));
  const internados = new Set((E.internacoes || []).filter(i => i.status === "internado").map(i => i.prontuario));
  const internadoEm = (pront, data) => (E.internacoes || []).some(i => i.prontuario === pront && i.entrada <= data && (!i.alta || i.alta >= data));
  const comCirurgia = new Set((E.cirurgias || []).filter(c => c.status !== "cancelada").map(c => `${c.prontuario}|${c.data}`));
  const ocupado = new Set(); // prontuario|data|periodo
  let ultimoUtil = somaDias(hoje, -1);
  while (!diaUtil(ultimoUtil)) ultimoUtil = somaDias(ultimoUtil, -1);
  const unidades = Object.keys(E.filiais || {}).map(filial => [filial, medicosDa(E, filial)]).filter(([, ms]) => ms.length);

  const escolher = (data, periodo, preferidos, futuro) => {
    const pode = (p, rigido) => !ocupado.has(`${p.prontuario}|${data}|${periodo}`) && !comCirurgia.has(`${p.prontuario}|${data}`) &&
      !(rigido && (futuro ? internados.has(p.prontuario) : internadoEm(p.prontuario, data)));
    for (const [cands, rigido] of [[preferidos, true], [pacientes, true], [pacientes, false]]) {
      if (!cands.length) continue;
      const ini = Math.floor(sorte() * cands.length);
      for (let i = 0; i < cands.length; i++) {
        const p = cands[(ini + i) % cands.length];
        if (pode(p, rigido)) return p;
      }
    }
    return null;
  };

  // Situação de uma consulta da semente. Passado: atendida, falta ou cancelada; hoje e à frente: agendada ou confirmada.
  const passadas = {};
  const situacao = (filial, dia) => {
    if (dia < 0) {
      const k = (passadas[filial] = (passadas[filial] || 0) + 1);
      return k % 20 === 0 ? "cancelada" : k % (FALTA_CADA[filial] || 6) === 0 ? "faltou" : "atendida";
    }
    const r = sorte();
    if (dia > 0 && r < 0.04) return "cancelada";
    return r < (dia === 0 ? 0.4 : dia === 1 ? 0.5 : 0.15) ? "confirmada" : "agendada";
  };

  for (let dia = -DIAS_FALTAS; dia < DIAS_OCUPACAO; dia++) {
    const data = somaDias(hoje, dia);
    if (!diaUtil(data)) continue;
    for (const [filial, medicos] of unidades) {
      for (const f of medicos) {
        if (ausencia(E, f, data)) continue;
        // Último dia útil antes de hoje, unidade 03, primeiro médico: uma consulta ficou sem desfecho (alerta e demonstração da falta)
        let semDesfecho = dia < 0 && data === ultimoUtil && filial === "03" && f === medicos[0];
        const doDia = [];
        for (const periodo of gradeDe(E, f)) {
          const livres = horarios(E, f, data).filter(h => h.periodo === periodo).map(h => h.hora);
          // Quantas neste período (estado pequeno no localStorage): passado 0 ou 1, hoje 2, à frente 1 (às vezes 0 ou 2)
          let n = dia < 0 ? (sorte() < (DENSIDADE_PASSADO[filial] ?? 0.25) ? 1 : 0) : dia === 0 ? 2 : (sorte() < 0.85 ? 1 : 0) + (sorte() < 0.2 ? 1 : 0);
          if (semDesfecho) n = Math.max(n, 1);
          for (let j = 0; j < n && livres.length; j++) {
            const hora = livres.splice(Math.floor(sorte() * livres.length), 1)[0];
            // Hoje e à frente: às vezes chama quem tem direito a retorno com este médico
            const comRetorno = dia >= 0 && sorte() < 0.4
              ? pacientes.filter(p => origemRetorno(E, { filial, medico: f.matricula, prontuario: p.prontuario, data })) : [];
            const p = escolher(data, periodo, comRetorno, dia >= 0);
            if (!p) continue;
            const base = { filial, medico: f.matricula, prontuario: p.prontuario, data };
            const convenio = existe(VALOR_CONSULTA, p.convenio) ? p.convenio : PARTICULAR;
            const tipo = origemRetorno(E, base) && sorte() < 0.75 ? "retorno" : "primeira";
            const { valor, origem } = valorDa(E, { ...base, tipo, convenio });
            const c = { filial, numero: proximo(E, "AMB", 6), data, hora, medico: f.matricula, prontuario: p.prontuario, convenio, tipo,
                        status: semDesfecho ? "confirmada" : situacao(filial, dia), valor };
            semDesfecho = false;
            if (origem) c.origem = origem;
            if (c.status === "cancelada") {
              c.motivoCancelamento = MOTIVOS_CANCELAMENTO[Math.floor(sorte() * MOTIVOS_CANCELAMENTO.length)];
              c.canceladaEm = dia < 0 ? somaDias(data, -1 - Math.floor(sorte() * 3)) : hoje;
            } else ocupado.add(`${p.prontuario}|${data}|${periodo}`);
            if (c.status === "atendida" && c.convenio === PARTICULAR && c.valor > 0) {
              const t = gerarTitulo(E, c, p, f, data);
              c.titulo = t.numero;
              if (t.vencimento < hoje) { t.baixas.push({ sequencia: "01", data, valor: t.valor, juros: 0, desconto: 0, abatimento: t.valor }); t.saldo = 0; }
            }
            E.consultas.push(c);
            doDia.push(c);
          }
        }
        // Hoje: o primeiro paciente da manhã já está na recepção (dá para demonstrar o atendimento na hora)
        if (dia === 0) {
          const primeira = doDia.filter(c => c.status !== "cancelada").sort((a, b) => a.hora.localeCompare(b.hora))[0];
          if (primeira && periodoDaHora(primeira.hora) === "manha") Object.assign(primeira, { status: "chegou", chegada: hhmm(minutos(primeira.hora) - 10) });
        }
      }
    }
  }
}

// ---------- Rotas ----------
const LEITURA = ["assistencial", "financeiro"];
const ESCRITA = ["assistencial"];
const corpoInvalido = () => erro(400, "Corpo da requisicao nao eh um JSON valido.");

/** Rota de mudança de situação: 400 (corpo) -> 404 -> regra da máquina de estados (409/422) -> grava (200) */
function rotaAcao(acao, descricao, gravar, validarCorpo = () => null) {
  return {
    rota: `POST /api/hm/v1/consultas/:numero/${acao}`,
    papeis: ESCRITA,
    descricao,
    fn: ctx => {
      const { E, filial, params, hoje, agora } = ctx;
      const v = validarCorpo(ctx.corpo);
      if (v && v.erro) return v.erro;
      const c = acharConsulta(E, filial, params.numero);
      if (!c) return erro(404, `Consulta ${semAcento(params.numero)} nao encontrada nesta unidade.`);
      const hora = horaDe(agora);
      const r = recusa(E, c, acao, hoje, hora);
      if (r) return erro(r[0], r[1], { numero: c.numero, status: c.status });
      return gravar(ctx, c, hora, v ? v.dados : null);
    }
  };
}

const resposta = (E, c, hoje, hora, mensagem, extra = {}, status = 200) =>
  ok({ numero: c.numero, status: c.status, mensagem, ...extra, consulta: visao(E, c, hoje, hora) }, status);

export const rotas = [
  {
    rota: "GET /api/hm/v1/consultas/opcoes",
    papeis: LEITURA,
    descricao: "Opcoes do ambulatorio: medicos da unidade com especialidade e grade, convenios com valor, pacientes e regras",
    fn: ({ E, filial, hoje }) => {
      const desde = somaDias(hoje, -RETORNO_DIAS);
      const usadas = new Set(lista(E).filter(c => c.origem && !["cancelada", "faltou"].includes(c.status)).map(c => c.origem));
      return ok({
        ambulatorio: medicosDa(E, filial).length > 0,
        medicos: medicosDa(E, filial).filter(f => !["desligado", "antes da admissao"].includes(ausencia(E, f, hoje))).map(f => visaoMedico(E, f, hoje)),
        convenios: CONVENIOS.map(nome => ({ nome, valor: existe(VALOR_CONSULTA, nome) ? VALOR_CONSULTA[nome] : null, cobranca: cobrancaDe(nome) })),
        pacientes: E.pacientes.map(p => ({ prontuario: p.prontuario, nome: p.nome, idade: idade(p.nascimento, hoje), convenio: p.convenio }))
          .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")),
        // Consultas atendidas que ainda dão direito a retorno sem cobrança (a tela mostra a prévia do valor)
        retornos: lista(E).filter(c => c.filial === filial && c.status === "atendida" && !c.origem && c.data >= desde && !usadas.has(c.numero))
          .map(c => ({ numero: c.numero, prontuario: c.prontuario, medico: c.medico, data: c.data, limite: somaDias(c.data, RETORNO_DIAS) })),
        parametros: { duracao: DURACAO, periodos: PERIODOS, janelaDias: JANELA_DIAS, retornoDias: RETORNO_DIAS, limiteFaltas: LIMITE_FALTAS,
                      diasFaltas: DIAS_FALTAS, prazoParticular: PRAZO_PARTICULAR }
      });
    }
  },
  {
    rota: "GET /api/hm/v1/consultas/agenda",
    papeis: LEITURA,
    descricao: "Agenda do ambulatorio num dia (data=AAAA-MM-DD, padrao hoje; medico=matricula): horarios livres e ocupados de cada medico",
    fn: ({ E, filial, query, hoje, agora }) => {
      const data = texto(query.data) || hoje, medico = texto(query.medico);
      if (!isoValido(data)) return erro(400, "Parametro data invalido (use AAAA-MM-DD).");
      if (medico && !medicoDaUnidade(E, filial, medico)) return erro(404, `Medico ${semAcento(medico)} nao encontrado nesta unidade.`);
      const hora = horaDe(agora);
      const medicos = (medico ? [medicoDaUnidade(E, filial, medico)] : medicosDoDia(E, filial, data)).map(f => agendaDoMedico(E, f, data, hoje, hora));
      const doDia = lista(E).filter(c => c.filial === filial && c.data === data && (!medico || c.medico === medico));
      const conta = s => doDia.filter(c => c.status === s).length;
      return ok({
        data, hoje, hora, diaUtil: diaUtil(data), ambulatorio: medicosDa(E, filial).length > 0, medicos,
        canceladas: doDia.filter(c => c.status === "cancelada").sort((a, b) => a.hora.localeCompare(b.hora)).map(c => visao(E, c, hoje, hora)),
        resumo: { consultas: doDia.length - conta("cancelada"), agendadas: conta("agendada"), confirmadas: conta("confirmada"),
                  recepcao: conta("chegou"), atendidas: conta("atendida"), faltas: conta("faltou"), canceladas: conta("cancelada"),
                  livres: medicos.reduce((s, m) => s + m.livres, 0), vagas: medicos.reduce((s, m) => s + m.vagas, 0) }
      });
    }
  },
  {
    rota: "GET /api/hm/v1/consultas/indicadores",
    papeis: LEITURA,
    descricao: "Indicadores do ambulatorio: consultas de hoje, taxa de faltas em 30 dias, ocupacao da agenda em 7 dias e faturamento por convenio",
    fn: ({ E, filial, hoje }) => {
      const desde = somaDias(hoje, -DIAS_FALTAS);
      const atendidas = lista(E).filter(c => c.filial === filial && c.status === "atendida" && c.data >= desde && c.data <= hoje);
      const deHoje = lista(E).filter(c => c.filial === filial && c.data === hoje);
      const porConvenio = CONVENIOS.map(nome => {
        const cs = atendidas.filter(c => c.convenio === nome);
        return { convenio: nome, cobranca: cobrancaDe(nome), consultas: cs.length, retornosGratuitos: cs.filter(c => c.origem).length,
                 valor: arred(cs.reduce((s, c) => s + c.valor, 0)) };
      });
      return ok({
        ambulatorio: medicosDa(E, filial).length > 0,
        hoje: { data: hoje, diaUtil: diaUtil(hoje), porStatus: Object.fromEntries(STATUS.map(s => [s, deHoje.filter(c => c.status === s).length])) },
        faltas: { dias: DIAS_FALTAS, limite: LIMITE_FALTAS, minimo: MINIMO_DESFECHOS, ...faltas(E, filial, hoje) },
        ocupacao: { dias: DIAS_OCUPACAO, ...ocupacao(E, filial, hoje) },
        porMedico: medicosDa(E, filial).map(f => {
          const fx = faltas(E, filial, hoje, f.matricula), oc = ocupacao(E, filial, hoje, DIAS_OCUPACAO, f.matricula);
          return { matricula: f.matricula, nome: f.nome, especialidade: f.especialidade || "", ausenteHoje: ausencia(E, f, hoje),
                   atendidas: fx.atendidas, faltas: fx.faltas, taxaFaltas: fx.taxa, vagas: oc.vagas, marcadas: oc.marcadas, ocupacao: oc.taxa };
        }).filter(m => m.ausenteHoje !== "desligado" || m.atendidas + m.faltas > 0),
        faturamento: { dias: DIAS_FALTAS, porConvenio, titulos: atendidas.filter(c => c.titulo).length,
                       particular: arred(atendidas.filter(c => c.convenio === PARTICULAR).reduce((s, c) => s + c.valor, 0)),
                       aFaturarConvenios: arred(atendidas.filter(c => cobrancaDe(c.convenio) === "convenio").reduce((s, c) => s + c.valor, 0)) },
        pendentes: { medicoAusente: comMedicoAusente(E, filial, hoje).length, semDesfecho: semDesfecho(E, filial, hoje).length }
      });
    }
  },
  {
    rota: "POST /api/hm/v1/consultas",
    papeis: ESCRITA,
    descricao: "Marca consulta: horario livre da grade do medico, de hoje ate 60 dias, medico presente no dia, paciente sem outra consulta no horario",
    fn: ctx => {
      const { E, filial, corpo, hoje, agora } = ctx;
      // 400: pedido mal formado
      if (!ehObjeto(corpo)) return corpoInvalido();
      for (const [k, nome] of [["medico", "a matricula do medico"], ["prontuario", "o prontuario do paciente"], ["data", "a data (AAAA-MM-DD)"], ["hora", "a hora (HH:MM)"]])
        if (typeof corpo[k] !== "string" || !corpo[k].trim()) return erro(400, `Informe ${nome} (texto).`);
      for (const k of ["tipo", "convenio"]) if (corpo[k] !== undefined && typeof corpo[k] !== "string") return erro(400, `${k} deve ser texto.`);
      const medico = corpo.medico.trim(), prontuario = corpo.prontuario.trim(), data = corpo.data.trim(), hora = corpo.hora.trim();
      if (!isoValido(data)) return erro(400, "Data invalida (use AAAA-MM-DD).");
      if (!HORA.test(hora)) return erro(400, "Hora invalida (use HH:MM).");
      // 404: o médico não é desta unidade
      const f = funcionario(E, filial, medico);
      if (!f) return erro(404, `Medico ${semAcento(medico)} nao encontrado nesta unidade.`);
      // 422: a regra recusou
      if (grupoDe(E, f) !== "medico") return erro(422, `O funcionario ${f.matricula} nao eh medico: a agenda do ambulatorio eh dos medicos.`);
      const tipo = texto(corpo.tipo) || "primeira";
      if (!TIPOS.includes(tipo)) return erro(422, "Tipo deve ser primeira ou retorno.");
      if (data < hoje) return erro(422, "A data da consulta nao pode ser anterior a hoje.");
      if (data > somaDias(hoje, JANELA_DIAS)) return erro(422, `Agenda aberta so para os proximos ${JANELA_DIAS} dias.`);
      if (!diaUtil(data)) return erro(422, `Sem ambulatorio em ${data}: o atendimento eh de segunda a sexta.`);
      const aus = ausencia(E, f, data);
      if (aus) return erro(422, `O medico ${f.matricula} nao atende em ${data} (${aus}): escolha outro dia ou outro medico.`, { ausencia: aus });
      if (!horarios(E, f, data).some(h => h.hora === hora))
        return erro(422, `${hora} nao eh horario da grade do medico ${f.matricula} (${descreverGrade(gradeDe(E, f))}, a cada ${DURACAO} minutos).`);
      if (data === hoje && hora <= horaDe(agora)) return erro(422, `O horario ${hora} de hoje ja passou.`);
      const p = paciente(E, prontuario);
      if (!p) return erro(422, `Paciente ${semAcento(prontuario)} nao encontrado.`);
      // Convênio: o do cadastro do paciente; quem tem convênio pode optar por particular, o contrário não
      let convenio = p.convenio;
      if (texto(corpo.convenio)) {
        convenio = CONVENIOS.find(c => chaveBusca(c) === chaveBusca(corpo.convenio)) || "";
        if (convenio !== p.convenio && convenio !== PARTICULAR)
          return erro(422, `Convenio ${semAcento(texto(corpo.convenio))} nao aceito para este paciente: use o do cadastro (${semAcento(p.convenio)}) ou Particular.`);
      }
      if (!existe(VALOR_CONSULTA, convenio)) return erro(422, `Convenio ${semAcento(convenio)} sem valor de consulta na tabela do ambulatorio.`);

      // 409: horário ocupado ou paciente já marcado no mesmo horário (em qualquer unidade) ou com o mesmo médico no dia
      const ativas = lista(E).filter(c => c.status !== "cancelada" && c.data === data);
      const noHorario = ativas.find(c => c.filial === filial && c.medico === medico && c.hora === hora);
      if (noHorario) return erro(409, `O horario ${hora} de ${data} do medico ${medico} ja tem a consulta ${noHorario.numero}.`, { numero: noHorario.numero });
      const doPaciente = ativas.find(c => c.prontuario === p.prontuario && c.hora === hora);
      if (doPaciente) return erro(409, `Paciente ${p.prontuario} ja tem a consulta ${doPaciente.numero} nesse horario (unidade ${doPaciente.filial}).`, { numero: doPaciente.numero });
      const mesmoMedico = ativas.find(c => c.prontuario === p.prontuario && c.filial === filial && c.medico === medico);
      if (mesmoMedico) return erro(409, `Paciente ${p.prontuario} ja tem a consulta ${mesmoMedico.numero} com este medico nesse dia (${mesmoMedico.hora}).`, { numero: mesmoMedico.numero });

      // Tudo conferido: grava
      const { valor, origem } = valorDa(E, { filial, medico, prontuario: p.prontuario, data, tipo, convenio });
      const c = { filial, numero: proximo(E, "AMB", 6), data, hora, medico, prontuario: p.prontuario, convenio, tipo, status: "agendada", valor };
      if (origem) c.origem = origem;
      if (!Array.isArray(E.consultas)) E.consultas = [];
      E.consultas.push(c);
      ctx.registro = `Consulta ${c.numero} marcada: medico ${medico}, paciente ${p.prontuario}, ${data} ${hora} (${tipo}, ${semAcento(convenio)}, valor ${valor})`;
      const mensagem = tipo !== "retorno" ? "Consulta marcada."
        : origem ? `Consulta marcada. Retorno sem cobranca (consulta de origem ${origem}).`
        : `Consulta marcada. Retorno cobrado como consulta: nao ha consulta atendida com este medico nos ultimos ${RETORNO_DIAS} dias com retorno livre.`;
      return ok({ numero: c.numero, mensagem, consulta: visao(E, c, hoje, horaDe(agora)) }, 201);
    }
  },
  rotaAcao("confirmar", "Confirma a presenca do paciente (agendada -> confirmada), antes do horario e com o medico presente no dia",
    (ctx, c, hora) => {
      c.status = "confirmada";
      ctx.registro = `Consulta ${c.numero} confirmada pelo paciente`;
      return resposta(ctx.E, c, ctx.hoje, hora, "Presenca confirmada.");
    }),
  rotaAcao("chegada", "Registra a chegada do paciente (check-in), so no dia da consulta e com o medico presente",
    (ctx, c, hora) => {
      c.status = "chegou";
      c.chegada = hora;
      ctx.registro = `Consulta ${c.numero}: paciente ${c.prontuario} chegou as ${hora}`;
      return resposta(ctx.E, c, ctx.hoje, hora, `Chegada registrada as ${hora}.`);
    }),
  rotaAcao("atender", "Registra o atendimento (so depois da chegada). Particular gera titulo a receber (SE1); convenio vai para o faturamento; SUS sem cobranca",
    (ctx, c, hora) => {
      const { E, filial, hoje } = ctx;
      const p = paciente(E, c.prontuario);
      if (!p) return erro(422, `Paciente ${c.prontuario} da consulta nao encontrado.`);
      const f = funcionario(E, filial, c.medico);
      // Tudo conferido: grava (consulta + título). Se algo falhar daqui em diante, o roteador desfaz.
      c.status = "atendida";
      const t = c.convenio === PARTICULAR && c.valor > 0 ? gerarTitulo(E, c, p, f, hoje) : null;
      if (t) c.titulo = t.numero;
      const cob = cobrancaDe(c.convenio);
      ctx.registro = `Consulta ${c.numero} atendida (${semAcento(c.convenio)}, valor ${c.valor})${t ? `: titulo a receber ${t.numero}` : ""}`;
      const mensagem = t ? `Atendimento registrado. Titulo a receber ${t.numero} gerado para o paciente.`
        : c.valor === 0 && c.origem ? "Atendimento registrado. Retorno sem cobranca."
        : cob === "sus" ? "Atendimento registrado. SUS: sem cobranca do paciente (producao vai para o BPA)."
        : cob === "convenio" ? `Atendimento registrado. Valor ${c.valor} vai para o faturamento do convenio.`
        : "Atendimento registrado.";
      return resposta(E, c, hoje, hora, mensagem, {
        cobranca: cob, titulo: t ? { numero: t.numero, cliente: t.cliente, valor: t.valor, vencimento: t.vencimento } : null
      }, t ? 201 : 200); // 201 só quando nasce o título a receber
    }),
  rotaAcao("falta", "Registra a falta do paciente: no dia (depois do horario) ou depois, sem chegada registrada",
    (ctx, c, hora) => {
      c.status = "faltou";
      ctx.registro = `Consulta ${c.numero}: falta do paciente ${c.prontuario}`;
      return resposta(ctx.E, c, ctx.hoje, hora, "Falta registrada.");
    }),
  rotaAcao("cancelar", "Cancela a consulta com motivo, antes do horario (medico ausente: a qualquer hora); o horario fica livre",
    (ctx, c, hora, dados) => {
      if (dados.motivo.length > TAM_MOTIVO) return erro(422, `O motivo passa de ${TAM_MOTIVO} caracteres.`);
      Object.assign(c, { status: "cancelada", motivoCancelamento: dados.motivo, canceladaEm: ctx.hoje }); // retorno cancelado devolve o direito (origemRetorno)
      ctx.registro = `Consulta ${c.numero} cancelada: ${semAcento(dados.motivo)}`;
      return resposta(ctx.E, c, ctx.hoje, hora, "Consulta cancelada. O horario ficou livre.");
    },
    corpo => (!ehObjeto(corpo) || typeof corpo.motivo !== "string" || !corpo.motivo.trim()
      ? { erro: erro(400, "Informe o motivo do cancelamento (texto).") } : { dados: { motivo: corpo.motivo.trim() } }))
];
