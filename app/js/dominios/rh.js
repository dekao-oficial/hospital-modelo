/*
 * RH do complexo (departamento pessoal): funcionários, escala de plantão da enfermagem (12x36), férias,
 * afastamentos, saúde ocupacional (ASO e vacina), desligamento e folha de pagamento.
 *
 * Como no Protheus (conferido no dicionário de dados e no TDN: docs/04-fontes-tdn.md):
 *   - funcionário (SRA, GPEA010) é da UNIDADE (filial); função (SRJ, GPEA030) é do complexo;
 *   - programação de férias / dias de direito (SRF), férias calculadas (SRH + itens SRR, GPEM030),
 *     rescisão (SRG + itens SRR, GPEM040), afastamentos = controle de ausências (SR8, GPEA240);
 *   - folha: cálculo (GPEM020), verbas (SRV), movimento do período (SRC) e histórico (SRD);
 *     INSS e IRRF nas tabelas auxiliares S001 e S002 (RCC); títulos da folha: GPEM650 gera, GPEM670 integra com o financeiro;
 *   - escala e plantões fazem o papel dos turnos (SR6), horário padrão (SPJ) e marcações (SP8) do ponto (SIGAPON);
 *   - ASO (TMY) e exames (TM5) vêm da medicina do trabalho (SIGAMDT).
 *
 * Coleções (dono: rh; ninguém mais grava):
 *   E.funcoes       {codigo: {desc, grupo, conselho, piso, insalubridade}}                       COMPARTILHADO
 *   E.funcionarios  [{filial, matricula, nome, funcao, centroCusto, admissao, salario, jornada ("12x36"|"44h"),
 *                     plantao: {turno "D"|"N", paridade 0|1} | null, especialidade, registro,
 *                     aso: {data, validade, apto}, inaptidoes?: [{de, ate}], hepatiteB, feriasQuitadasAte, situacao, desligamento}]
 *   E.ferias        [{filial, numero, matricula, aquisitivo, inicio, fim, dias, diasDobro, bruto, inss, irrf, liquido,
 *                     pagamento, titulo, status ("programada"|"cancelada")}]
 *   E.afastamentos  [{filial, numero, matricula, tipo, inicio, fim, dias}]
 *   E.plantoes      [{filial, numero, data, turno, setor, matricula, tipo ("extra"|"troca"), substitui}]
 *   E.folhas        [{filial, competencia, fechadaEm, totais, porCC, holerites, titulos}]   folha FECHADA (foto)
 *   E.rh            {implantacao: "AAAA-MM"}   primeira competência com folha no sistema (antes: carga inicial)
 *
 * A escala não é gravada dia a dia: sai do padrão 12x36 de cada um (turno + paridade do dia), menos quem está
 * de férias, afastado ou inapto, mais as exceções (plantão extra e troca). Férias lançadas abrem buraco na
 * escala sozinhas, sem ninguém esquecer de apagar plantão.
 *
 * Valores (pisos, mínimos da escala, tabelas de INSS e IRRF, divisores) são PARÂMETROS fictícios ou de
 * referência: os de verdade vêm da convenção coletiva e das tabelas vigentes (docs/08-checklist.md).
 */
import { ok, erro, proximo, arred, texto, ehObjeto, somar, inteiro, semAcento, chaveBusca } from "../nucleo/util.js";
import { somaDias, somaMeses, diasEntre, isoValido, inicioMes, fimMes, diaSemana, idade, mesAno } from "../nucleo/datas.js";
import { validaCC, descCC, criarTituloPagar, existe } from "./cadastros.js";

export const id = "rh";

// ---------- Parâmetros ----------
// SRJ: funções. grupo = quem cobre quem na escala; piso = piso salarial FICTÍCIO; insalubridade = grau (% do salário mínimo)
const FUNCOES = {
  "0001": { desc: "Enfermeiro(a)", grupo: "enfermeiro", conselho: "COREN", piso: 4800, insalubridade: 20 },
  "0002": { desc: "Técnico(a) de enfermagem", grupo: "tecnico", conselho: "COREN", piso: 2650, insalubridade: 20 },
  "0003": { desc: "Médico(a)", grupo: "medico", conselho: "CRM", piso: 14500, insalubridade: 20 },
  "0004": { desc: "Farmacêutico(a)", grupo: "farmacia", conselho: "CRF", piso: 5200, insalubridade: 0 },
  "0005": { desc: "Fisioterapeuta", grupo: "fisioterapia", conselho: "CREFITO", piso: 4300, insalubridade: 20 },
  "0006": { desc: "Auxiliar de farmácia", grupo: "farmacia", conselho: "", piso: 2150, insalubridade: 0 },
  "0007": { desc: "Assistente administrativo(a)", grupo: "administrativo", conselho: "", piso: 2450, insalubridade: 0 },
  "0008": { desc: "Comprador(a)", grupo: "administrativo", conselho: "", piso: 3900, insalubridade: 0 },
  "0009": { desc: "Analista financeiro(a)", grupo: "administrativo", conselho: "", piso: 4600, insalubridade: 0 },
  "0010": { desc: "Técnico(a) de manutenção", grupo: "manutencao", conselho: "", piso: 3350, insalubridade: 10 },
  "0011": { desc: "Professor(a)", grupo: "docente", conselho: "", piso: 7200, insalubridade: 0 },
  "0012": { desc: "Técnico(a) de laboratório", grupo: "laboratorio", conselho: "", piso: 2950, insalubridade: 20 },
  "0013": { desc: "Analista de RH", grupo: "administrativo", conselho: "", piso: 4200, insalubridade: 0 }
};
export const GRUPOS_ESCALA = { enfermeiro: "enfermeiro(s)", tecnico: "técnico(s) de enfermagem" };

// Escala 12x36 da enfermagem: mínimo por plantão em cada setor. FICTÍCIO: o de verdade sai do dimensionamento
// de enfermagem (Resolução COFEN) e, na UTI, da norma da ANVISA. Setor fora daqui não tem escala de plantão.
export const ESCALA = {
  "01": { "120101": { enfermeiro: 1, tecnico: 3 }, "140101": { enfermeiro: 1, tecnico: 2 }, "130101": { enfermeiro: 1, tecnico: 2 } },
  "02": { "220101": { enfermeiro: 1, tecnico: 2 }, "240101": { enfermeiro: 1, tecnico: 2 }, "230101": { enfermeiro: 1, tecnico: 1 } },
  "03": { "330101": { enfermeiro: 1, tecnico: 2 } }
};
export const TURNOS = { D: { rotulo: "diurno", inicio: 7, horario: "7h às 19h" }, N: { rotulo: "noturno", inicio: 19, horario: "19h às 7h" } };
const HORAS_PLANTAO = 12;
const HORAS_NOTURNAS_PLANTAO = 8;   // 22h às 5h = 7h de relógio = 8 horas noturnas (hora noturna de 52min30s, CLT art. 73 §1)
export const INTERJORNADA = 11;     // CLT art. 66: 11 horas de descanso entre duas jornadas
export const LIMITE_EXTRAS_MES = 4; // plantões extras por pessoa no mês (fadiga): parâmetro da casa
const DIVISOR = { "12x36": 180, "44h": 220 }; // horas do mês para achar o valor da hora: parâmetro (convenção coletiva)
const ADICIONAL_NOTURNO = 0.2;      // CLT art. 73: 20% sobre a hora diurna
const ADICIONAL_HORA_EXTRA = 0.5;   // Constituição art. 7º XVI: no mínimo 50%
const FGTS = 0.08;                  // Lei 8.036 art. 15
export const PATRONAL = 0.2;        // INSS patronal (cota da empresa). Filantrópica com CEBAS não paga: decisão no checklist
const VALIDADE_ASO_MESES = 12;      // periódico anual (o PCMSO define)
const AVISO_FERIAS = 30;            // CLT art. 135: aviso de férias com 30 dias
const FERIAS_A_VENCER = 60;         // alerta: período concessivo termina em até 60 dias
const PRAZO_RESCISAO = 10;          // CLT art. 477 §6: pagamento em até 10 dias do término
const REF_PARIDADE = "2000-01-01";  // dia de referência do 12x36 (paridade 0 = dias pares desde ele)
export const TIPOS_AFASTAMENTO = { doenca: "Doença (atestado)", acidente: "Acidente de trabalho", maternidade: "Licença-maternidade" };
export const MOTIVOS_DESLIGAMENTO = { "pedido": "Pedido de demissão", "sem-justa-causa": "Dispensa sem justa causa", "justa-causa": "Dispensa por justa causa" };
const DIAS_MATERNIDADE = 120;       // CLT art. 392 (180 na Empresa Cidadã, Lei 11.770: decisão no checklist)
export const FORNECEDORES_FOLHA = { liquido: "000006", fgts: "000007", inss: "000008", irrf: "000009" };

// Tabelas de INSS (desconto do empregado, progressivo por faixa) e IRRF (mensal), por ano.
// No Protheus ficam nas tabelas auxiliares S001 (INSS) e S002 (IRRF) e mudam todo ano: conferir as vigentes (checklist).
//   2026: salário mínimo R$ 1.621 (Decreto 12.797/2025); INSS pela Portaria Interministerial MPS/MF 13/2026;
//         IRRF com o redutor da Lei 15.270/2025: até R$ 5.000 o imposto zera; de R$ 5.000,01 a R$ 7.350
//         a redução é R$ 978,62 - 0,133145 x rendimento; acima disso, sem redução.
const redutor2026 = (rendimento, imposto) =>
  rendimento <= 5000 ? Math.min(imposto, 312.89) : rendimento <= 7350 ? Math.min(imposto, Math.max(0, 978.62 - 0.133145 * rendimento)) : 0;
const FAIXAS_IRRF = [[2428.80, 0, 0], [2826.65, 0.075, 182.16], [3751.05, 0.15, 394.16], [4664.68, 0.225, 675.49], [Infinity, 0.275, 908.73]];
const TABELAS = {
  2026: {
    salarioMinimo: 1621,
    inss: [[1621.00, 0.075], [2902.84, 0.09], [4354.27, 0.12], [8475.55, 0.14]],
    irrf: { simplificado: 607.20, faixas: FAIXAS_IRRF, redutor: redutor2026 }
  },
  2025: {
    salarioMinimo: 1518,
    inss: [[1518.00, 0.075], [2793.88, 0.09], [4190.83, 0.12], [8157.41, 0.14]],
    irrf: { simplificado: 607.20, faixas: FAIXAS_IRRF }
  }
};
export const tabelaDoAno = ano => TABELAS[ano] || TABELAS[Math.max(...Object.keys(TABELAS).map(Number).filter(a => a <= ano))] || TABELAS[Math.min(...Object.keys(TABELAS).map(Number))];

// ---------- Datas e competências ----------
const competenciaDe = iso => iso.slice(0, 7);
// Setor com escala 12x36 na unidade. Object.hasOwn: "__proto__", "constructor" ou "toString" não são setor (vêm do pedido)
const temEscala = (filial, setor) => Object.hasOwn(ESCALA, filial) && Object.hasOwn(ESCALA[filial], setor);
const proximaCompetencia = c => somaMeses(c + "-01", 1).slice(0, 7);
const competenciaValida = c => typeof c === "string" && /^\d{4}-\d{2}$/.test(c) && isoValido(c + "-01");
const paridadeDe = data => ((diasEntre(REF_PARIDADE, data) % 2) + 2) % 2;

// 5º dia útil do mês (CLT art. 459 §1). Sábado conta como dia útil; domingo e feriado não (IN MTP 2/2021 art. 14, I).
// Feriados (inclusive municipais) ainda não entram: calendário de feriados no checklist.
export function quintoDiaUtil(competencia) {
  let d = competencia + "-01", n = 0;
  for (;;) {
    if (diaSemana(d) !== 0) n++;
    if (n === 5) return d;
    d = somaDias(d, 1);
  }
}
// Guias vencem no dia 20 do mês seguinte e, se não for dia útil, ANTECIPAM: FGTS (Lei 8.036 art. 15 e manual do FGTS Digital),
// INSS (Lei 8.212 art. 30 §2) e IRRF (Lei 11.196 art. 70: último dia útil do 2º decêndio). Feriados: checklist.
export function dia20(competencia) {
  let d = competencia + "-20";
  while ([0, 6].includes(diaSemana(d))) d = somaDias(d, -1);
  return d;
}

// ---------- Consultas básicas ----------
const funcao = (E, f) => (existe(E.funcoes, f.funcao) ? E.funcoes[f.funcao] : { desc: f.funcao, grupo: "", conselho: "", piso: 0, insalubridade: 0 });
export const grupoDe = (E, f) => funcao(E, f).grupo;
const quem = f => semAcento(f.nome); // nome que entra em mensagem da API e na auditoria (ASCII, como os fontes ADVPL)
const doFuncionario = (lista, f) => lista.filter(x => x.filial === f.filial && x.matricula === f.matricula);
export const funcionario = (E, filial, matricula) => E.funcionarios.find(f => f.filial === filial && f.matricula === matricula);
const feriasAtivas = (E, f) => doFuncionario(E.ferias, f).filter(x => x.status !== "cancelada");
const desligadoEm = (f, data) => !!f.desligamento && f.desligamento.data < data; // trabalha até o dia do desligamento

// Por que a pessoa NÃO trabalha nesse dia ("" = está disponível pelo contrato)
export function ausencia(E, f, data) {
  if (f.admissao > data) return "antes da admissao";
  if (desligadoEm(f, data)) return "desligado";
  if (feriasAtivas(E, f).some(x => x.inicio <= data && x.fim >= data)) return "ferias";
  if (doFuncionario(E.afastamentos, f).some(a => a.inicio <= data && a.fim >= data)) return "afastado";
  // Inapto a partir do dia do exame: antes dele a pessoa trabalhou (plantões já feitos continuam na folha e na escala)
  if (f.aso && f.aso.apto === false && f.aso.data <= data) return "inapto no ASO";
  if ((f.inaptidoes || []).some(i => i.de <= data && i.ate >= data)) return "inapto no ASO"; // inapto que já voltou
  return "";
}

// Remuneração fixa do mês: salário + insalubridade (grau x salário mínimo, CLT art. 192)
const insalubridade = (E, f, ano) => arred((tabelaDoAno(ano).salarioMinimo * funcao(E, f).insalubridade) / 100);
const remuneracao = (E, f, ano) => arred(f.salario + insalubridade(E, f, ano));

// ---------- Escala ----------
const turnoBase = (f, data) => (f.jornada === "12x36" && f.plantao && paridadeDe(data) === f.plantao.paridade ? f.plantao.turno : "");
const excecoesDo = (E, filial, data) => E.plantoes.filter(p => p.filial === filial && p.data === data);

/** Plantões que a pessoa faz no dia: o da escala (se não trocou) + extras e trocas em que entrou. */
export function turnosDe(E, f, data) {
  if (ausencia(E, f, data)) return [];
  const exc = excecoesDo(E, f.filial, data);
  const r = [];
  const base = turnoBase(f, data);
  if (base && !exc.some(p => p.tipo === "troca" && p.substitui === f.matricula && p.turno === base && p.setor === f.centroCusto))
    r.push({ turno: base, setor: f.centroCusto, tipo: "escala" });
  for (const p of exc) if (p.matricula === f.matricula) r.push({ turno: p.turno, setor: p.setor, tipo: p.tipo, numero: p.numero });
  return r;
}

/** Um plantão (setor, dia, turno): quem está, quem faltou e quantos faltam para o mínimo. */
export function plantao(E, filial, setor, data, turno) {
  const minimo = (ESCALA[filial] || {})[setor] || {};
  const exc = excecoesDo(E, filial, data).filter(p => p.turno === turno && p.setor === setor);
  const trocou = new Set(exc.filter(p => p.tipo === "troca").map(p => p.substitui));
  const presentes = [], ausentes = [];
  const pessoa = (f, extra) => ({ matricula: f.matricula, nome: f.nome, grupo: grupoDe(E, f), ...extra });
  for (const f of E.funcionarios) {
    if (f.filial !== filial || f.centroCusto !== setor || turnoBase(f, data) !== turno) continue;
    const motivo = ausencia(E, f, data);
    if (motivo === "antes da admissao") continue;
    if (motivo) ausentes.push(pessoa(f, { motivo }));
    else if (trocou.has(f.matricula)) ausentes.push(pessoa(f, { motivo: "trocou o plantao" }));
    else presentes.push(pessoa(f, { origem: "escala" }));
  }
  for (const p of exc) {
    const f = funcionario(E, filial, p.matricula);
    if (!f) continue;
    const motivo = ausencia(E, f, data);
    if (motivo) ausentes.push(pessoa(f, { motivo, origem: p.tipo, numero: p.numero }));
    else presentes.push(pessoa(f, { origem: p.tipo, numero: p.numero, substitui: p.substitui }));
  }
  const faltam = {};
  for (const g of Object.keys(GRUPOS_ESCALA)) faltam[g] = Math.max(0, (minimo[g] || 0) - presentes.filter(x => x.grupo === g).length);
  return { setor, data, turno, minimo, presentes, ausentes, faltam, descoberto: Object.values(faltam).some(n => n > 0) };
}

// Plantões descobertos da unidade num intervalo de dias (alerta e indicador)
export function descobertos(E, filial, de, dias) {
  const r = [];
  for (let i = 0; i < dias; i++) {
    const data = somaDias(de, i);
    for (const setor of Object.keys(ESCALA[filial] || {}))
      for (const turno of Object.keys(TURNOS)) {
        const p = plantao(E, filial, setor, data, turno);
        if (p.descoberto) r.push(p);
      }
  }
  return r;
}

// Intervalo em horas de um plantão, contado a partir de um dia de referência
const intervalo = (data, turno, ref) => {
  const ini = diasEntre(ref, data) * 24 + TURNOS[turno].inicio;
  return [ini, ini + HORAS_PLANTAO];
};

/**
 * Por que esta pessoa NÃO pode assumir este plantão ("" = pode). Mensagens sem acento (vão para a API).
 * Confere: contrato, férias/afastamento, ASO, já estar no plantão, interjornada de 11h e limite de extras.
 */
export function impedimento(E, f, data, turno, { extra = false } = {}) {
  const motivo = ausencia(E, f, data);
  if (motivo) return `${quem(f)} esta ${motivo === "ferias" ? "de ferias" : motivo} em ${data}.`;
  if (!f.aso || f.aso.validade < data) return `${quem(f)} esta com o ASO vencido: nao pode assumir plantao (NR-7).`;
  const [i0, i1] = intervalo(data, turno, data);
  for (const d of [-1, 0, 1]) {
    const dia = somaDias(data, d);
    for (const t of turnosDe(E, f, dia)) {
      if (dia === data && t.turno === turno) return `${quem(f)} ja esta no plantao ${TURNOS[turno].rotulo} de ${data}.`;
      const [a0, a1] = intervalo(dia, t.turno, data);
      const folga = a1 <= i0 ? i0 - a1 : a0 >= i1 ? a0 - i1 : -1;
      if (folga < INTERJORNADA)
        return `${quem(f)} trabalha no plantao ${TURNOS[t.turno].rotulo} de ${dia}: descanso de ${Math.max(0, folga)}h, a CLT (art. 66) exige ${INTERJORNADA}h entre jornadas.`;
    }
  }
  if (extra) {
    const mes = competenciaDe(data);
    const n = E.plantoes.filter(p => p.filial === f.filial && p.matricula === f.matricula && p.tipo === "extra" && competenciaDe(p.data) === mes).length;
    if (n >= LIMITE_EXTRAS_MES) return `${quem(f)} ja fez ${n} plantoes extras em ${mes} (limite da casa: ${LIMITE_EXTRAS_MES} por mes).`;
  }
  return "";
}

// Grava um plantão extra ou uma troca depois de TUDO conferido (rota e semente usam a mesma regra)
function validarPlantao(E, { filial, setor, data, turno, matricula, substitui }) {
  const f = funcionario(E, filial, matricula);
  if (!f) return [404, `Funcionario ${semAcento(matricula)} nao encontrado nesta unidade.`];
  const grupo = grupoDe(E, f);
  if (!GRUPOS_ESCALA[grupo]) return [422, `${quem(f)} nao eh da enfermagem: a escala de plantao eh de enfermeiros e tecnicos.`];
  const p = plantao(E, filial, setor, data, turno);
  if (p.presentes.some(x => x.matricula === matricula)) return [409, `${quem(f)} ja esta neste plantao.`];
  if (substitui) {
    const sai = p.presentes.find(x => x.matricula === substitui);
    if (!sai) return [422, `${semAcento(substitui)} nao esta escalado(a) neste plantao: nao ha o que trocar.`];
    if (sai.grupo !== grupo) return [422, "Troca de plantao so entre profissionais da mesma funcao (enfermeiro com enfermeiro, tecnico com tecnico)."];
  } else if (!p.faltam[grupo]) {
    return [409, `O plantao ja tem o minimo de ${semAcento(GRUPOS_ESCALA[grupo])}: plantao extra so para cobrir falta.`];
  }
  const motivo = impedimento(E, f, data, turno, { extra: !substitui });
  if (motivo) return [422, motivo];
  return [0, "", f];
}

// ---------- Férias ----------
// Períodos aquisitivos (a cada 12 meses de casa, 30 dias de direito) desde a implantação (feriasQuitadasAte).
// limite = fim do período concessivo (os 12 meses seguintes): depois dele, férias em dobro (CLT art. 137).
export function periodos(E, f, ref) {
  const r = [];
  for (let k = 0; k < 80; k++) {
    const inicio = somaMeses(f.admissao, 12 * k);
    if (inicio > ref) break;
    if (inicio < (f.feriasQuitadasAte || "")) continue;
    const fim = somaDias(somaMeses(f.admissao, 12 * (k + 1)), -1);
    const limite = somaDias(somaMeses(f.admissao, 12 * (k + 2)), -1);
    const gozos = feriasAtivas(E, f).filter(x => x.aquisitivo === inicio).sort((a, b) => a.inicio.localeCompare(b.inicio));
    const usados = somar(gozos, x => x.dias);
    r.push({ inicio, fim, limite, completo: fim < ref, direito: 30, usados, saldo: 30 - usados,
             gozos: gozos.map(x => ({ numero: x.numero, inicio: x.inicio, fim: x.fim, dias: x.dias })) });
  }
  return r;
}
const situacaoPeriodo = (p, hoje) => (!p.completo || p.saldo <= 0 ? "" : p.limite < hoje ? "vencida" : diasEntre(hoje, p.limite) <= FERIAS_A_VENCER ? "a-vencer" : "em-dia");

// ---------- Cálculo: INSS (progressivo) e IRRF ----------
export function calcInss(base, tab) {
  let r = 0, anterior = 0;
  for (const [limite, aliquota] of tab.inss) {
    if (base <= anterior) break;
    r += (Math.min(base, limite) - anterior) * aliquota;
    anterior = limite;
  }
  return arred(r);
}
export function calcIrrf(bruto, inss, tab) {
  // Base: o que for melhor para o funcionário entre as deduções legais (INSS; sem dependentes aqui) e o desconto simplificado
  const base = Math.max(0, Math.min(bruto - inss, bruto - tab.irrf.simplificado));
  const [, aliquota, deducao] = tab.irrf.faixas.find(([lim]) => base <= lim);
  let imposto = Math.max(0, base * aliquota - deducao);
  if (tab.irrf.redutor) imposto = Math.max(0, imposto - tab.irrf.redutor(bruto, imposto));
  return arred(imposto);
}

// Dias de uma lista de intervalos [inicio, fim] que caem dentro do mês
const diasNoMes = (lista, ini, fim) => somar(lista, ([a, b]) => {
  const de = a > ini ? a : ini, ate = b < fim ? b : fim;
  return de > ate ? 0 : diasEntre(de, ate) + 1;
});

// Férias: valor das férias + 1/3 (Constituição art. 7º XVII) + dobra dos dias depois do concessivo; INSS e IRRF em separado
function calcularFerias(E, f, inicio, dias, limite) {
  const fim = somaDias(inicio, dias - 1);
  const diasDobro = fim > limite ? Math.min(dias, diasEntre(limite > inicio ? limite : somaDias(inicio, -1), fim)) : 0;
  const ano = Number(inicio.slice(0, 4)), tab = tabelaDoAno(ano);
  const diaria = remuneracao(E, f, ano) / 30;
  const ferias = arred(diaria * dias), terco = arred(ferias / 3), dobra = arred(diaria * diasDobro * (4 / 3));
  const bruto = arred(ferias + terco + dobra);
  const inss = calcInss(bruto, tab), irrf = calcIrrf(bruto, inss, tab);
  return { fim, diasDobro, ferias, terco, dobra, bruto, inss, irrf, liquido: arred(bruto - inss - irrf) };
}

// ---------- Folha de pagamento (cálculo do mês; não grava nada) ----------
export function calcularFolha(E, filial, competencia) {
  const ini = competencia + "-01", fim = fimMes(ini), ano = Number(competencia.slice(0, 4));
  const tab = tabelaDoAno(ano);
  const holerites = [];
  for (const f of E.funcionarios) {
    // Quem sai no mês recebe na rescisão (saldo de salário), não na folha
    if (f.filial !== filial || f.admissao > fim || (f.desligamento && f.desligamento.data <= fim)) continue;
    const fn = funcao(E, f);
    // Mês comercial: mês inteiro = 30 dias; admitido no mês = 30 - (dia da admissão - 1)
    const dias = f.admissao > ini ? Math.max(0, 30 - (Number(f.admissao.slice(8)) - 1)) : 30;
    // Saem do salário: dias de férias (pagos no recibo de férias) e afastamento a partir do 16º dia (doença ou acidente: INSS, Lei 8.213 art. 60)
    const emFerias = diasNoMes(feriasAtivas(E, f).map(x => [x.inicio, x.fim]), ini, fim);
    const inssPaga = diasNoMes(doFuncionario(E.afastamentos, f).filter(a => a.tipo !== "maternidade" && a.dias > 15)
      .map(a => [somaDias(a.inicio, 15), a.fim]), ini, fim);
    const diasPagos = Math.max(0, dias - emFerias - inssPaga);
    const valorHora = f.salario / DIVISOR[f.jornada];
    let noturnos = 0, extras = 0;
    if (f.jornada === "12x36" || E.plantoes.some(p => p.filial === filial && p.matricula === f.matricula)) {
      for (let d = ini; d <= fim; d = somaDias(d, 1))
        for (const t of turnosDe(E, f, d)) { if (t.turno === "N") noturnos++; if (t.tipo === "extra") extras++; }
    }
    const proventos = [
      ["001", "Salario", `${diasPagos} dia(s)`, arred((f.salario / 30) * diasPagos)],
      ["002", `Adicional de insalubridade (${fn.insalubridade}%)`, `${diasPagos} dia(s)`, arred((insalubridade(E, f, ano) / 30) * diasPagos)],
      ["003", "Adicional noturno (20%)", `${noturnos} plantao(oes) x ${HORAS_NOTURNAS_PLANTAO}h`, arred(noturnos * HORAS_NOTURNAS_PLANTAO * valorHora * ADICIONAL_NOTURNO)],
      ["004", "Horas extras 50% (plantao extra)", `${extras} plantao(oes) x ${HORAS_PLANTAO}h`, arred(extras * HORAS_PLANTAO * valorHora * (1 + ADICIONAL_HORA_EXTRA))]
    ].filter(v => v[3] > 0).map(([codigo, descricao, referencia, valor]) => ({ codigo, descricao, referencia, valor }));
    const bruto = arred(somar(proventos, v => v.valor));
    const inss = calcInss(bruto, tab), irrf = calcIrrf(bruto, inss, tab);
    const descontos = [["401", "INSS", inss], ["402", "IRRF", irrf]].filter(v => v[2] > 0)
      .map(([codigo, descricao, valor]) => ({ codigo, descricao, valor }));
    const fgts = arred(bruto * FGTS), patronal = arred(bruto * PATRONAL);
    holerites.push({ matricula: f.matricula, nome: f.nome, funcao: fn.desc, centroCusto: f.centroCusto, jornada: f.jornada,
      diasPagos, diasFerias: emFerias, diasINSS: inssPaga, proventos, descontos, bruto, inss, irrf,
      liquido: arred(bruto - inss - irrf), fgts, patronal, custoEmpresa: arred(bruto + fgts + patronal) });
  }
  holerites.sort((a, b) => a.centroCusto.localeCompare(b.centroCusto) || a.nome.localeCompare(b.nome));
  const soma = k => arred(somar(holerites, h => h[k]));
  const totais = { funcionarios: holerites.length, bruto: soma("bruto"), inss: soma("inss"), irrf: soma("irrf"), liquido: soma("liquido"),
                   fgts: soma("fgts"), patronal: soma("patronal"), custoEmpresa: soma("custoEmpresa") };
  const porCC = {};
  for (const h of holerites) {
    const c = porCC[h.centroCusto] || (porCC[h.centroCusto] = { centroCusto: h.centroCusto, descricao: descCC(E, filial, h.centroCusto), funcionarios: 0, bruto: 0, custoEmpresa: 0 });
    c.funcionarios++;
    c.bruto = arred(c.bruto + h.bruto);
    c.custoEmpresa = arred(c.custoEmpresa + h.custoEmpresa);
  }
  return { competencia, tabela: { ano, salarioMinimo: tab.salarioMinimo }, totais, porCC: Object.values(porCC).sort((a, b) => b.custoEmpresa - a.custoEmpresa), holerites };
}

const folhaFechada = (E, filial, competencia) => E.folhas.find(x => x.filial === filial && x.competencia === competencia);
// Primeira competência FECHADA que o intervalo [de, ate] toca ("" = nenhuma). Admissão e férias mudam o que a folha
// fechada já calculou (dias de salário, recibo de férias, guias de INSS e IRRF): só entram com a folha daquele mês aberta.
function fechadaEntre(E, filial, de, ate) {
  for (let c = competenciaDe(de); c <= competenciaDe(ate); c = proximaCompetencia(c)) if (folhaFechada(E, filial, c)) return c;
  return "";
}

/** Folha da competência: a foto, se fechada; senão o cálculo de agora (prévia). */
export function folhaDe(E, filial, competencia) {
  const f = folhaFechada(E, filial, competencia);
  return f ? { ...structuredClone(f), status: "fechada" } : { ...calcularFolha(E, filial, competencia), status: "previa" };
}

// Custo de pessoal por centro de custo no mês (para custos e contabilidade): {cc: custoEmpresa}
export function custoPessoalPorCC(E, filial, competencia) {
  const r = {};
  for (const c of folhaDe(E, filial, competencia).porCC) r[c.centroCusto] = c.custoEmpresa;
  return r;
}

// INSS e IRRF das férias pagas no mês entram nas guias da folha do mês
const feriasPagasNo = (E, filial, competencia) =>
  E.ferias.filter(x => x.filial === filial && x.status !== "cancelada" && competenciaDe(x.pagamento) === competencia);

function fecharFolha(E, filial, competencia, emissao) {
  const calc = calcularFolha(E, filial, competencia);
  const fer = feriasPagasNo(E, filial, competencia);
  const seguinte = proximaCompetencia(competencia);
  const guias = [
    ["liquido", calc.totais.liquido, quintoDiaUtil(seguinte), `Folha de pagamento ${competencia} (liquido)`],
    ["fgts", calc.totais.fgts, dia20(seguinte), `FGTS da folha ${competencia}`],
    ["inss", arred(calc.totais.inss + calc.totais.patronal + somar(fer, x => x.inss)), dia20(seguinte), `INSS da folha ${competencia} (empregados e empresa)`],
    ["irrf", arred(calc.totais.irrf + somar(fer, x => x.irrf)), dia20(seguinte), `IRRF da folha ${competencia}`]
  ];
  const titulos = [];
  for (const [tipo, valor, vencimento, historico] of guias) {
    if (!(valor > 0)) continue;
    const t = criarTituloPagar(E, { filial, fornecedor: FORNECEDORES_FOLHA[tipo], valor, emissao, vencimento, historico, origem: `Folha ${competencia}` });
    titulos.push({ numero: t.numero, tipo, valor: t.valor, vencimento });
  }
  const foto = { filial, competencia, fechadaEm: emissao, tabela: calc.tabela, totais: calc.totais, porCC: calc.porCC, holerites: calc.holerites, titulos };
  E.folhas.push(foto);
  return foto;
}

// ---------- Rescisão (SRG/SRR, GPEM040), simplificada: valores brutos; INSS e IRRF da rescisão ficam de fora ----------
function avosAte(de, ate) {
  // meses com 15 dias ou mais de trabalho contam um avo (1/12)
  let avos = 0, m = de;
  while (m <= ate && avos < 12) {
    const proximo = somaMeses(m, 1);
    const fimTrecho = somaDias(proximo, -1) < ate ? somaDias(proximo, -1) : ate;
    if (diasEntre(m, fimTrecho) + 1 >= 15) avos++;
    m = proximo;
  }
  return avos;
}

function calcularRescisao(E, f, data, motivo) {
  const ano = Number(data.slice(0, 4));
  const remun = remuneracao(E, f, ano), dia = remun / 30;
  const verbas = [];
  const add = (descricao, referencia, valor) => { if (valor > 0) verbas.push({ descricao, referencia, valor: arred(valor) }); };
  const inicioNoMes = f.admissao > inicioMes(data) ? Number(f.admissao.slice(8)) : 1;
  const diasSaldo = Math.min(30, Number(data.slice(8))) - inicioNoMes + 1;
  add("Saldo de salario", `${diasSaldo} dia(s)`, dia * diasSaldo);
  const anos = idade(f.admissao, data);
  if (motivo === "sem-justa-causa") {
    const diasAviso = Math.min(90, 30 + 3 * anos); // Lei 12.506/2011
    add("Aviso previo indenizado", `${diasAviso} dias (30 + 3 por ano, ate 90)`, dia * diasAviso);
  }
  for (const p of periodos(E, f, data)) {
    if (p.completo && p.saldo > 0) {
      const dobra = p.limite < data;
      add(`Ferias vencidas + 1/3${dobra ? " (em dobro)" : ""}`, `${p.saldo} dia(s) do periodo ${p.inicio}`, dia * p.saldo * (4 / 3) * (dobra ? 2 : 1));
    } else if (!p.completo && motivo !== "justa-causa") {
      const avos = avosAte(p.inicio, data);
      add("Ferias proporcionais + 1/3", `${avos}/12`, (remun * avos / 12) * (4 / 3));
    }
  }
  if (motivo !== "justa-causa") {
    const inicioAno = `${data.slice(0, 4)}-01-01`;
    const avos = avosAte(f.admissao > inicioAno ? f.admissao : inicioAno, data);
    add("13o salario proporcional", `${avos}/12`, remun * avos / 12);
  }
  const bruto = arred(somar(verbas, v => v.valor));
  // Multa de 40% do FGTS (Lei 8.036 art. 18 §1): ESTIMATIVA sobre 8% da remuneração atual x meses de casa (o saldo real vem do extrato)
  const meses = Math.max(1, Math.round(diasEntre(f.admissao, data) / 30.4375));
  const multaFgts = motivo === "sem-justa-causa" ? arred(remun * FGTS * meses * 0.4) : 0;
  return { verbas, bruto, multaFgts, anosDeCasa: anos };
}

// ---------- Visões (o que sai na API) ----------
const VE_SALARIO = ["rh", "gestor"]; // LGPD: salário e holerite só para RH e Gestão

export function situacaoHoje(E, f, hoje) {
  if (desligadoEm(f, hoje)) return "desligado";
  const a = ausencia(E, f, hoje);
  return a === "ferias" ? "ferias" : a === "afastado" ? "afastado" : "ativo";
}

function visaoFuncionario(E, f, hoje, papel) {
  const fn = funcao(E, f);
  const ps = periodos(E, f, hoje).map(p => ({ ...p, situacao: situacaoPeriodo(p, hoje) }));
  const v = {
    filial: f.filial, matricula: f.matricula, nome: f.nome, funcao: f.funcao, descricaoFuncao: fn.desc, grupo: fn.grupo,
    centroCusto: f.centroCusto, descricaoCC: descCC(E, f.filial, f.centroCusto), admissao: f.admissao, jornada: f.jornada,
    plantao: f.plantao ? { ...f.plantao, rotulo: TURNOS[f.plantao.turno].rotulo } : null, especialidade: f.especialidade || "",
    registro: f.registro || "", aso: f.aso ? { ...f.aso, vencido: f.aso.validade < hoje } : null, hepatiteB: !!f.hepatiteB,
    situacao: situacaoHoje(E, f, hoje), desligamento: f.desligamento ? { data: f.desligamento.data, motivo: f.desligamento.motivo } : null,
    feriasVencidas: ps.some(p => p.situacao === "vencida"), feriasAVencer: ps.some(p => p.situacao === "a-vencer"),
    saldoFerias: somar(ps.filter(p => p.completo), p => p.saldo), anosDeCasa: idade(f.admissao, hoje)
  };
  if (VE_SALARIO.includes(papel)) v.salario = f.salario;
  return v;
}

// ---------- Semente ----------
function sorteador(seed) {
  let s = seed;
  return () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
}
const NOMES = {
  F: ["Adriana", "Beatriz", "Cecília", "Daniela", "Eduarda", "Fernanda", "Giovana", "Heloísa", "Isabela", "Juliana", "Larissa",
      "Mônica", "Natália", "Patrícia", "Renata", "Simone", "Talita", "Vanessa", "Rosana", "Luana"],
  M: ["André", "Caio", "Diego", "Eduardo", "Felipe", "Gustavo", "Henrique", "Igor", "Leandro", "Márcio", "Rafael", "Rodrigo",
      "Samuel", "Thiago", "Vinícius", "William", "Ricardo", "Murilo"]
};
const SOBRENOMES = ["Andrade", "Batista", "Cardoso", "Castro", "Correia", "Dias", "Fonseca", "Freitas", "Guimarães", "Leal", "Macedo",
  "Medeiros", "Monteiro", "Nunes", "Pacheco", "Prado", "Ramos", "Reis", "Ribeiro", "Sales", "Santana", "Soares", "Tavares", "Valente"];
// Equipe de 44 horas semanais (fora da escala 12x36): [unidade, função, CC, especialidade]
const EQUIPE_44H = [
  ["01", "0003", "140101", "Clínica médica"], ["01", "0003", "120101", "Medicina intensiva"], ["01", "0004", "150101"], ["01", "0006", "150101"],
  ["01", "0005", "120101"], ["01", "0007", "190101"], ["01", "0007", "160101"], ["01", "0008", "160101"], ["01", "0009", "190101"],
  ["01", "0010", "190101"], ["01", "0013", "190101"],
  ["02", "0003", "230101", "Pediatria"], ["02", "0003", "210101", "Obstetrícia"], ["02", "0004", "250101"], ["02", "0005", "220101"],
  ["02", "0007", "250101"], ["02", "0013", "250101"],
  ["03", "0003", "320101", "Ortopedia"], ["03", "0003", "320101", "Cardiologia"], ["03", "0003", "320101", "Endocrinologia"],
  ["03", "0003", "340101", "Nefrologia"], ["03", "0001", "340101"], ["03", "0002", "340101"], ["03", "0002", "340101"],
  ["03", "0004", "350101"], ["03", "0007", "320101"], ["03", "0010", "310101"],
  ["04", "0011", "420101", "Anatomia"], ["04", "0011", "420101", "Fisiologia"], ["04", "0011", "430101", "Clínica médica"],
  ["04", "0011", "410101", "Simulação realística"], ["04", "0011", "440101", "Farmacologia"], ["04", "0011", "420101", "Saúde coletiva"],
  ["04", "0012", "410101"], ["04", "0012", "440101"], ["04", "0007", "490101"], ["04", "0007", "490101"], ["04", "0013", "490101"]
];

export function semente(E, hoje) {
  const sorte = sorteador(8235);
  const escolhe = lista => lista[Math.floor(sorte() * lista.length)];
  E.funcoes = structuredClone(FUNCOES);
  E.funcionarios = [];
  E.ferias = [];
  E.afastamentos = [];
  E.plantoes = [];
  E.folhas = [];
  const anterior = competenciaDe(somaMeses(inicioMes(hoje), -1));
  E.rh = { implantacao: anterior };
  const usados = new Set();

  const novo = (filial, cod, centroCusto, extra = {}) => {
    const sexo = sorte() < 0.62 ? "F" : "M";
    let nome;
    do nome = `${escolhe(NOMES[sexo])} ${escolhe(SOBRENOMES)} ${escolhe(SOBRENOMES)}`; while (usados.has(nome) || nome.split(" ")[1] === nome.split(" ")[2]);
    usados.add(nome);
    const fn = FUNCOES[cod];
    const meses = extra.meses ?? 5 + Math.floor(sorte() * 140);
    const admissao = somaDias(somaMeses(hoje, -meses), -Math.floor(sorte() * 27));
    const salario = arred(fn.piso * (1 + Math.min(0.3, Math.floor(meses / 12) * 0.03) + Math.floor(sorte() * 4) * 0.01));
    const aso = somaDias(hoje, -(5 + Math.floor(sorte() * 330)));
    const f = { filial, matricula: proximo(E, "SRA", 6), nome, funcao: cod, centroCusto, admissao, salario,
                jornada: extra.plantao ? "12x36" : "44h", plantao: extra.plantao || null, especialidade: extra.especialidade || "",
                registro: fn.conselho ? `${fn.conselho} ${String(100000 + Math.floor(sorte() * 899999))}` : "",
                aso: { data: aso, validade: somaMeses(aso, VALIDADE_ASO_MESES), apto: true }, hepatiteB: true,
                feriasQuitadasAte: "", situacao: "ativo", desligamento: null };
    // Implantação: férias dos períodos já completos estão quitadas (carga inicial); 1 em cada 4 tem o último período pendente
    const ps = periodos(E, f, hoje);
    const completos = ps.filter(p => p.completo);
    const emCurso = ps.find(p => !p.completo);
    f.feriasQuitadasAte = extra.vencida && completos.length >= 2 ? completos[completos.length - 2].inicio
      : (E.funcionarios.length % 4 === 1 || extra.pendente) && completos.length ? completos[completos.length - 1].inicio
      : emCurso ? emCurso.inicio : f.admissao;
    E.funcionarios.push(f);
    return f;
  };

  // Escala 12x36: para cada setor, turno e paridade, o mínimo de enfermeiros e técnicos
  for (const [filial, setores] of Object.entries(ESCALA))
    for (const [setor, minimo] of Object.entries(setores))
      for (const turno of ["D", "N"])
        for (const paridade of [0, 1])
          for (const [grupo, n] of Object.entries(minimo))
            for (let i = 0; i < n; i++) novo(filial, grupo === "enfermeiro" ? "0001" : "0002", setor, { plantao: { turno, paridade } });
  // Equipe de 44 horas; o primeiro administrativo de cada hospital está com férias vencidas
  const vencidaEm = new Set();
  for (const [filial, cod, cc, especialidade] of EQUIPE_44H) {
    const vencida = cod === "0007" && filial !== "04" && !vencidaEm.has(filial);
    if (vencida) vencidaEm.add(filial);
    novo(filial, cod, cc, { especialidade, ...(vencida ? { vencida: true, meses: 30 + Math.floor(sorte() * 20) } : {}) });
  }

  // Situações da semente, sempre relativas a hoje (a demonstração fica igual em qualquer dia)
  const acha = (filial, setor, turno, grupo, outra = 0) => E.funcionarios.filter(f => f.filial === filial && f.centroCusto === setor &&
    f.plantao && f.plantao.turno === turno && grupoDe(E, f) === grupo)[outra];
  // 01: técnico da UTI (noturno) afastado por doença: abre buraco na escala de hoje ou de amanhã
  const tecUti = acha("01", "120101", "N", "tecnico");
  E.afastamentos.push({ filial: "01", numero: proximo(E, "SR8", 6), matricula: tecUti.matricula, tipo: "doenca",
                        inicio: somaDias(hoje, -1), fim: somaDias(hoje, 3), dias: 5 });
  // 03: técnica da hemodiálise afastada há 20 dias (30 dias de atestado): do 16º dia em diante, INSS
  const hemo = E.funcionarios.find(f => f.filial === "03" && f.centroCusto === "340101" && f.funcao === "0002");
  E.afastamentos.push({ filial: "03", numero: proximo(E, "SR8", 6), matricula: hemo.matricula, tipo: "doenca",
                        inicio: somaDias(hoje, -20), fim: somaDias(hoje, 9), dias: 30 });
  // 02: um técnico com ASO vencido; 01: um técnico sem a vacina de hepatite B registrada
  const asoVencido = acha("02", "240101", "D", "tecnico");
  asoVencido.aso = { data: somaDias(hoje, -400), validade: somaMeses(somaDias(hoje, -400), VALIDADE_ASO_MESES), apto: true };
  acha("01", "140101", "N", "tecnico").hepatiteB = false;

  // Férias: 01 técnico da Clínica Médica (diurno) em gozo; 02 enfermeira da UTI neonatal com férias programadas
  const programar = (f, inicio, dias, pago) => {
    const p = periodos(E, f, hoje).find(x => x.completo && x.saldo >= dias);
    const c = calcularFerias(E, f, inicio, dias, p.limite);
    const pagamento = somaDias(inicio, -2);
    const t = criarTituloPagar(E, { filial: f.filial, fornecedor: FORNECEDORES_FOLHA.liquido, valor: c.liquido, emissao: somaDias(pagamento, -3),
      vencimento: pagamento, historico: `Ferias de ${f.nome} (${dias} dias a partir de ${inicio})`, origem: "Ferias" });
    if (pago) { t.baixas.push({ sequencia: "01", data: pagamento, valor: t.valor, juros: 0, desconto: 0, abatimento: t.valor }); t.saldo = 0; }
    E.ferias.push({ filial: f.filial, numero: proximo(E, "SRH", 6), matricula: f.matricula, aquisitivo: p.inicio, inicio, fim: c.fim, dias,
                    diasDobro: c.diasDobro, bruto: c.bruto, inss: c.inss, irrf: c.irrf, liquido: c.liquido, pagamento, titulo: t.numero, status: "programada" });
  };
  const emFerias = acha("01", "140101", "D", "tecnico");
  emFerias.admissao = somaMeses(hoje, -40);
  emFerias.feriasQuitadasAte = periodos(E, { ...emFerias, feriasQuitadasAte: "" }, hoje).filter(p => p.completo).slice(-1)[0].inicio;
  programar(emFerias, somaDias(hoje, -8), 20, true);
  const enfUtin = acha("02", "220101", "D", "enfermeiro");
  enfUtin.admissao = somaMeses(hoje, -27);
  enfUtin.feriasQuitadasAte = periodos(E, { ...enfUtin, feriasQuitadasAte: "" }, hoje).filter(p => p.completo).slice(-1)[0].inicio;
  programar(enfUtin, somaDias(hoje, 34), 30, false);

  // Folha da competência anterior fechada (com as guias no financeiro); o que já venceu está pago
  for (const filial of Object.keys(E.filiais)) {
    const foto = fecharFolha(E, filial, anterior, fimMes(anterior + "-01"));
    for (const tt of foto.titulos) {
      const t = E.se2.find(x => x.numero === tt.numero);
      if (t.vencimento < hoje) { t.baixas.push({ sequencia: "01", data: t.vencimento, valor: t.valor, juros: 0, desconto: 0, abatimento: t.valor }); t.saldo = 0; }
    }
  }

  // Plantões extras já lançados cobrindo as férias do técnico da Clínica Médica nos próximos dias
  for (let d = 0; d <= 4; d++) {
    const data = somaDias(hoje, d);
    const p = plantao(E, "01", "140101", data, "D");
    if (!p.faltam.tecnico) continue;
    const cand = E.funcionarios.find(f => f.filial === "01" && grupoDe(E, f) === "tecnico" &&
      validarPlantao(E, { filial: "01", setor: "140101", data, turno: "D", matricula: f.matricula })[0] === 0);
    if (cand) E.plantoes.push({ filial: "01", numero: proximo(E, "PLT", 6), data, turno: "D", setor: "140101", matricula: cand.matricula, tipo: "extra", substitui: "" });
  }
}

// ---------- Alertas e indicadores ----------
const rotuloPlantao = (E, filial, p, hoje) =>
  `${descCC(E, filial, p.setor)}: plantao ${TURNOS[p.turno].rotulo} de ${p.data === hoje ? "hoje" : "amanha"} sem ` +
  Object.entries(p.faltam).filter(([, n]) => n).map(([g, n]) => `${n} ${GRUPOS_ESCALA[g]}`).join(" e ");

export function alertas(E, filial, hoje) {
  const r = [];
  for (const p of descobertos(E, filial, hoje, 2))
    r.push({ tom: p.data === hoje ? "critico" : "atencao", modulo: "Escala", link: `#/escala/${p.setor}`,
             texto: rotuloPlantao(E, filial, p, hoje).replace("plantao", "plantão").replace("amanha", "amanhã") });
  const daUnidade = E.funcionarios.filter(f => f.filial === filial && !desligadoEm(f, hoje));
  const comFerias = s => daUnidade.filter(f => periodos(E, f, hoje).some(p => situacaoPeriodo(p, hoje) === s));
  const vencidas = comFerias("vencida"), aVencer = comFerias("a-vencer");
  if (vencidas.length) r.push({ tom: "critico", modulo: "RH", link: "#/rh/ferias",
    texto: `${vencidas.length} funcionário(s) com férias vencidas: o período concessivo acabou (pagamento em dobro, CLT art. 137)` });
  if (aVencer.length) r.push({ tom: "atencao", modulo: "RH", link: "#/rh/ferias",
    texto: `${aVencer.length} funcionário(s) com férias a vencer em até ${FERIAS_A_VENCER} dias: programe antes do fim do período concessivo` });
  const asoVencido = daUnidade.filter(f => !f.aso || f.aso.validade < hoje);
  if (asoVencido.length) r.push({ tom: "atencao", modulo: "RH", link: "#/rh/saude",
    texto: `${asoVencido.length} funcionário(s) com ASO vencido (exame periódico, NR-7)` });
  const semVacina = daUnidade.filter(f => !f.hepatiteB && ["enfermeiro", "tecnico", "medico", "fisioterapia", "laboratorio"].includes(grupoDe(E, f)));
  if (semVacina.length) r.push({ tom: "atencao", modulo: "RH", link: "#/rh/saude",
    texto: `${semVacina.length} profissional(is) de saúde sem a vacina de hepatite B registrada (NR-32)` });
  const anterior = competenciaDe(somaMeses(inicioMes(hoje), -1));
  if (anterior >= E.rh.implantacao && !folhaFechada(E, filial, anterior) && E.funcionarios.some(f => f.filial === filial))
    r.push({ tom: "atencao", modulo: "Folha", link: "#/folha", texto: `Folha de ${mesAno(anterior)} ainda aberta: feche para gerar as guias e o líquido no financeiro` });
  return r;
}

export function indicadores(E, filial, hoje) {
  const daUnidade = E.funcionarios.filter(f => f.filial === filial && f.admissao <= hoje && !desligadoEm(f, hoje));
  if (!daUnidade.length) return [];
  const sit = daUnidade.map(f => situacaoHoje(E, f, hoje));
  const ferias = sit.filter(s => s === "ferias").length, afastados = sit.filter(s => s === "afastado").length;
  const r = [{ rotulo: "Funcionários ativos", valor: daUnidade.length, link: "#/rh/quadro", detalhe: `${ferias} em férias · ${afastados} afastado(s)` }];
  if (ESCALA[filial]) {
    const n = descobertos(E, filial, hoje, 7).length;
    r.push({ rotulo: "Plantões descobertos (7 dias)", valor: n, tom: n ? "atencao" : "ok", link: "#/escala" });
  }
  r.push({ rotulo: "Custo de pessoal do mês", valor: folhaDe(E, filial, competenciaDe(hoje)).totais.custoEmpresa, formato: "moeda",
           destaque: true, link: "#/folha", detalhe: "salários, adicionais e encargos" });
  return r;
}

// Busca global: funcionários por nome (sem acento: "cecilia" acha "Cecília") ou matrícula ("85" = "000085")
export function buscar(E, filial, q, papel) {
  if (!["rh", "assistencial", "gestor"].includes(papel)) return [];
  const s = chaveBusca(q), mat = /^\d{1,6}$/.test(q) ? q.padStart(6, "0") : q;
  return E.funcionarios.filter(f => f.filial === filial && (f.matricula === mat || chaveBusca(f.nome).includes(s))).slice(0, 8)
    .map(f => ({ tipo: "Funcionário", titulo: f.nome, detalhe: `${f.matricula} · ${funcao(E, f).desc} · ${descCC(E, filial, f.centroCusto)}`,
                 link: `#/rh/ficha/${f.matricula}` }));
}

// ---------- Rotas ----------
const LER = ["rh", "assistencial"];
const centavos = v => arred(v) === v;
const corpoInvalido = () => erro(400, "Corpo da requisicao nao eh um JSON valido.");

export const rotas = [
  {
    rota: "GET /api/hm/v1/rh/parametros",
    papeis: ["rh", "assistencial", "financeiro"],
    descricao: "Parametros do RH: funcoes (SRJ), escala minima por setor, turnos, tabelas de INSS e IRRF do ano e regras da casa",
    fn: ({ E, filial, hoje }) => {
      const tab = tabelaDoAno(Number(hoje.slice(0, 4)));
      return ok({
        funcoes: E.funcoes, gruposEscala: GRUPOS_ESCALA, turnos: TURNOS, tiposAfastamento: TIPOS_AFASTAMENTO, motivosDesligamento: MOTIVOS_DESLIGAMENTO,
        escala: Object.entries(ESCALA[filial] || {}).map(([setor, minimo]) => ({ setor, descricao: descCC(E, filial, setor), minimo })),
        tabela: { ano: Number(hoje.slice(0, 4)), salarioMinimo: tab.salarioMinimo, inss: tab.inss,
                  irrf: { simplificado: tab.irrf.simplificado, faixas: tab.irrf.faixas.map(([lim, a, d]) => [lim === Infinity ? null : lim, a, d]), redutor: !!tab.irrf.redutor } },
        regras: { interjornada: INTERJORNADA, limiteExtrasMes: LIMITE_EXTRAS_MES, divisor: DIVISOR, adicionalNoturno: ADICIONAL_NOTURNO,
                  adicionalHoraExtra: ADICIONAL_HORA_EXTRA, fgts: FGTS, patronal: PATRONAL, validadeAsoMeses: VALIDADE_ASO_MESES,
                  avisoFerias: AVISO_FERIAS, prazoRescisao: PRAZO_RESCISAO, diasMaternidade: DIAS_MATERNIDADE },
        implantacao: E.rh.implantacao
      });
    }
  },
  {
    rota: "GET /api/hm/v1/funcionarios",
    papeis: LER,
    descricao: "Quadro de pessoal da unidade (SRA): filtros setor, situacao (ativo, ferias, afastado, desligado, todos) e busca por nome",
    fn: ({ E, filial, query, hoje, papel }) => {
      const setor = texto(query.setor), situacao = texto(query.situacao) || "ativos", q = chaveBusca(query.q);
      if (!["ativos", "ativo", "ferias", "afastado", "desligado", "todos"].includes(situacao))
        return erro(400, "Parametro situacao deve ser ativos, ativo, ferias, afastado, desligado ou todos.");
      const todos = E.funcionarios.filter(f => f.filial === filial).map(f => visaoFuncionario(E, f, hoje, papel));
      const lista = todos.filter(v => (!setor || v.centroCusto === setor) && (!q || chaveBusca(v.nome).includes(q) || v.matricula === q) &&
        (situacao === "todos" || (situacao === "ativos" ? v.situacao !== "desligado" : v.situacao === situacao)))
        .sort((a, b) => a.descricaoCC.localeCompare(b.descricaoCC) || a.nome.localeCompare(b.nome));
      const conta = s => todos.filter(v => v.situacao === s).length;
      const setores = [...new Set(todos.map(v => v.centroCusto))].map(c => ({ centroCusto: c, descricao: descCC(E, filial, c) }))
        .sort((a, b) => a.descricao.localeCompare(b.descricao));
      return ok({ funcionarios: lista, setores, totais: { ativos: conta("ativo") + conta("ferias") + conta("afastado"), ativo: conta("ativo"),
        ferias: conta("ferias"), afastado: conta("afastado"), desligado: conta("desligado") } });
    }
  },
  {
    rota: "GET /api/hm/v1/funcionarios/:matricula",
    papeis: LER,
    descricao: "Ficha do funcionario: dados, periodos de ferias com saldo, ferias, afastamentos, ASO e proximos plantoes",
    fn: ({ E, filial, params, hoje, papel }) => {
      const f = funcionario(E, filial, params.matricula);
      if (!f) return erro(404, `Funcionario ${semAcento(params.matricula)} nao encontrado nesta unidade.`);
      const proximos = [];
      for (let i = 0; i < 14; i++) {
        const data = somaDias(hoje, i);
        for (const t of turnosDe(E, f, data)) proximos.push({ data, ...t, rotulo: TURNOS[t.turno].rotulo, descricaoSetor: descCC(E, filial, t.setor) });
      }
      const v = visaoFuncionario(E, f, hoje, papel);
      v.periodos = periodos(E, f, hoje).map(p => ({ ...p, situacao: situacaoPeriodo(p, hoje) }));
      v.ferias = doFuncionario(E.ferias, f).map(x => ({ ...x })).sort((a, b) => b.inicio.localeCompare(a.inicio));
      if (!VE_SALARIO.includes(papel)) for (const x of v.ferias) for (const k of ["bruto", "inss", "irrf", "liquido"]) delete x[k];
      v.afastamentos = doFuncionario(E.afastamentos, f).map(a => ({ ...a, descricaoTipo: TIPOS_AFASTAMENTO[a.tipo] }))
        .sort((a, b) => b.inicio.localeCompare(a.inicio));
      v.proximosPlantoes = proximos;
      if (f.desligamento && VE_SALARIO.includes(papel)) v.desligamento = structuredClone(f.desligamento);
      return ok(v);
    }
  },
  {
    rota: "POST /api/hm/v1/funcionarios",
    papeis: ["rh"],
    descricao: "Admissao (GPEA010): matricula automatica, funcao, setor validado por U_HMVLDCC, piso salarial, conselho e ASO admissional",
    fn: ctx => {
      const { E, filial, corpo, hoje, papel } = ctx;
      if (!ehObjeto(corpo)) return corpoInvalido();
      for (const k of ["nome", "funcao", "centroCusto", "admissao", "jornada", "asoAdmissional"])
        if (typeof corpo[k] !== "string" || !corpo[k].trim()) return erro(400, `Informe ${k} (texto).`);
      if (typeof corpo.salario !== "number" || !Number.isFinite(corpo.salario)) return erro(400, "Informe o salario (numero).");
      for (const k of ["turno", "primeiroPlantao", "registro", "especialidade"])
        if (corpo[k] !== undefined && typeof corpo[k] !== "string") return erro(400, `${k} deve ser texto.`);
      if (corpo.hepatiteB !== undefined && typeof corpo.hepatiteB !== "boolean") return erro(400, "hepatiteB deve ser true ou false.");
      const nome = corpo.nome.trim().replace(/\s+/g, " "), cod = corpo.funcao.trim(), cc = corpo.centroCusto.trim();
      const admissao = corpo.admissao.trim(), jornada = corpo.jornada.trim(), aso = corpo.asoAdmissional.trim(), salario = corpo.salario;
      if (nome.length < 5 || nome.length > 60 || !nome.includes(" ")) return erro(422, "Informe o nome completo (5 a 60 caracteres).");
      if (!existe(E.funcoes, cod)) return erro(422, `Funcao ${semAcento(cod)} nao existe.`);
      const fn = E.funcoes[cod];
      const erroCC = validaCC(E, filial, cc);
      if (erroCC) return erro(422, erroCC);
      if (!isoValido(admissao)) return erro(422, "Data de admissao invalida (use AAAA-MM-DD).");
      if (admissao < somaDias(hoje, -30) || admissao > somaDias(hoje, 60)) return erro(422, "Admissao fora da janela: de 30 dias atras ate 60 dias a frente.");
      if (!(salario > 0) || !centavos(salario) || salario > 100000) return erro(422, "Salario invalido (maior que zero, ate 2 casas).");
      if (salario < fn.piso) return erro(422, `Salario abaixo do piso da funcao ${semAcento(fn.desc)} (${fn.piso}).`);
      if (!Object.hasOwn(DIVISOR, jornada)) return erro(422, "Jornada deve ser 12x36 ou 44h.");
      const registro = texto(corpo.registro).replace(/\s+/g, " ");
      if (fn.conselho && registro.length < 4) return erro(422, `A funcao exige registro no ${fn.conselho}: informe o numero.`);
      if (registro.length > 30) return erro(422, "Registro no conselho passa de 30 caracteres.");
      if (!isoValido(aso) || aso > admissao) return erro(422, "Informe o ASO admissional (data ate o dia da admissao): sem ele nao ha admissao (NR-7).");
      if (aso < somaDias(admissao, -90)) return erro(422, "ASO admissional com mais de 90 dias: faca um exame novo.");
      let plantaoF = null;
      if (jornada === "12x36") {
        if (!GRUPOS_ESCALA[fn.grupo]) return erro(422, "Jornada 12x36 so para enfermeiros e tecnicos de enfermagem (escala de plantao).");
        if (!temEscala(filial, cc)) return erro(422, `O setor ${cc} nao tem escala 12x36 nesta unidade.`);
        const turno = texto(corpo.turno), primeiro = texto(corpo.primeiroPlantao);
        if (!Object.hasOwn(TURNOS, turno)) return erro(422, "Informe o turno do plantao: D (diurno) ou N (noturno).");
        if (!isoValido(primeiro) || primeiro < admissao || primeiro > somaDias(admissao, 1))
          return erro(422, "Informe o primeiro plantao: no dia da admissao ou no dia seguinte.");
        plantaoF = { turno, paridade: paridadeDe(primeiro) };
      }
      const especialidade = texto(corpo.especialidade);
      if (especialidade.length > 40) return erro(422, "Especialidade passa de 40 caracteres.");
      // Folha do mês da admissão já fechada: os dias desde a admissão não seriam pagos em folha nenhuma
      const fechada = fechadaEntre(E, filial, admissao, admissao);
      if (fechada) return erro(409, `A folha de ${fechada} ja esta fechada: reabra a folha para admitir com data nesse mes.`);
      const f = { filial, matricula: proximo(E, "SRA", 6), nome, funcao: cod, centroCusto: cc, admissao, salario, jornada, plantao: plantaoF,
                  especialidade, registro, aso: { data: aso, validade: somaMeses(aso, VALIDADE_ASO_MESES), apto: true },
                  hepatiteB: corpo.hepatiteB === true, feriasQuitadasAte: "", situacao: "ativo", desligamento: null };
      E.funcionarios.push(f);
      ctx.registro = `Admissao de ${semAcento(nome)} (matricula ${f.matricula}, ${semAcento(fn.desc)}, CC ${cc})`;
      const avisos = [];
      if (!f.hepatiteB && ["enfermeiro", "tecnico", "medico", "fisioterapia", "laboratorio"].includes(fn.grupo))
        avisos.push("Vacina de hepatite B nao registrada: a NR-32 exige para quem trabalha com risco biologico.");
      return ok({ matricula: f.matricula, mensagem: "Funcionario admitido.", avisos, funcionario: visaoFuncionario(E, f, hoje, papel) }, 201);
    }
  },
  {
    rota: "POST /api/hm/v1/funcionarios/:matricula/ferias",
    papeis: ["rh"],
    descricao: "Programa ferias (CLT 134 a 145): periodo mais antigo com saldo, ate 3 periodos (um com 14+ dias), terco, dobra e titulo a pagar",
    fn: ctx => {
      const { E, filial, corpo, params, hoje } = ctx;
      if (!ehObjeto(corpo)) return corpoInvalido();
      if (typeof corpo.inicio !== "string" || !corpo.inicio.trim()) return erro(400, "Informe o inicio (AAAA-MM-DD).");
      if (!Number.isInteger(corpo.dias)) return erro(400, "Informe os dias (numero inteiro).");
      const f = funcionario(E, filial, params.matricula);
      if (!f) return erro(404, `Funcionario ${semAcento(params.matricula)} nao encontrado nesta unidade.`);
      const inicio = corpo.inicio.trim(), dias = corpo.dias;
      if (f.desligamento) return erro(409, `${quem(f)} esta desligado(a): ferias vencidas e proporcionais vao na rescisao.`);
      if (!isoValido(inicio)) return erro(422, "Data de inicio invalida (use AAAA-MM-DD).");
      if (inicio < hoje) return erro(422, "As ferias nao podem comecar no passado.");
      if (inicio > somaDias(hoje, 365)) return erro(422, "Programe ferias com no maximo 1 ano de antecedencia.");
      if (!inteiro(dias, 5, 30)) return erro(422, "Cada periodo de ferias tem de 5 a 30 dias (CLT art. 134 par. 1).");
      // Repouso semanal de quem faz 44h = domingo: não pode começar na sexta nem no sábado (CLT art. 134 par. 3; feriados: checklist)
      if (f.jornada === "44h" && [5, 6].includes(diaSemana(inicio)))
        return erro(422, "Ferias nao podem comecar nos 2 dias antes do repouso semanal (sexta ou sabado), CLT art. 134 par. 3.");
      const p = periodos(E, f, inicio).find(x => x.completo && x.saldo > 0 && x.fim < inicio);
      if (!p) return erro(422, `${quem(f)} nao tem periodo aquisitivo completo com saldo: ferias so depois de 12 meses de casa.`);
      if (dias > p.saldo) return erro(422, `O periodo ${p.inicio} a ${p.fim} tem ${p.saldo} dia(s) de saldo.`);
      if (p.gozos.length >= 3) return erro(422, "Este periodo aquisitivo ja foi dividido em 3 partes (maximo da CLT).");
      const resto = p.saldo - dias;
      if (p.gozos.length === 2 && resto > 0) return erro(422, `Terceira parte: precisa usar o saldo todo (${p.saldo} dias).`);
      if (resto > 0 && resto < 5) return erro(422, `Sobrariam ${resto} dia(s): cada parte das ferias tem no minimo 5 dias.`);
      if (!p.gozos.some(g => g.dias >= 14) && dias < 14 && resto < 14)
        return erro(422, "Uma das partes das ferias precisa ter pelo menos 14 dias (CLT art. 134 par. 1).");
      const fim = somaDias(inicio, dias - 1);
      const choque = feriasAtivas(E, f).find(x => x.inicio <= fim && x.fim >= inicio);
      if (choque) return erro(409, `Ja ha ferias de ${choque.inicio} a ${choque.fim} nesse intervalo.`);
      const afast = doFuncionario(E.afastamentos, f).find(a => a.inicio <= fim && a.fim >= inicio);
      if (afast) return erro(409, `${quem(f)} esta afastado(a) de ${afast.inicio} a ${afast.fim}: ajuste as datas.`);

      const c = calcularFerias(E, f, inicio, dias, p.limite);
      const pagamento = somaDias(inicio, -2) < hoje ? hoje : somaDias(inicio, -2); // CLT art. 145: até 2 dias antes
      // Folha fechada no pagamento ou no gozo: ela já pagou esses dias como salário e já gerou as guias sem este INSS/IRRF
      const fechada = fechadaEntre(E, filial, pagamento, fim);
      if (fechada) return erro(409, `A folha de ${fechada} ja esta fechada: reabra a folha para programar ferias pagas ou gozadas nesse mes.`);
      const descobre = [];
      for (let d = inicio; d <= fim; d = somaDias(d, 1)) for (const t of turnosDe(E, f, d)) descobre.push({ data: d, turno: t.turno, setor: t.setor });
      const t = criarTituloPagar(E, { filial, fornecedor: FORNECEDORES_FOLHA.liquido, valor: c.liquido, emissao: hoje, vencimento: pagamento,
        historico: `Ferias de ${f.nome} (${dias} dias a partir de ${inicio})`, origem: "Ferias" });
      const x = { filial, numero: proximo(E, "SRH", 6), matricula: f.matricula, aquisitivo: p.inicio, inicio, fim, dias, diasDobro: c.diasDobro,
                  bruto: c.bruto, inss: c.inss, irrf: c.irrf, liquido: c.liquido, pagamento, titulo: t.numero, status: "programada" };
      E.ferias.push(x);
      const avisos = [];
      if (diasEntre(hoje, inicio) < AVISO_FERIAS) avisos.push(`Aviso com menos de ${AVISO_FERIAS} dias de antecedencia (CLT art. 135): confirme com o funcionario por escrito.`);
      if (pagamento > somaDias(inicio, -2)) avisos.push("Pagamento fora do prazo de 2 dias antes do inicio (CLT art. 145).");
      if (c.diasDobro) avisos.push(`${c.diasDobro} dia(s) depois do fim do periodo concessivo (${p.limite}): pagos em dobro (CLT art. 137).`);
      if (descobre.length) avisos.push(`${descobre.length} plantao(oes) de ${quem(f)} ficam descobertos: cubra na tela Escala.`);
      ctx.registro = `Ferias ${x.numero} de ${quem(f)}: ${dias} dias a partir de ${inicio}, titulo a pagar ${t.numero}`;
      return ok({ numero: x.numero, mensagem: "Ferias programadas. Titulo a pagar gerado.", avisos, ferias: { ...x, ferias: c.ferias, terco: c.terco, dobra: c.dobra },
                  periodo: { inicio: p.inicio, fim: p.fim, limite: p.limite, saldoDepois: resto }, plantoesDescobertos: descobre }, 201);
    }
  },
  {
    rota: "POST /api/hm/v1/ferias/:numero/cancelar",
    papeis: ["rh"],
    descricao: "Cancela ferias que ainda nao comecaram; o titulo a pagar sem baixa eh excluido (FINA050)",
    fn: ctx => {
      const { E, filial, params, hoje } = ctx;
      const x = E.ferias.find(y => y.filial === filial && y.numero === params.numero);
      if (!x) return erro(404, `Ferias ${semAcento(params.numero)} nao encontradas nesta unidade.`);
      if (x.status === "cancelada") return erro(409, `As ferias ${x.numero} ja foram canceladas.`);
      if (x.inicio <= hoje) return erro(409, `As ferias ${x.numero} ja comecaram em ${x.inicio}: nao da para cancelar.`);
      const t = E.se2.find(y => y.filial === filial && y.numero === x.titulo);
      if (t && t.baixas.length) return erro(409, `O titulo ${t.numero} das ferias ja foi pago: estorne a baixa no financeiro antes.`);
      // A folha fechada já descontou estes dias do salário e pôs o INSS/IRRF das férias nas guias
      const fechada = fechadaEntre(E, filial, x.pagamento, x.fim);
      if (fechada) return erro(409, `A folha de ${fechada} ja esta fechada com estas ferias: reabra a folha para cancelar.`);
      if (t) E.se2.splice(E.se2.indexOf(t), 1);
      x.status = "cancelada";
      ctx.registro = `Ferias ${x.numero} canceladas (titulo ${x.titulo} excluido)`;
      return ok({ numero: x.numero, mensagem: "Ferias canceladas. O titulo a pagar foi excluido; os plantoes voltam para a escala." });
    }
  },
  {
    rota: "GET /api/hm/v1/ferias",
    papeis: ["rh"],
    descricao: "Painel de ferias: periodos com saldo (vencidas, a vencer, em dia) e ferias programadas ou em gozo",
    fn: ({ E, filial, hoje }) => {
      const pendentes = [], programadas = [];
      for (const f of E.funcionarios.filter(y => y.filial === filial && !desligadoEm(y, hoje))) {
        for (const p of periodos(E, f, hoje)) {
          const s = situacaoPeriodo(p, hoje);
          if (s) pendentes.push({ matricula: f.matricula, nome: f.nome, descricaoCC: descCC(E, filial, f.centroCusto), jornada: f.jornada,
                                  inicio: p.inicio, fim: p.fim, limite: p.limite, saldo: p.saldo, partes: p.gozos.length, situacao: s,
                                  diasParaVencer: diasEntre(hoje, p.limite) });
        }
        for (const x of feriasAtivas(E, f).filter(y => y.fim >= hoje))
          programadas.push({ numero: x.numero, matricula: f.matricula, nome: f.nome, descricaoCC: descCC(E, filial, f.centroCusto), inicio: x.inicio,
                             fim: x.fim, dias: x.dias, liquido: x.liquido, pagamento: x.pagamento, titulo: x.titulo, emGozo: x.inicio <= hoje });
      }
      const ordem = { vencida: 0, "a-vencer": 1, "em-dia": 2 };
      pendentes.sort((a, b) => ordem[a.situacao] - ordem[b.situacao] || a.limite.localeCompare(b.limite));
      programadas.sort((a, b) => a.inicio.localeCompare(b.inicio));
      return ok({ pendentes, programadas, totais: { vencidas: pendentes.filter(p => p.situacao === "vencida").length,
        aVencer: pendentes.filter(p => p.situacao === "a-vencer").length, emGozo: programadas.filter(p => p.emGozo).length, programadas: programadas.length } });
    }
  },
  {
    rota: "POST /api/hm/v1/funcionarios/:matricula/afastamentos",
    papeis: ["rh"],
    descricao: "Afastamento (SR8): doenca, acidente de trabalho ou maternidade. Doenca e acidente: empresa paga 15 dias, depois INSS",
    fn: ctx => {
      const { E, filial, corpo, params, hoje } = ctx;
      if (!ehObjeto(corpo)) return corpoInvalido();
      if (typeof corpo.tipo !== "string" || typeof corpo.inicio !== "string") return erro(400, "Informe tipo e inicio (texto).");
      if (!Number.isInteger(corpo.dias)) return erro(400, "Informe os dias (numero inteiro).");
      const f = funcionario(E, filial, params.matricula);
      if (!f) return erro(404, `Funcionario ${semAcento(params.matricula)} nao encontrado nesta unidade.`);
      const tipo = corpo.tipo.trim(), inicio = corpo.inicio.trim(), dias = corpo.dias;
      if (!Object.hasOwn(TIPOS_AFASTAMENTO, tipo)) return erro(422, "Tipo deve ser doenca, acidente ou maternidade.");
      if (f.desligamento && f.desligamento.data < hoje) return erro(409, `${quem(f)} esta desligado(a).`);
      if (!isoValido(inicio)) return erro(422, "Data de inicio invalida (use AAAA-MM-DD).");
      if (inicio < somaDias(hoje, -30) || inicio > somaDias(hoje, 60)) return erro(422, "Inicio fora da janela: de 30 dias atras ate 60 dias a frente.");
      if (inicio < f.admissao) return erro(422, "O afastamento nao pode comecar antes da admissao.");
      if (tipo === "maternidade" && dias !== DIAS_MATERNIDADE) return erro(422, `Licenca-maternidade tem ${DIAS_MATERNIDADE} dias (CLT art. 392).`);
      if (!inteiro(dias, 1, 365)) return erro(422, "Dias de afastamento: de 1 a 365.");
      const fim = somaDias(inicio, dias - 1);
      const choque = doFuncionario(E.afastamentos, f).find(a => a.inicio <= fim && a.fim >= inicio);
      if (choque) return erro(409, `Ja ha afastamento de ${choque.inicio} a ${choque.fim} nesse intervalo.`);
      const fer = feriasAtivas(E, f).find(x => x.inicio <= fim && x.fim >= inicio);
      if (fer) return erro(409, `${quem(f)} tem ferias de ${fer.inicio} a ${fer.fim} nesse intervalo: cancele ou ajuste as ferias antes.`);
      if (f.desligamento && f.desligamento.data < fim) return erro(409, `${quem(f)} tem desligamento em ${f.desligamento.data}.`);
      const descobre = [];
      for (let d = inicio; d <= fim && descobre.length < 200; d = somaDias(d, 1)) for (const t of turnosDe(E, f, d)) descobre.push({ data: d, turno: t.turno, setor: t.setor });
      const a = { filial, numero: proximo(E, "SR8", 6), matricula: f.matricula, tipo, inicio, fim, dias };
      E.afastamentos.push(a);
      const avisos = [];
      if (tipo !== "maternidade" && dias > 15) avisos.push(`A empresa paga os 15 primeiros dias; a partir de ${somaDias(inicio, 15)} quem paga eh o INSS (Lei 8.213 art. 60): encaminhe para a pericia.`);
      if (tipo === "acidente") avisos.push("Acidente de trabalho: emita a CAT ate o 1o dia util seguinte (Lei 8.213 art. 22).");
      if (tipo === "maternidade") avisos.push("Salario-maternidade: a empresa paga e compensa na guia do INSS.");
      if (descobre.length) avisos.push(`${descobre.length} plantao(oes) ficam descobertos: cubra na tela Escala.`);
      ctx.registro = `Afastamento ${a.numero} de ${quem(f)}: ${tipo}, ${dias} dia(s) a partir de ${inicio}`;
      return ok({ numero: a.numero, mensagem: "Afastamento registrado.", avisos, afastamento: { ...a, descricaoTipo: TIPOS_AFASTAMENTO[tipo] },
                  plantoesDescobertos: descobre }, 201);
    }
  },
  {
    rota: "POST /api/hm/v1/funcionarios/:matricula/aso",
    papeis: ["rh"],
    descricao: "Registra o ASO periodico (apto ou inapto; validade de 12 meses) e, se aplicada, a vacina de hepatite B (NR-32)",
    fn: ctx => {
      const { E, filial, corpo, params, hoje } = ctx;
      if (!ehObjeto(corpo)) return corpoInvalido();
      if (typeof corpo.data !== "string") return erro(400, "Informe a data do exame (AAAA-MM-DD).");
      if (typeof corpo.apto !== "boolean") return erro(400, "Informe apto (true ou false).");
      if (corpo.hepatiteB !== undefined && typeof corpo.hepatiteB !== "boolean") return erro(400, "hepatiteB deve ser true ou false.");
      const f = funcionario(E, filial, params.matricula);
      if (!f) return erro(404, `Funcionario ${semAcento(params.matricula)} nao encontrado nesta unidade.`);
      if (f.desligamento && f.desligamento.data < hoje) return erro(409, `${quem(f)} esta desligado(a).`);
      const data = corpo.data.trim();
      if (!isoValido(data) || data > hoje || data < somaDias(hoje, -30)) return erro(422, "Data do exame invalida: de 30 dias atras ate hoje.");
      if (f.aso && data < f.aso.data) return erro(422, `Ja ha um ASO mais recente (${f.aso.data}).`);
      // Apto depois de um inapto: guarda o intervalo em que ficou fora, para a escala e a folha do passado não mudarem
      if (f.aso && f.aso.apto === false && corpo.apto && data > f.aso.data)
        f.inaptidoes = [...(f.inaptidoes || []), { de: f.aso.data, ate: somaDias(data, -1) }];
      f.aso = { data, validade: somaMeses(data, VALIDADE_ASO_MESES), apto: corpo.apto };
      if (corpo.hepatiteB === true) f.hepatiteB = true;
      ctx.registro = `ASO de ${quem(f)} em ${data}: ${corpo.apto ? "apto" : "inapto"}`;
      return ok({ matricula: f.matricula, aso: { ...f.aso }, hepatiteB: f.hepatiteB,
        mensagem: corpo.apto ? `ASO registrado: apto ate ${f.aso.validade}.` : "ASO registrado: INAPTO. A pessoa sai da escala ate novo exame." });
    }
  },
  {
    rota: "POST /api/hm/v1/funcionarios/:matricula/desligamento",
    papeis: ["rh"],
    descricao: "Desligamento com rescisao simplificada (GPEM040, SRG): saldo, aviso, ferias, 13o, multa do FGTS e titulo a pagar em 10 dias",
    fn: ctx => {
      const { E, filial, corpo, params, hoje } = ctx;
      if (!ehObjeto(corpo)) return corpoInvalido();
      if (typeof corpo.data !== "string" || typeof corpo.motivo !== "string") return erro(400, "Informe data e motivo (texto).");
      const f = funcionario(E, filial, params.matricula);
      if (!f) return erro(404, `Funcionario ${semAcento(params.matricula)} nao encontrado nesta unidade.`);
      const data = corpo.data.trim(), motivo = corpo.motivo.trim();
      if (f.desligamento) return erro(409, `${quem(f)} ja tem desligamento em ${f.desligamento.data}.`);
      if (!Object.hasOwn(MOTIVOS_DESLIGAMENTO, motivo)) return erro(422, "Motivo deve ser pedido, sem-justa-causa ou justa-causa.");
      if (!isoValido(data) || data < somaDias(hoje, -10) || data > somaDias(hoje, 30)) return erro(422, "Data do desligamento: de 10 dias atras ate 30 dias a frente.");
      if (data < f.admissao) return erro(422, "O desligamento nao pode ser antes da admissao.");
      const comp = competenciaDe(data);
      if (folhaFechada(E, filial, comp)) return erro(409, `A folha de ${comp} ja esta fechada: reabra a folha para desligar com data nesse mes.`);
      const fer = feriasAtivas(E, f).find(x => x.fim >= data);
      if (fer) return erro(409, `${quem(f)} tem ferias de ${fer.inicio} a ${fer.fim}: cancele as ferias antes do desligamento.`);
      const afast = doFuncionario(E.afastamentos, f);
      if (afast.some(a => a.inicio <= data && a.fim >= data)) return erro(409, `${quem(f)} esta afastado(a) nessa data: o contrato esta suspenso.`);
      if (motivo === "sem-justa-causa") {
        // Estabilidades: acidente de trabalho (12 meses depois da volta, Lei 8.213 art. 118) e gestante (ate 5 meses depois do parto, ADCT art. 10)
        const acid = afast.find(a => a.tipo === "acidente" && a.dias > 15 && somaMeses(a.fim, 12) >= data);
        if (acid) return erro(422, `Estabilidade acidentaria ate ${somaMeses(acid.fim, 12)} (Lei 8.213 art. 118): nao pode dispensar sem justa causa.`);
        const mat = afast.find(a => a.tipo === "maternidade" && somaMeses(a.inicio, 5) >= data);
        if (mat) return erro(422, `Estabilidade da gestante ate ${somaMeses(mat.inicio, 5)} (ADCT art. 10): nao pode dispensar sem justa causa.`);
      }
      const r = calcularRescisao(E, f, data, motivo);
      const vencimento = somaDias(data, PRAZO_RESCISAO);
      const t = criarTituloPagar(E, { filial, fornecedor: FORNECEDORES_FOLHA.liquido, valor: r.bruto, emissao: hoje, vencimento,
        historico: `Rescisao de ${f.nome} (${MOTIVOS_DESLIGAMENTO[motivo]})`, origem: "Rescisao" });
      const tf = r.multaFgts > 0 ? criarTituloPagar(E, { filial, fornecedor: FORNECEDORES_FOLHA.fgts, valor: r.multaFgts, emissao: hoje, vencimento,
        historico: `Multa de 40% do FGTS: rescisao de ${f.nome}`, origem: "Rescisao" }) : null;
      const descobre = [];
      for (let i = 1; i <= 30; i++) { const d = somaDias(data, i); if (turnoBase(f, d)) descobre.push({ data: d, turno: f.plantao.turno, setor: f.centroCusto }); }
      f.situacao = "desligado";
      f.desligamento = { data, motivo, verbas: r.verbas, bruto: r.bruto, multaFgts: r.multaFgts, titulo: t.numero, tituloFgts: tf ? tf.numero : "" };
      // Plantões extras e trocas lançados para depois da saída perdem o efeito: tira da escala
      E.plantoes = E.plantoes.filter(p => !(p.filial === filial && p.matricula === f.matricula && p.data > data));
      ctx.registro = `Desligamento de ${quem(f)} em ${data} (${motivo}): rescisao ${r.bruto}, titulo ${t.numero}`;
      return ok({ matricula: f.matricula, mensagem: "Desligamento registrado. Rescisao a pagar gerada.", rescisao: { ...r, vencimento, titulo: t.numero,
                  tituloFgts: tf ? tf.numero : "" },
                  avisos: [`Pagamento da rescisao ate ${vencimento} (CLT art. 477 par. 6).`, "Valores brutos e simplificados: INSS e IRRF da rescisao ficam de fora.",
                           ...(r.multaFgts ? ["Multa do FGTS estimada: o valor certo sai do extrato do FGTS."] : []),
                           ...(descobre.length ? [`${quem(f)} tinha ${descobre.length} plantao(oes) nos proximos 30 dias: ficam descobertos.`] : [])] }, 201);
    }
  },
  {
    rota: "GET /api/hm/v1/escala",
    papeis: LER,
    descricao: "Escala de plantao de um setor (12x36): dias x turnos com quem esta, quem faltou e o que falta para o minimo",
    fn: ({ E, filial, query, hoje }) => {
      const setores = Object.keys(ESCALA[filial] || {});
      if (!setores.length) return ok({ setores: [], dias: [], mensagem: "Esta unidade nao tem escala de plantao 12x36." });
      const setor = texto(query.setor) || setores[0];
      if (!setores.includes(setor)) return erro(400, `Setor ${semAcento(setor)} sem escala nesta unidade. Use ${setores.join(", ")}.`);
      const inicio = texto(query.inicio) || hoje;
      if (!isoValido(inicio) || inicio < somaDias(hoje, -31) || inicio > somaDias(hoje, 90)) return erro(400, "Parametro inicio invalido (de 31 dias atras ate 90 a frente).");
      const n = query.dias === undefined ? 7 : Number(query.dias);
      if (!Number.isInteger(n) || n < 1 || n > 14) return erro(400, "Parametro dias deve ser inteiro de 1 a 14.");
      const dias = [];
      for (let i = 0; i < n; i++) {
        const data = somaDias(inicio, i);
        dias.push({ data, diaSemana: diaSemana(data), turnos: Object.keys(TURNOS).map(t => plantao(E, filial, setor, data, t)) });
      }
      return ok({ setor, descricao: descCC(E, filial, setor), minimo: ESCALA[filial][setor],
                  setores: setores.map(s => ({ setor: s, descricao: descCC(E, filial, s) })), dias,
                  descobertos: somar(dias, d => d.turnos.filter(t => t.descoberto).length) });
    }
  },
  {
    rota: "GET /api/hm/v1/escala/candidatos",
    papeis: LER,
    descricao: "Quem pode cobrir um plantao (setor, data, turno, grupo): cada profissional da unidade com o motivo se nao puder",
    fn: ({ E, filial, query }) => {
      const setor = texto(query.setor), data = texto(query.data), turno = texto(query.turno), grupo = texto(query.grupo), substitui = texto(query.substitui);
      if (!temEscala(filial, setor)) return erro(400, "Parametro setor invalido (setor sem escala nesta unidade).");
      if (!isoValido(data)) return erro(400, "Parametro data invalido (AAAA-MM-DD).");
      if (!Object.hasOwn(TURNOS, turno)) return erro(400, "Parametro turno deve ser D ou N.");
      if (!Object.hasOwn(GRUPOS_ESCALA, grupo)) return erro(400, "Parametro grupo deve ser enfermeiro ou tecnico.");
      const candidatos = E.funcionarios.filter(f => f.filial === filial && grupoDe(E, f) === grupo && !desligadoEm(f, data) && f.admissao <= data)
        .map(f => {
          const [cod, motivo] = validarPlantao(E, { filial, setor, data, turno, matricula: f.matricula, substitui });
          return { matricula: f.matricula, nome: f.nome, setor: f.centroCusto, descricaoSetor: descCC(E, filial, f.centroCusto),
                   mesmoSetor: f.centroCusto === setor, disponivel: cod === 0, motivo: cod === 0 ? "" : motivo };
        })
        .sort((a, b) => b.disponivel - a.disponivel || b.mesmoSetor - a.mesmoSetor || a.nome.localeCompare(b.nome));
      return ok({ setor, data, turno, grupo, candidatos, plantao: plantao(E, filial, setor, data, turno) });
    }
  },
  {
    rota: "POST /api/hm/v1/escala/plantoes",
    papeis: LER,
    descricao: "Plantao extra (cobre falta; vira hora extra na folha) ou troca (substitui alguem): interjornada de 11h, ASO e limite de extras",
    fn: ctx => {
      const { E, filial, corpo, hoje } = ctx;
      if (!ehObjeto(corpo)) return corpoInvalido();
      for (const k of ["setor", "data", "turno", "matricula"]) if (typeof corpo[k] !== "string" || !corpo[k].trim()) return erro(400, `Informe ${k} (texto).`);
      if (corpo.substitui !== undefined && typeof corpo.substitui !== "string") return erro(400, "substitui deve ser texto (matricula).");
      const setor = corpo.setor.trim(), data = corpo.data.trim(), turno = corpo.turno.trim(), matricula = corpo.matricula.trim(), substitui = texto(corpo.substitui);
      if (!temEscala(filial, setor)) return erro(422, `O setor ${semAcento(setor)} nao tem escala de plantao nesta unidade.`);
      if (!Object.hasOwn(TURNOS, turno)) return erro(422, "Turno deve ser D (diurno) ou N (noturno).");
      if (!isoValido(data)) return erro(422, "Data invalida (use AAAA-MM-DD).");
      if (data < hoje) return erro(422, "Plantao no passado: a escala so muda de hoje em diante.");
      if (data > somaDias(hoje, 60)) return erro(422, "Escala aberta so ate 60 dias a frente.");
      if (substitui === matricula) return erro(422, "A pessoa nao pode substituir a si mesma.");
      if (!substitui && folhaFechada(E, filial, competenciaDe(data))) return erro(409, `A folha de ${competenciaDe(data)} ja esta fechada: plantao extra nesse mes nao entra mais.`);
      const [cod, msg, f] = validarPlantao(E, { filial, setor, data, turno, matricula, substitui });
      if (cod) return erro(cod, msg);
      const p = { filial, numero: proximo(E, "PLT", 6), data, turno, setor, matricula, tipo: substitui ? "troca" : "extra", substitui };
      E.plantoes.push(p);
      ctx.registro = `Plantao ${p.tipo} ${p.numero}: ${quem(f)} no ${TURNOS[turno].rotulo} de ${data} (CC ${setor})${substitui ? `, no lugar de ${substitui}` : ""}`;
      return ok({ numero: p.numero, mensagem: substitui ? "Troca de plantao registrada." : "Plantao extra registrado (entra como hora extra na folha).",
                  plantao: plantao(E, filial, setor, data, turno) }, 201);
    }
  },
  {
    rota: "GET /api/hm/v1/folha",
    papeis: ["rh", "financeiro"],
    descricao: "Folha da competencia (AAAA-MM): previa calculada ou foto da folha fechada; holerites so para RH e Gestao (LGPD)",
    fn: ({ E, filial, query, hoje, papel }) => {
      const atual = competenciaDe(hoje);
      const competencia = texto(query.competencia) || atual;
      if (!competenciaValida(competencia)) return erro(400, "Parametro competencia invalido (use AAAA-MM).");
      if (competencia < E.rh.implantacao) return erro(422, `Competencia anterior a implantacao do sistema (${E.rh.implantacao}): a folha antiga veio da carga inicial.`);
      if (competencia > proximaCompetencia(atual)) return erro(422, "Competencia futura: so ate o mes que vem.");
      const r = folhaDe(E, filial, competencia);
      if (!VE_SALARIO.includes(papel)) delete r.holerites;
      const competencias = [];
      for (let c = E.rh.implantacao; c <= atual; c = proximaCompetencia(c)) competencias.push({ competencia: c, status: folhaFechada(E, filial, c) ? "fechada" : "aberta" });
      const fer = feriasPagasNo(E, filial, competencia);
      return ok({ ...r, competencias, feriasNoMes: { quantidade: fer.length, liquido: arred(somar(fer, x => x.liquido)), inss: arred(somar(fer, x => x.inss)), irrf: arred(somar(fer, x => x.irrf)) } });
    }
  },
  {
    rota: "POST /api/hm/v1/folha/:competencia/fechar",
    papeis: ["rh"],
    descricao: "Fecha a folha: grava a foto e gera no financeiro o liquido (5o dia util) e as guias de FGTS, INSS e IRRF (dia 20)",
    fn: ctx => {
      const { E, filial, params, hoje } = ctx;
      const c = params.competencia;
      if (!competenciaValida(c)) return erro(400, "Competencia invalida (use AAAA-MM).");
      if (c < E.rh.implantacao) return erro(422, `Competencia anterior a implantacao do sistema (${E.rh.implantacao}).`);
      if (c > competenciaDe(hoje)) return erro(422, "Nao da para fechar a folha de um mes que ainda nao comecou.");
      if (folhaFechada(E, filial, c)) return erro(409, `A folha de ${c} ja esta fechada.`);
      for (let x = E.rh.implantacao; x < c; x = proximaCompetencia(x))
        if (!folhaFechada(E, filial, x)) return erro(409, `Feche antes a folha de ${x}: as competencias fecham em ordem.`);
      const calc = calcularFolha(E, filial, c);
      if (!calc.totais.funcionarios) return erro(422, "Nao ha funcionarios na folha desta competencia.");
      const foto = fecharFolha(E, filial, c, hoje);
      ctx.registro = `Folha ${c} fechada: liquido ${foto.totais.liquido}, ${foto.titulos.length} titulo(s) a pagar`;
      return ok({ competencia: c, mensagem: "Folha fechada. Liquido e guias gerados no contas a pagar.", totais: foto.totais, titulos: foto.titulos }, 201);
    }
  },
  {
    rota: "POST /api/hm/v1/folha/:competencia/reabrir",
    papeis: ["rh"],
    descricao: "Reabre a ultima folha fechada, se nenhum titulo dela foi pago (os titulos sao excluidos)",
    fn: ctx => {
      const { E, filial, params } = ctx;
      const c = params.competencia;
      if (!competenciaValida(c)) return erro(400, "Competencia invalida (use AAAA-MM).");
      const foto = folhaFechada(E, filial, c);
      if (!foto) return erro(409, `A folha de ${c} nao esta fechada.`);
      const ultima = E.folhas.filter(x => x.filial === filial).map(x => x.competencia).sort().pop();
      if (ultima !== c) return erro(409, `So da para reabrir a ultima folha fechada (${ultima}).`);
      const titulos = foto.titulos.map(tt => E.se2.find(t => t.filial === filial && t.numero === tt.numero)).filter(Boolean);
      const pago = titulos.find(t => t.baixas.length);
      if (pago) return erro(409, `O titulo ${pago.numero} desta folha ja tem baixa: estorne no financeiro antes de reabrir.`);
      for (const t of titulos) E.se2.splice(E.se2.indexOf(t), 1);
      E.folhas.splice(E.folhas.indexOf(foto), 1);
      ctx.registro = `Folha ${c} reaberta (${titulos.length} titulo(s) excluido(s))`;
      return ok({ competencia: c, mensagem: "Folha reaberta. Os titulos a pagar dela foram excluidos." });
    }
  }
];
