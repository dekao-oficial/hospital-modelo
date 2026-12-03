/*
 * Domínio acadêmico (Faculdade Modelo de Ciências da Saúde, unidade 04): cursos, alunos, estágios
 * nos hospitais do complexo, mensalidades e projetos de pesquisa. Tudo FICTÍCIO.
 *
 * BASE PRONTA (contrato usado por estoque e custos: NÃO mudar formato nem nomes):
 *   E.projetos [{codigo, titulo, coordenador, filial, centroCusto, financiador, orcamento, inicio, fim, status}]
 *     status: ativo | suspenso | encerrado. orcamento = verba de MATERIAIS (R$); consumo = SD3 com projeto = codigo.
 *   projeto(E, codigo), consumoProjeto(E, codigo)
 *
 * Coleções deste domínio:
 *   E.cursos   [{codigo, nome, tipo, duracaoSemestres, vagas, mensalidade}]
 *     tipo: graduacao | residencia | pos. vagas = matriculados ao mesmo tempo (ativo + trancado: quem tranca guarda a vaga).
 *     mensalidade (R$): residência = 0 (o residente não paga; ele trabalha e recebe bolsa do programa).
 *   E.alunos   [{ra, nome, curso, periodo, ingresso, situacao, bolsa}]
 *     situacao: ativo | trancado | formado. bolsa = desconto de 0 a 100 (%) na mensalidade.
 *   E.estagios [{numero, ra, filial, setor, preceptor, inicio, fim, status, nota, avaliadoEm}]
 *     filial = hospital 01-03; setor = centro de custo analítico DAQUELE hospital (validaCC = U_HMVLDCC).
 *     status: planejado | andamento | concluido (concluido = recebeu nota). O status gravado é o da última
 *     gravação; as leituras recalculam pela data (statusEstagio), como faria um job diário no Protheus.
 *     nota: null até a avaliação (0 a 10).
 * Mensalidades não têm coleção própria: viram títulos a receber (SE1) da unidade 04 com origem "MENS AAAA-MM"
 * (criarTituloReceber, de cadastros.js). O título ganha também o campo ra, para achar o aluno.
 *
 * Funções exportadas para outros domínios: projeto, consumoProjeto (base), curso, aluno, statusEstagio.
 */
import { ok, erro, proximo, arred, somar, texto, ehObjeto, agrupar } from "../nucleo/util.js";
import { somaDias, somaMeses, diasEntre, isoValido } from "../nucleo/datas.js";
import { validaCC, descCC, criarTituloReceber } from "./cadastros.js";

export const id = "academico";

const FACULDADE = "04";
export const DIAS_AVISO = 7;             // avaliação liberada (e alerta) a partir de 7 dias do fim do estágio
const LIMITE_SETOR_CRITICO = 3;          // UTI e neonatal: no máximo 3 estagiários ao mesmo tempo
const LIMITE_SETOR = 4;                  // demais setores
const MAX_DIAS_ESTAGIO = 366;
const DIA_VENCIMENTO = "10";             // mensalidade vence no dia 10 da competência
const SITUACOES_ALUNO = ["ativo", "trancado", "formado"];
const STATUS_ESTAGIO = ["planejado", "andamento", "concluido"];
const STATUS_PROJETO = ["ativo", "suspenso", "encerrado"];
const TIPOS_CURSO = { graduacao: "Graduação", residencia: "Residência", pos: "Pós-graduação" };

// ---------- Base (não mudar) ----------
export const projeto = (E, codigo) => E.projetos.find(p => p.codigo === codigo);
// Linhas da SD3 que contam como consumo do projeto: requisições (TM 501 a 998) sem estorno
const linhasProjeto = (E, codigo) =>
  E.sd3.filter(l => l.projeto === codigo && !l.estorno && l.tm >= "501" && l.tm <= "998");
// Consumo de materiais do projeto (requisições com o código do projeto, sem estorno)
export const consumoProjeto = (E, codigo) => arred(somar(linhasProjeto(E, codigo), l => l.custo));

// ---------- Funções do domínio ----------
export const curso = (E, codigo) => E.cursos.find(c => c.codigo === codigo);
export const aluno = (E, ra) => E.alunos.find(a => a.ra === ra);
const ehHospital = (E, filial) => !!E.filiais[filial] && E.filiais[filial].tipo === "hospital";
const hospitais = E => Object.keys(E.filiais).filter(f => ehHospital(E, f));

// Setor crítico (UTI, neonatal) recebe menos estagiários: o nome do centro de custo diz qual é
export const limiteSetor = (E, filial, setor) => (/UTI|neonat/i.test(descCC(E, filial, setor)) ? LIMITE_SETOR_CRITICO : LIMITE_SETOR);

const sobrepoe = (a, b) => a.inicio <= b.fim && b.inicio <= a.fim;
const emCampo = (e, hoje) => e.inicio <= hoje && hoje <= e.fim;
const temNota = e => e.nota !== null && e.nota !== undefined;

export function statusEstagio(e, hoje) {
  if (temNota(e)) return "concluido";
  return hoje < e.inicio ? "planejado" : "andamento";
}
// Pode receber nota: começou, ainda não tem nota e termina em até 7 dias (ou já terminou)
const avaliavel = (e, hoje) => !temNota(e) && e.inicio <= hoje && e.fim <= somaDias(hoje, DIAS_AVISO);

// Maior número de estagiários AO MESMO TEMPO no setor dentro de [inicio, fim].
// O pico só pode começar no início do período pedido ou no início de um estágio que começa dentro dele.
function picoNoSetor(E, filial, setor, inicio, fim) {
  const doSetor = E.estagios.filter(e => e.filial === filial && e.setor === setor && sobrepoe(e, { inicio, fim }));
  let pico = 0, dia = inicio;
  for (const p of [inicio, ...doSetor.map(e => e.inicio).filter(d => d > inicio)]) {
    const n = doSetor.filter(e => e.inicio <= p && p <= e.fim).length;
    if (n > pico) { pico = n; dia = p; }
  }
  return { pico, dia };
}

const matriculados = (E, codCurso) => E.alunos.filter(a => a.curso === codCurso && a.situacao !== "formado").length;
const pagaMensalidade = c => c.tipo !== "residencia" && c.mensalidade > 0;
export const valorMensalidade = (c, a) => (pagaMensalidade(c) ? arred(c.mensalidade * (1 - a.bolsa / 100)) : 0);
const origemMens = comp => `MENS ${comp}`;
const competenciaValida = s => typeof s === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(s);
const titulosMens = (E, comp) => E.se1.filter(t => t.filial === FACULDADE && t.origem === origemMens(comp));
const semAcento = s => String(s).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const pctTexto = n => String(arred(n, 1)).replace(".", ",") + "%";
const moedaTexto = n => "R$ " + Number(n).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const mesTexto = comp => `${comp.slice(5, 7)}/${comp.slice(0, 4)}`;
// Semestres começam em fevereiro e agosto
const inicioSemestre = hoje => {
  const ano = Number(hoje.slice(0, 4)), mes = Number(hoje.slice(5, 7));
  return mes >= 8 ? `${ano}-08-01` : mes >= 2 ? `${ano}-02-01` : `${ano - 1}-08-01`;
};

// ---------- Mensalidades: planejar (sem gravar) e gravar ----------
// Todo aluno ATIVO de graduação ou pós: valor = mensalidade x (1 - bolsa/100). Bolsa integral não gera título (valor zero).
function planejarMensalidades(E) {
  const titulos = [], isentos = [];
  for (const a of E.alunos) {
    if (a.situacao !== "ativo") continue;
    const c = curso(E, a.curso);
    if (!c || !pagaMensalidade(c)) continue;
    const valor = valorMensalidade(c, a);
    const linha = { ra: a.ra, nome: a.nome, curso: c.codigo, nomeCurso: c.nome, bolsa: a.bolsa, valor };
    (valor > 0 ? titulos : isentos).push(linha);
  }
  return { titulos, isentos, total: arred(somar(titulos, t => t.valor)) };
}

function gravarMensalidades(E, competencia, plano, emissao) {
  return plano.titulos.map(p => {
    const t = criarTituloReceber(E, {
      filial: FACULDADE, cliente: p.nome, valor: p.valor, emissao, vencimento: `${competencia}-${DIA_VENCIMENTO}`,
      historico: `Mensalidade ${competencia} ${p.nomeCurso} RA ${p.ra}${p.bolsa ? ` (bolsa ${p.bolsa}%)` : ""}`,
      origem: origemMens(competencia)
    });
    t.ra = p.ra;
    return { numero: t.numero, ra: p.ra, cliente: p.nome, curso: p.curso, bolsa: p.bolsa, valor: t.valor, vencimento: t.vencimento };
  });
}

// ---------- Projetos: resumo com consumo e % da verba ----------
const tomVerba = pct => (pct >= 100 ? "critico" : pct >= 85 ? "atencao" : "ok");
function resumoProjeto(E, p, hoje) {
  const consumo = consumoProjeto(E, p.codigo);
  const usadoPct = p.orcamento > 0 ? arred((consumo / p.orcamento) * 100) : 0;
  return { ...p, consumo, saldo: arred(p.orcamento - consumo), usadoPct, situacaoVerba: tomVerba(usadoPct),
           diasParaFim: diasEntre(hoje, p.fim), descricaoCC: descCC(E, p.filial, p.centroCusto) };
}

// ---------- Semente (nomes inventados; combinações sem relação com pessoas reais) ----------
// [codigo, nome, tipo, duracaoSemestres, vagas, mensalidade]
const CURSOS = [
  ["MED", "Medicina", "graduacao", 12, 14, 9850],
  ["ENF", "Enfermagem", "graduacao", 10, 10, 1690],
  ["FAR", "Farmácia", "graduacao", 10, 8, 1520],
  ["FIS", "Fisioterapia", "graduacao", 10, 8, 1430],
  ["RCM", "Residência em Clínica Médica", "residencia", 4, 4, 0],
  ["RGO", "Residência em Ginecologia e Obstetrícia", "residencia", 6, 3, 0],
  ["EUTI", "Especialização em Enfermagem em Terapia Intensiva", "pos", 3, 6, 780]
];

// [nome, curso, periodo, situacao, bolsa %]   (a posição na lista, de 1 em diante, é usada nos estágios abaixo)
const ALUNOS = [
  ["Ana Clara Toledo", "MED", 12, "ativo", 0], ["Bruno Valadares Paiva", "MED", 12, "ativo", 50],
  ["Camila Rezende Fontoura", "MED", 11, "ativo", 0], ["Diego Arantes Lacerda", "MED", 11, "ativo", 100],
  ["Eduarda Moreira Salles", "MED", 10, "ativo", 0], ["Felipe Coelho Brandt", "MED", 9, "ativo", 25],
  ["Gabriela Veiga Antunes", "MED", 9, "ativo", 0], ["Henrique Lobo Carvalhal", "MED", 7, "ativo", 0],
  ["Isadora Quintela Ramos", "MED", 5, "ativo", 50], ["Júlio Bastos Amaral", "MED", 3, "ativo", 0],
  ["Larissa Pimentel Duarte", "MED", 6, "trancado", 0],
  ["Mariana Siqueira Leal", "ENF", 10, "ativo", 50], ["Natália Corrêa Barreto", "ENF", 10, "ativo", 0],
  ["Otávio Freire Nascimento", "ENF", 9, "ativo", 100], ["Priscila Mendonça Rios", "ENF", 8, "ativo", 30],
  ["Rafael Tavares Guedes", "ENF", 6, "ativo", 0], ["Sabrina Lopes Vidal", "ENF", 4, "ativo", 50],
  ["Tiago Queiroz Prates", "ENF", 2, "ativo", 0], ["Úrsula Dantas Peixoto", "ENF", 10, "formado", 0],
  ["Vanessa Holanda Brito", "FAR", 10, "ativo", 0], ["William Cardoso Neves", "FAR", 9, "ativo", 50],
  ["Yasmin Falcão Ribeiro", "FAR", 7, "ativo", 0], ["André Pacheco Sena", "FAR", 4, "ativo", 25],
  ["Beatriz Godoy Matos", "FAR", 2, "ativo", 0], ["Caio Rangel Fortes", "FAR", 5, "trancado", 0],
  ["Daniela Assis Monteiro", "FIS", 10, "ativo", 0], ["Enzo Barbosa Teles", "FIS", 10, "ativo", 50],
  ["Fernanda Lima Aguiar", "FIS", 8, "ativo", 0], ["Gustavo Rocha Albuquerque", "FIS", 5, "ativo", 0],
  ["Helena Vasconcelos Prado", "FIS", 3, "ativo", 100],
  ["Igor Sampaio Freitas", "RCM", 1, "ativo", 0], ["Juliana Matos Cerqueira", "RCM", 2, "ativo", 0],
  ["Leonardo Braga Pinheiro", "RCM", 3, "ativo", 0], ["Melissa Couto Andrade", "RCM", 4, "ativo", 0],
  ["Nicolas Faria Bittencourt", "RGO", 1, "ativo", 0], ["Paula Serrano Medeiros", "RGO", 3, "ativo", 0],
  ["Renata Uchoa Lins", "RGO", 5, "ativo", 0],
  ["Sérgio Moura Fagundes", "EUTI", 1, "ativo", 0], ["Talita Borges Cunha", "EUTI", 1, "ativo", 50],
  ["Vinícius Prado Esteves", "EUTI", 2, "ativo", 0], ["Wanda Ribeiro Coutinho", "EUTI", 3, "ativo", 0]
];

const PRECEPTORES = ["Dra. Regina Sobral", "Dr. Marcos Vilela", "Enf. Tânia Rocha", "Dr. Rafael Quintana",
                     "Dra. Lúcia Ferraz", "Farm. Renato Pires", "Fisio. Paula Brandão", "Enf. Sílvia Moura"];

// [aluno (posição em ALUNOS), filial, setor, preceptor (posição), início (dias a partir de hoje), fim, nota]
// Respeita os limites (UTI 01/120101 fica lotada: 3) e nenhum aluno tem dois estágios ao mesmo tempo.
const ESTAGIOS = [
  // em andamento (alguns terminam em até 7 dias, sem nota)
  [1, "01", "130101", 1, -55, 5, null], [2, "01", "120101", 0, -25, 35, null], [3, "02", "210101", 4, -20, 40, null],
  [4, "03", "310101", 3, -50, 3, null], [5, "01", "140101", 1, -10, 50, null], [6, "02", "230101", 4, -30, 30, null],
  [7, "01", "110201", 3, -15, 45, null], [12, "01", "120101", 7, -40, 6, null], [13, "02", "220101", 2, -20, 40, null],
  [14, "02", "240101", 2, -12, 48, null], [15, "03", "320101", 7, -5, 55, null], [20, "01", "150101", 5, -35, 25, null],
  [21, "03", "350101", 5, -8, 52, null], [26, "03", "330101", 6, -40, 20, null], [27, "01", "120101", 6, -10, 50, null],
  [33, "01", "140101", 1, -60, 30, null], [31, "01", "130101", 1, -30, 60, null], [37, "02", "210101", 4, -60, 120, null],
  [36, "02", "210101", 4, -30, 60, null], [40, "02", "220101", 2, -15, 45, null],
  // concluídos (com nota) e um que terminou sem nota
  [1, "02", "230101", 4, -120, -56, 8.5], [12, "02", "240101", 2, -100, -41, 9], [26, "01", "140101", 6, -100, -41, 7.5],
  [4, "01", "110201", 3, -110, -51, 8], [6, "01", "140101", 1, -90, -31, null],
  // planejados (próximo rodízio)
  [1, "03", "320101", 3, 8, 68, null], [12, "03", "340101", 7, 9, 60, null]
];

// Um projeto suspenso para a demonstração (os três primeiros são a base)
const PROJETO_SUSPENSO = hoje => ({
  codigo: "PRJ004", titulo: "Ultrassom à beira-leito no ensino de fisioterapia respiratória", coordenador: "Prof. Dr. Ícaro Menezes",
  filial: "04", centroCusto: "440101", financiador: "Edital interno de pesquisa", orcamento: 1200,
  inicio: somaMeses(hoje, -3), fim: somaMeses(hoje, 9), status: "suspenso"
});

export function semente(E, hoje) {
  E.projetos = [
    { codigo: "PRJ001", titulo: "Adesão à higienização das mãos em UTI", coordenador: "Profa. Dra. Beatriz Leme",
      filial: "04", centroCusto: "440101", financiador: "Edital interno de pesquisa", orcamento: 900,
      inicio: somaMeses(hoje, -5), fim: somaMeses(hoje, 7), status: "ativo" },
    { codigo: "PRJ002", titulo: "Prevenção de lesão por pressão em pacientes acamados", coordenador: "Prof. Dr. Otávio Sampaio",
      filial: "04", centroCusto: "440101", financiador: "Agência de fomento (fictícia)", orcamento: 900,
      inicio: somaMeses(hoje, -8), fim: somaMeses(hoje, 2), status: "ativo" },
    { codigo: "PRJ003", titulo: "Simulação realística no ensino de parto", coordenador: "Profa. Dra. Cecília Arruda",
      filial: "04", centroCusto: "440101", financiador: "Edital interno de pesquisa", orcamento: 2400,
      inicio: somaMeses(hoje, -20), fim: somaDias(hoje, -40), status: "encerrado" }
  ];
  E.projetos.push(PROJETO_SUSPENSO(hoje));
  E.seq.PRJ = E.projetos.length + 1; // o próximo projeto novo é o PRJ005

  E.cursos = CURSOS.map(([codigo, nome, tipo, duracaoSemestres, vagas, mensalidade]) =>
    ({ codigo, nome, tipo, duracaoSemestres, vagas, mensalidade }));

  // RA = ano de ingresso + sequência (como o número de matrícula de uma faculdade)
  const semestre = inicioSemestre(hoje);
  E.alunos = ALUNOS.map(([nome, codCurso, periodo, situacao, bolsa]) => {
    const ingresso = somaMeses(semestre, -6 * (periodo - 1 + (situacao === "trancado" ? 1 : 0)));
    return { ra: `${ingresso.slice(0, 4)}${proximo(E, "RA", 4)}`, nome, curso: codCurso, periodo, ingresso, situacao, bolsa };
  });

  E.estagios = ESTAGIOS.map(([n, filial, setor, prec, ini, fim, nota]) => {
    const e = { numero: proximo(E, "EST", 6), ra: E.alunos[n - 1].ra, filial, setor, preceptor: PRECEPTORES[prec],
                inicio: somaDias(hoje, ini), fim: somaDias(hoje, fim), status: "", nota,
                avaliadoEm: nota === null ? "" : somaDias(hoje, fim + 2) };
    e.status = statusEstagio(e, hoje);
    return e;
  });

  // Mensalidades do mês ANTERIOR já geradas (o mês atual é o que está esperando)
  const anterior = somaMeses(hoje, -1).slice(0, 7);
  const geradas = gravarMensalidades(E, anterior, planejarMensalidades(E), `${anterior}-01`);
  // A maioria já pagou (no vencimento ou antes); de cada 7, um ficou em aberto: é a inadimplência da faculdade
  geradas.forEach((g, i) => {
    if (i % 7 === 3) return;
    const t = E.se1.find(x => x.numero === g.numero);
    const data = somaDias(t.vencimento, -(i % 4));
    if (data > hoje) return;
    t.baixas.push({ sequencia: "01", data, valor: t.valor, juros: 0, desconto: 0, abatimento: t.valor });
    t.saldo = 0;
  });
}

// ---------- Rotas ----------
const enriquecerAluno = (E, a, hoje) => {
  const c = curso(E, a.curso) || {};
  const atual = E.estagios.find(e => e.ra === a.ra && emCampo(e, hoje));
  return { ...a, nomeCurso: c.nome || "", tipoCurso: c.tipo || "", duracaoSemestres: c.duracaoSemestres || 0,
           mensalidade: a.situacao === "ativo" && c.codigo ? valorMensalidade(c, a) : 0,
           estagio: atual ? { numero: atual.numero, filial: atual.filial, sigla: E.filiais[atual.filial].sigla,
                              setor: atual.setor, descricaoSetor: descCC(E, atual.filial, atual.setor), fim: atual.fim } : null };
};

const enriquecerEstagio = (E, e, hoje) => {
  const a = aluno(E, e.ra) || {};
  const c = curso(E, a.curso) || {};
  return { ...e, status: statusEstagio(e, hoje), nomeAluno: a.nome || "", curso: a.curso || "", nomeCurso: c.nome || "",
           periodo: a.periodo || 0, sigla: E.filiais[e.filial].sigla, descricaoSetor: descCC(E, e.filial, e.setor),
           limiteSetor: limiteSetor(E, e.filial, e.setor), emCampo: emCampo(e, hoje), diasParaFim: diasEntre(hoje, e.fim),
           aguardandoNota: !temNota(e) && e.fim < hoje, avaliavel: avaliavel(e, hoje) };
};

// Quadro de rodízio: cada setor analítico dos hospitais, com quantos estagiários estão lá HOJE e o limite
const ocupacaoSetores = (E, filiais, hoje) => filiais.flatMap(f =>
  Object.keys(E.ccs[f] || {}).filter(cc => !validaCC(E, f, cc)).map(cc => ({
    filial: f, sigla: E.filiais[f].sigla, setor: cc, descricao: descCC(E, f, cc), limite: limiteSetor(E, f, cc),
    emCampo: E.estagios.filter(e => e.filial === f && e.setor === cc && emCampo(e, hoje)).length
  })));

export const rotas = [
  {
    rota: "GET /api/hm/v1/cursos",
    descricao: "Cursos da faculdade (graduacao, residencia e pos) com vagas ocupadas e livres",
    fn: ({ E }) => ok({
      cursos: E.cursos.map(c => {
        const doCurso = E.alunos.filter(a => a.curso === c.codigo);
        const n = s => doCurso.filter(a => a.situacao === s).length;
        const ocupadas = matriculados(E, c.codigo);
        return { ...c, nomeTipo: TIPOS_CURSO[c.tipo] || c.tipo, ativos: n("ativo"), trancados: n("trancado"), formados: n("formado"),
                 ocupadas, livres: Math.max(0, c.vagas - ocupadas) };
      })
    })
  },
  {
    rota: "GET /api/hm/v1/alunos",
    papeis: ["academico", "financeiro"],
    descricao: "Alunos por curso, situacao ou busca por nome/RA, com mensalidade liquida e estagio atual",
    fn: ({ E, query, hoje }) => {
      const codCurso = texto(query.curso), situacao = texto(query.situacao), busca = semAcento(texto(query.busca));
      if (codCurso && !curso(E, codCurso)) return erro(404, `Curso ${codCurso} nao encontrado.`);
      if (situacao && !SITUACOES_ALUNO.includes(situacao)) return erro(400, "Parametro situacao deve ser ativo, trancado ou formado.");
      const alunos = E.alunos
        .filter(a => (!codCurso || a.curso === codCurso) && (!situacao || a.situacao === situacao) &&
                     (!busca || semAcento(a.nome).includes(busca) || a.ra.includes(busca)))
        .sort((a, b) => a.curso.localeCompare(b.curso) || a.nome.localeCompare(b.nome, "pt-BR"))
        .map(a => enriquecerAluno(E, a, hoje));
      return ok({ alunos, total: alunos.length });
    }
  },
  {
    rota: "POST /api/hm/v1/alunos",
    papeis: ["academico"],
    descricao: "Matricula um aluno num curso (so na unidade 04; curso existe e tem vaga)",
    fn: ctx => {
      const { E, corpo, hoje } = ctx;
      if (!ehObjeto(corpo)) return erro(400, "Corpo da requisicao nao eh um JSON valido.");
      if (typeof corpo.nome !== "string") return erro(400, "Informe o nome do aluno (texto).");
      if (typeof corpo.curso !== "string" || !corpo.curso.trim()) return erro(400, "Informe o curso (codigo).");
      if (corpo.periodo !== undefined && !Number.isInteger(corpo.periodo)) return erro(400, "periodo deve ser numero inteiro.");
      if (corpo.bolsa !== undefined && (typeof corpo.bolsa !== "number" || !Number.isFinite(corpo.bolsa))) return erro(400, "bolsa deve ser numero (0 a 100).");
      const nome = corpo.nome.trim().replace(/\s+/g, " "), codCurso = corpo.curso.trim();
      const periodo = corpo.periodo === undefined ? 1 : corpo.periodo, bolsa = corpo.bolsa === undefined ? 0 : corpo.bolsa;

      if (ctx.filial !== FACULDADE) return erro(422, "Matricula eh da faculdade: use a unidade 04.");
      if (nome.length < 5 || nome.length > 60 || !nome.includes(" ")) return erro(422, "Informe nome e sobrenome do aluno (5 a 60 caracteres).");
      const c = curso(E, codCurso);
      if (!c) return erro(422, `Curso ${codCurso} nao encontrado.`);
      if (periodo < 1 || periodo > c.duracaoSemestres) return erro(422, `Periodo deve ser de 1 a ${c.duracaoSemestres} no curso ${c.codigo}.`);
      if (!Number.isInteger(bolsa) || bolsa < 0 || bolsa > 100) return erro(422, "Bolsa deve ser um percentual inteiro de 0 a 100.");
      if (c.tipo === "residencia" && bolsa > 0) return erro(422, "Residente nao paga mensalidade: bolsa de desconto nao se aplica.");
      const dup = E.alunos.find(a => a.curso === c.codigo && a.situacao !== "formado" && semAcento(a.nome) === semAcento(nome));
      if (dup) return erro(409, `Ja existe aluno com este nome matriculado no curso ${c.codigo} (RA ${dup.ra}).`, { ra: dup.ra });
      const ocupadas = matriculados(E, c.codigo);
      if (ocupadas >= c.vagas) return erro(409, `Curso ${c.codigo} sem vagas (${ocupadas} de ${c.vagas} ocupadas).`);

      const novo = { ra: `${hoje.slice(0, 4)}${proximo(E, "RA", 4)}`, nome, curso: c.codigo, periodo, ingresso: hoje, situacao: "ativo", bolsa };
      E.alunos.push(novo);
      ctx.registro = `Matricula RA ${novo.ra} no curso ${c.codigo}, periodo ${periodo}${bolsa ? `, bolsa ${bolsa}%` : ""}`;
      return ok({ ra: novo.ra, mensagem: "Matricula gravada.", aluno: enriquecerAluno(E, novo, hoje) }, 201);
    }
  },
  {
    rota: "POST /api/hm/v1/alunos/:ra/situacao",
    papeis: ["academico"],
    descricao: "Tranca, reativa ou forma um aluno (formado nao volta; quem tem estagio aberto nao tranca)",
    fn: ctx => {
      const { E, params, corpo, hoje } = ctx;
      const a = aluno(E, params.ra);
      if (!a) return erro(404, `Aluno RA ${params.ra} nao encontrado.`);
      if (!ehObjeto(corpo) || !SITUACOES_ALUNO.includes(corpo.situacao)) return erro(400, "Informe a situacao: ativo, trancado ou formado.");
      if (ctx.filial !== FACULDADE) return erro(422, "Situacao do aluno eh da faculdade: use a unidade 04.");
      const nova = corpo.situacao, antes = a.situacao;
      if (nova === antes) return erro(409, `Aluno RA ${a.ra} ja esta ${antes}.`);
      if (antes === "formado") return erro(409, `Aluno RA ${a.ra} ja se formou: a situacao nao muda mais.`);
      if (nova === "formado" && antes !== "ativo") return erro(409, `Aluno RA ${a.ra} esta trancado: reative antes de formar.`);
      const c = curso(E, a.curso);
      if (nova === "formado" && a.periodo < c.duracaoSemestres)
        return erro(422, `Aluno RA ${a.ra} esta no periodo ${a.periodo} de ${c.duracaoSemestres}: so forma no ultimo periodo.`);
      const aberto = E.estagios.find(e => e.ra === a.ra && !temNota(e) && e.fim >= hoje);
      if (nova !== "ativo" && aberto)
        return erro(409, `Aluno RA ${a.ra} tem o estagio ${aberto.numero} em aberto. Avalie ou aguarde o fim antes de mudar a situacao.`,
                    { estagio: aberto.numero });
      a.situacao = nova;
      ctx.registro = `Aluno RA ${a.ra}: ${antes} -> ${nova}`;
      return ok({ ra: a.ra, situacao: nova, mensagem: "Situacao do aluno alterada." });
    }
  },
  {
    rota: "GET /api/hm/v1/estagios",
    papeis: ["academico", "assistencial"],
    descricao: "Estagios: num hospital, os estagiarios daquele hospital; na faculdade, todos. Com o quadro de vagas por setor",
    fn: ({ E, filial, query, hoje }) => {
      const status = texto(query.status);
      if (status && !STATUS_ESTAGIO.includes(status)) return erro(400, "Parametro status deve ser planejado, andamento ou concluido.");
      const noHospital = ehHospital(E, filial);
      const estagios = E.estagios
        .filter(e => !noHospital || e.filial === filial)
        .map(e => enriquecerEstagio(E, e, hoje))
        .filter(e => !status || e.status === status)
        .sort((a, b) => a.filial.localeCompare(b.filial) || a.setor.localeCompare(b.setor) || a.inicio.localeCompare(b.inicio));
      return ok({ escopo: noHospital ? "hospital" : "complexo", estagios,
                  ocupacao: ocupacaoSetores(E, noHospital ? [filial] : hospitais(E), hoje) });
    }
  },
  {
    rota: "POST /api/hm/v1/estagios",
    papeis: ["academico"],
    descricao: "Agenda um estagio num setor de hospital (aluno ativo, setor valido, limite do setor, sem sobrepor)",
    fn: ctx => {
      const { E, corpo, hoje } = ctx;
      if (!ehObjeto(corpo)) return erro(400, "Corpo da requisicao nao eh um JSON valido.");
      for (const c of ["ra", "setor", "preceptor", "inicio", "fim"])
        if (typeof corpo[c] !== "string" || !corpo[c].trim()) return erro(400, `Informe ${c} (texto).`);
      if (corpo.filial !== undefined && typeof corpo.filial !== "string") return erro(400, "filial deve ser texto (01, 02 ou 03).");
      const ra = corpo.ra.trim(), setor = corpo.setor.trim(), preceptor = corpo.preceptor.trim().replace(/\s+/g, " ");
      const inicio = corpo.inicio.trim(), fim = corpo.fim.trim();
      const filial = texto(corpo.filial) || (ehHospital(E, ctx.filial) ? ctx.filial : "");
      if (!filial) return erro(400, "Informe a filial do hospital do estagio (01, 02 ou 03).");
      if (!isoValido(inicio) || !isoValido(fim)) return erro(400, "Datas de inicio e fim no formato AAAA-MM-DD.");

      // 422: a regra recusou
      const a = aluno(E, ra);
      if (!a) return erro(422, `Aluno RA ${ra} nao encontrado.`);
      if (a.situacao !== "ativo") return erro(422, `Aluno RA ${ra} nao esta ativo (situacao ${a.situacao}).`);
      if (!ehHospital(E, filial)) return erro(422, `Unidade ${filial} nao eh hospital: estagio so nos hospitais 01, 02 e 03.`);
      const erroCC = validaCC(E, filial, setor);
      if (erroCC) return erro(422, erroCC);
      if (preceptor.length < 5 || preceptor.length > 60) return erro(422, "Informe o nome do preceptor (5 a 60 caracteres).");
      if (fim <= inicio) return erro(422, "A data de fim deve ser depois da data de inicio.");
      if (fim < hoje) return erro(422, "Este estagio ja terminou: so se agenda estagio que ainda nao acabou.");
      if (diasEntre(inicio, fim) > MAX_DIAS_ESTAGIO) return erro(422, `Estagio passa de ${MAX_DIAS_ESTAGIO} dias. Divida em rodizios.`);

      // 409: conflito com o que ja existe
      const periodo = { inicio, fim };
      const choque = E.estagios.find(e => e.ra === ra && sobrepoe(e, periodo));
      if (choque) return erro(409, `Aluno RA ${ra} ja tem o estagio ${choque.numero} de ${choque.inicio} a ${choque.fim} neste periodo.`,
                              { estagio: choque.numero });
      const limite = limiteSetor(E, filial, setor);
      const { pico, dia } = picoNoSetor(E, filial, setor, inicio, fim);
      if (pico >= limite)
        return erro(409, `Setor ${setor} da unidade ${filial} lotado: ${pico} estagiario(s) em ${dia}, limite de ${limite} ao mesmo tempo.`,
                    { limite, ocupados: pico, dia });

      const e = { numero: proximo(E, "EST", 6), ra, filial, setor, preceptor, inicio, fim, status: "", nota: null, avaliadoEm: "" };
      e.status = statusEstagio(e, hoje);
      E.estagios.push(e);
      ctx.registro = `Estagio ${e.numero}: RA ${ra} em ${filial}/${setor} de ${inicio} a ${fim}`;
      return ok({ numero: e.numero, mensagem: "Estagio gravado.", estagio: enriquecerEstagio(E, e, hoje) }, 201);
    }
  },
  {
    rota: "POST /api/hm/v1/estagios/:numero/avaliacao",
    papeis: ["academico"],
    descricao: "Lanca a nota do estagio (0 a 10), so quando termina em ate 7 dias ou ja terminou",
    fn: ctx => {
      const { E, params, corpo, hoje } = ctx;
      const e = E.estagios.find(x => x.numero === params.numero);
      if (!e) return erro(404, `Estagio ${params.numero} nao encontrado.`);
      if (!ehObjeto(corpo) || typeof corpo.nota !== "number" || !Number.isFinite(corpo.nota)) return erro(400, "Informe a nota (numero de 0 a 10).");
      if (corpo.nota < 0 || corpo.nota > 10 || arred(corpo.nota, 2) !== corpo.nota) return erro(422, "Nota deve ser de 0 a 10, com ate 2 casas.");
      if (temNota(e)) return erro(409, `Estagio ${e.numero} ja foi avaliado (nota ${e.nota}).`);
      if (e.inicio > hoje) return erro(409, `Estagio ${e.numero} ainda nao comecou (inicio em ${e.inicio}).`);
      const libera = somaDias(e.fim, -DIAS_AVISO);
      if (hoje < libera) return erro(409, `Estagio ${e.numero} termina em ${e.fim}: a nota so pode ser lancada a partir de ${libera}.`);
      e.nota = corpo.nota;
      e.avaliadoEm = hoje;
      e.status = "concluido";
      ctx.registro = `Estagio ${e.numero} (RA ${e.ra}) avaliado com nota ${e.nota}`;
      return ok({ numero: e.numero, nota: e.nota, mensagem: "Nota gravada.", estagio: enriquecerEstagio(E, e, hoje) });
    }
  },
  {
    rota: "POST /api/hm/v1/mensalidades/gerar",
    papeis: ["academico", "financeiro"],
    descricao: "Gera as mensalidades da competencia (titulos a receber SE1 da unidade 04), com o desconto da bolsa",
    fn: ctx => {
      const { E, filial, corpo, hoje } = ctx;
      if (!ehObjeto(corpo) || !competenciaValida(corpo.competencia)) return erro(400, "Informe a competencia no formato AAAA-MM.");
      const comp = corpo.competencia;
      if (filial !== FACULDADE) return erro(422, "Mensalidades sao da faculdade: gere na unidade 04.");
      const limite = somaMeses(hoje, 1).slice(0, 7), antiga = somaMeses(hoje, -12).slice(0, 7);
      if (comp > limite) return erro(422, `So eh possivel gerar ate a competencia ${limite}.`);
      if (comp < antiga) return erro(422, `Competencia ${comp} tem mais de 12 meses: lance pelo financeiro.`);
      const ja = titulosMens(E, comp);
      if (ja.length) return erro(409, `Mensalidades de ${comp} ja foram geradas (${ja.length} titulo(s), do ${ja[0].numero} em diante).`,
                                 { titulos: ja.length });
      const plano = planejarMensalidades(E);
      if (!plano.titulos.length) return erro(422, "Nenhum aluno ativo com mensalidade a pagar.");
      const titulos = gravarMensalidades(E, comp, plano, hoje);
      ctx.registro = `Mensalidades ${comp}: ${titulos.length} titulo(s), total ${plano.total.toFixed(2)}`;
      return ok({ competencia: comp, quantidade: titulos.length, total: plano.total, vencimento: `${comp}-${DIA_VENCIMENTO}`,
                  mensagem: "Mensalidades geradas.", titulos, isentos: plano.isentos }, 201);
    }
  },
  {
    rota: "GET /api/hm/v1/mensalidades",
    papeis: ["academico", "financeiro"],
    descricao: "Mensalidades de uma competencia (titulos SE1 com origem MENS); se ainda nao gerada, mostra a previa",
    fn: ({ E, query, hoje }) => {
      const comp = texto(query.competencia) || hoje.slice(0, 7);
      if (!competenciaValida(comp)) return erro(400, "Parametro competencia no formato AAAA-MM.");
      const situacao = t => (t.saldo <= 0 ? "pago" : t.saldo < t.valor ? "parcial" : t.vencimento < hoje ? "vencido" : "aberto");
      const titulos = titulosMens(E, comp).map(t => ({
        numero: t.numero, ra: t.ra || "", cliente: t.cliente, valor: t.valor, saldo: t.saldo, emissao: t.emissao,
        vencimento: t.vencimento, historico: t.historico, situacao: situacao(t)
      }));
      const geradas = [...agrupar(E.se1.filter(t => t.filial === FACULDADE && /^MENS \d{4}-\d{2}$/.test(t.origem || "")), t => t.origem.slice(5))]
        .map(([c, ts]) => ({ competencia: c, quantidade: ts.length, total: arred(somar(ts, t => t.valor)), emAberto: arred(somar(ts, t => t.saldo)) }))
        .sort((a, b) => b.competencia.localeCompare(a.competencia));
      const plano = titulos.length ? null : planejarMensalidades(E);
      return ok({
        competencia: comp, gerada: titulos.length > 0, titulos,
        total: arred(somar(titulos, t => t.valor)), emAberto: arred(somar(titulos, t => t.saldo)),
        recebido: arred(somar(titulos, t => t.valor - t.saldo)),
        previa: plano ? { quantidade: plano.titulos.length, total: plano.total, isentos: plano.isentos.length } : null,
        competencias: geradas
      });
    }
  },
  {
    rota: "GET /api/hm/v1/projetos",
    // assistencial e farmacia leem: a requisicao avulsa da unidade 04 pode debitar o material num projeto
    papeis: ["academico", "financeiro", "assistencial", "farmacia"],
    descricao: "Projetos de pesquisa com consumo de materiais (SD3), percentual da verba usada e situacao",
    fn: ({ E, hoje }) => {
      const projetos = E.projetos.map(p => resumoProjeto(E, p, hoje));
      const ativos = projetos.filter(p => p.status === "ativo");
      return ok({ projetos, verbaAtivos: arred(somar(ativos, p => p.orcamento)), consumoAtivos: arred(somar(ativos, p => p.consumo)) });
    }
  },
  {
    rota: "GET /api/hm/v1/projetos/:codigo",
    papeis: ["academico", "financeiro"],
    descricao: "Detalhe do projeto: consumo por material e os movimentos da SD3 com o codigo do projeto",
    fn: ({ E, params, hoje }) => {
      const p = projeto(E, params.codigo);
      if (!p) return erro(404, `Projeto ${params.codigo} nao encontrado.`);
      const linhas = linhasProjeto(E, p.codigo);
      const porProduto = [...agrupar(linhas, l => l.produto)].map(([cod, ls]) => {
        const prod = E.produtos[cod] || {};
        return { produto: cod, descricao: prod.desc || cod, unidade: prod.um || "", quantidade: arred(somar(ls, l => l.quantidade), 4),
                 custo: arred(somar(ls, l => l.custo)) };
      }).sort((a, b) => b.custo - a.custo);
      const movimentos = [...linhas].sort((a, b) => b.emissao.localeCompare(a.emissao) || b.doc.localeCompare(a.doc)).map(l => {
        const prod = E.produtos[l.produto] || {};
        return { doc: l.doc, emissao: l.emissao, filial: l.filial, centroCusto: l.cc, tm: l.tm, produto: l.produto, descricao: prod.desc || l.produto,
                 unidade: prod.um || "", lote: l.lote, quantidade: l.quantidade, custo: l.custo, origem: l.origem };
      });
      return ok({ ...resumoProjeto(E, p, hoje), porProduto, movimentos });
    }
  },
  {
    rota: "POST /api/hm/v1/projetos",
    papeis: ["academico"],
    descricao: "Cadastra um projeto de pesquisa na unidade 04 (centro de custo valido la, verba de materiais)",
    fn: ctx => {
      const { E, corpo, hoje } = ctx;
      if (!ehObjeto(corpo)) return erro(400, "Corpo da requisicao nao eh um JSON valido.");
      for (const c of ["titulo", "coordenador", "financiador", "centroCusto", "inicio", "fim"])
        if (typeof corpo[c] !== "string" || !corpo[c].trim()) return erro(400, `Informe ${c} (texto).`);
      if (typeof corpo.orcamento !== "number" || !Number.isFinite(corpo.orcamento)) return erro(400, "Informe o orcamento (numero, em reais).");
      const titulo = corpo.titulo.trim().replace(/\s+/g, " "), coordenador = corpo.coordenador.trim().replace(/\s+/g, " ");
      const financiador = corpo.financiador.trim(), cc = corpo.centroCusto.trim(), inicio = corpo.inicio.trim(), fim = corpo.fim.trim();
      if (!isoValido(inicio) || !isoValido(fim)) return erro(400, "Datas de inicio e fim no formato AAAA-MM-DD.");

      if (ctx.filial !== FACULDADE) return erro(422, "Projetos de pesquisa sao da faculdade: use a unidade 04.");
      if (titulo.length < 10 || titulo.length > 90) return erro(422, "O titulo deve ter de 10 a 90 caracteres.");
      if (coordenador.length < 5 || coordenador.length > 60) return erro(422, "Informe o coordenador (5 a 60 caracteres).");
      if (financiador.length > 60) return erro(422, "Financiador com no maximo 60 caracteres.");
      if (!(corpo.orcamento > 0) || corpo.orcamento > 1000000 || arred(corpo.orcamento) !== corpo.orcamento)
        return erro(422, "Orcamento de materiais deve ser maior que zero, ate 1.000.000, com ate 2 casas.");
      const erroCC = validaCC(E, FACULDADE, cc);
      if (erroCC) return erro(422, `${erroCC} (projetos sao da unidade 04)`);
      if (fim <= inicio) return erro(422, "A data de fim deve ser depois da data de inicio.");
      if (fim < hoje) return erro(422, "O projeto terminaria antes de hoje.");
      const dup = E.projetos.find(p => p.status !== "encerrado" && semAcento(p.titulo) === semAcento(titulo));
      if (dup) return erro(409, `Ja existe o projeto ${dup.codigo} com este titulo.`, { codigo: dup.codigo });

      const p = { codigo: `PRJ${proximo(E, "PRJ", 3)}`, titulo, coordenador, filial: FACULDADE, centroCusto: cc, financiador,
                  orcamento: corpo.orcamento, inicio, fim, status: "ativo" };
      E.projetos.push(p);
      ctx.registro = `Projeto ${p.codigo} cadastrado no CC ${cc}, verba de materiais ${p.orcamento.toFixed(2)}`;
      return ok({ codigo: p.codigo, mensagem: "Projeto gravado.", projeto: resumoProjeto(E, p, hoje) }, 201);
    }
  },
  {
    rota: "POST /api/hm/v1/projetos/:codigo/situacao",
    papeis: ["academico"],
    descricao: "Suspende, reativa ou encerra um projeto (encerrado nao volta)",
    fn: ctx => {
      const { E, params, corpo, hoje } = ctx;
      const p = projeto(E, params.codigo);
      if (!p) return erro(404, `Projeto ${params.codigo} nao encontrado.`);
      if (!ehObjeto(corpo) || !STATUS_PROJETO.includes(corpo.status)) return erro(400, "Informe o status: ativo, suspenso ou encerrado.");
      if (ctx.filial !== FACULDADE) return erro(422, "Projetos de pesquisa sao da faculdade: use a unidade 04.");
      const novo = corpo.status, antes = p.status;
      if (novo === antes) return erro(409, `Projeto ${p.codigo} ja esta ${antes}.`);
      if (antes === "encerrado") return erro(409, `Projeto ${p.codigo} esta encerrado: nao pode ser reativado nem suspenso.`);
      if (novo === "ativo" && p.fim < hoje) return erro(422, `O prazo do projeto ${p.codigo} terminou em ${p.fim}: encerre o projeto.`);
      p.status = novo;
      ctx.registro = `Projeto ${p.codigo}: ${antes} -> ${novo}`;
      return ok({ codigo: p.codigo, status: novo, mensagem: "Situacao do projeto alterada.", projeto: resumoProjeto(E, p, hoje) });
    }
  }
];

// ---------- Alertas e indicadores (o painel junta os de todos os domínios) ----------
export function alertas(E, filial, hoje) {
  const r = [];
  if (ehHospital(E, filial)) {
    const n = E.estagios.filter(e => e.filial === filial && emCampo(e, hoje)).length;
    if (n) r.push({ tom: "info", modulo: "Ensino", link: "#/ensino/estagios", texto: `${n} estagiário(s) da faculdade em campo neste hospital hoje` });
    return r;
  }
  if (filial !== FACULDADE) return r;
  for (const p of E.projetos.filter(x => x.status !== "encerrado")) {
    const s = resumoProjeto(E, p, hoje);
    if (s.usadoPct >= 100) r.push({ tom: "critico", modulo: "Pesquisa", link: `#/pesquisa/projeto/${p.codigo}`,
      texto: `Projeto ${p.codigo} passou da verba de materiais: ${pctTexto(s.usadoPct)} usado` });
    else if (s.usadoPct >= 85) r.push({ tom: "atencao", modulo: "Pesquisa", link: `#/pesquisa/projeto/${p.codigo}`,
      texto: `Projeto ${p.codigo} já usou ${pctTexto(s.usadoPct)} da verba de materiais` });
  }
  const comp = hoje.slice(0, 7);
  if (!titulosMens(E, comp).length && planejarMensalidades(E).titulos.length)
    r.push({ tom: "info", modulo: "Ensino", link: "#/ensino/mensalidades", texto: `Mensalidades de ${mesTexto(comp)} ainda não geradas` });
  const aAvaliar = E.estagios.filter(e => avaliavel(e, hoje)).length;
  if (aAvaliar) r.push({ tom: "info", modulo: "Ensino", link: "#/ensino/estagios",
    texto: `${aAvaliar} estágio(s) sem nota terminando em até ${DIAS_AVISO} dias (ou já terminados)` });
  return r;
}

export function indicadores(E, filial, hoje) {
  if (ehHospital(E, filial)) {
    const n = E.estagios.filter(e => e.filial === filial && emCampo(e, hoje)).length;
    return [{ rotulo: "Estagiários neste hospital", valor: n, detalhe: "da faculdade, em campo hoje", link: "#/ensino/estagios", destaque: true }];
  }
  if (filial !== FACULDADE) return [];
  const ativos = E.projetos.filter(p => p.status === "ativo");
  const verba = arred(somar(ativos, p => p.orcamento)), usado = arred(somar(ativos, p => consumoProjeto(E, p.codigo)));
  const pct = verba > 0 ? arred((usado / verba) * 100) : 0;
  const tom = pct >= 100 ? "critico" : pct >= 85 ? "atencao" : "";
  return [
    { rotulo: "Alunos ativos", valor: E.alunos.filter(a => a.situacao === "ativo").length, link: "#/ensino/alunos" },
    { rotulo: "Estagiários em campo", valor: E.estagios.filter(e => emCampo(e, hoje)).length, detalhe: "nos três hospitais", link: "#/ensino/estagios" },
    { rotulo: "Projetos ativos", valor: ativos.length, link: "#/pesquisa/projetos" },
    { rotulo: "Verba de pesquisa usada", valor: pct, formato: "pct", tom, destaque: true, link: "#/pesquisa/projetos",
      detalhe: `${moedaTexto(usado)} de ${moedaTexto(verba)} (projetos ativos)` }
  ];
}
