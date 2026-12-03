/*
 * Patrimônio (ativo fixo) por unidade: bens (SN1/SN3), depreciação linear e ordens de manutenção.
 * Como no Protheus:
 *   - cada bem tem plaqueta (código de 6 dígitos), grupo, centro de custo, valor e vida útil;
 *   - depreciação LINEAR mensal = valor / vida útil (meses); a acumulada nunca passa do valor;
 *     valor contábil = valor - acumulada (o ATFA050 calcula isso todo fim de mês);
 *   - baixa do bem (ATFA030) congela a depreciação na data da baixa.
 * Fluxo com o financeiro: manutenção EXTERNA concluída com custo > 0 gera título a pagar (criarTituloPagar).
 *
 * Exporta para o financeiro (custos por setor): depreciacao(bem, hoje) e depreciacaoPorCC(E, filial, hoje).
 */
import { ok, erro, proximo, arred, texto, ehObjeto, somar, chaveBusca, semAcento } from "../nucleo/util.js";
import { somaDias, somaMeses, diasEntre, isoValido } from "../nucleo/datas.js";
import { validaCC, descCC, criarTituloPagar, existe, fornecedorCompras } from "./cadastros.js";

export const id = "patrimonio";

// Grupos de bens e vida útil padrão (taxas usuais: equipamentos e móveis 10% a.a., informática e veículos 20% a.a.)
export const GRUPOS = {
  "Equipamento médico": 120,
  "Mobiliário": 120,
  "Informática": 60,
  "Veículo": 60
};
export const SITUACOES = ["ativo", "manutencao", "baixado"];
export const DIAS_PARADO = 7;         // alerta: equipamento parado em manutenção há mais de 7 dias
const MESES_PREVENTIVA = 6;           // próxima preventiva depois de concluir uma
const TAM_DESCRICAO = 60;
const TAM_MOTIVO = 120;

// Aceita o grupo com ou sem acento ("Equipamento medico" = "Equipamento médico"): quem chama a API pelo curl agradece
export const grupoCanonico = s => Object.keys(GRUPOS).find(g => chaveBusca(g) === chaveBusca(s)) || "";

// ---------- Depreciação linear ----------
// Meses completos entre duas datas (a depreciação entra mês a mês, a partir da aquisição).
// Fim de mês fecha o mês, como no somaMeses: de 31/01 a 28/02 já é 1 mês.
export function mesesCompletos(de, ate) {
  const [a1, m1, d1] = de.split("-").map(Number), [a2, m2, d2] = ate.split("-").map(Number);
  const fimDoMes = d2 === new Date(a2, m2, 0).getDate();
  return Math.max(0, (a2 - a1) * 12 + (m2 - m1) - (d2 < d1 && !fimDoMes ? 1 : 0));
}

export function depreciacao(b, hoje) {
  const ate = b.situacao === "baixado" && b.baixa ? b.baixa.data : hoje;
  const mensal = arred(b.valor / b.vidaUtilMeses);
  const meses = Math.min(b.vidaUtilMeses, mesesCompletos(b.aquisicao, ate));
  const totalmente = meses >= b.vidaUtilMeses;
  const acumulada = totalmente ? b.valor : Math.min(b.valor, arred(mensal * meses));
  return {
    taxaAnual: arred(1200 / b.vidaUtilMeses), mensal, meses, acumulada, contabil: arred(b.valor - acumulada),
    totalmenteDepreciado: totalmente,
    // quanto este bem pesa no custo do setor por mês (bem baixado ou já depreciado não pesa mais)
    mensalEmCurso: b.situacao === "baixado" || totalmente ? 0 : mensal
  };
}

// Depreciação do mês por centro de custo da unidade: { "120101": 1234.56, ... }
export function depreciacaoPorCC(E, filial, hoje) {
  const r = {};
  for (const b of (E.sn1 || []).filter(x => x.filial === filial)) {
    const m = depreciacao(b, hoje).mensalEmCurso;
    if (m > 0) r[b.centroCusto] = arred((r[b.centroCusto] || 0) + m);
  }
  return r;
}

// ---------- Semente ----------
const EQ = "Equipamento médico", MOB = "Mobiliário", INF = "Informática", VEI = "Veículo";
// [descrição, grupo, CC, meses desde a aquisição, valor (R$), fornecedor, próxima preventiva (dias a partir de hoje; null = sem plano), baixa?]
const BENS = {
  "01": [
    ["Monitor multiparamétrico 12 pol. (UTI, leito 1)", EQ, "120101", 30, 24800, "000004", 45],
    ["Ventilador pulmonar microprocessado", EQ, "120101", 41, 96500, "000004", -6],
    ["Bomba de infusão volumétrica", EQ, "140101", 19, 8900, "000004", 70],
    ["Desfibrilador bifásico com DEA", EQ, "130101", 55, 31200, "000004", 12],
    ["Mesa cirúrgica elétrica", EQ, "110201", 72, 142000, "000004", 25],
    ["Autoclave horizontal 360 L (CME)", EQ, "110201", 98, 214000, "000004", -11],
    ["Monitor multiparamétrico 12 pol. (sala de emergência)", EQ, "130101", 14, 25600, "000004", 90],
    ["Carro de emergência com gavetas", MOB, "130101", 36, 4800, "000001", null],
    ["Cama hospitalar elétrica", MOB, "140101", 28, 12900, "000001", null],
    ["Computador do posto de enfermagem", INF, "140101", 30, 4200, "000001", null],
    ["Ambulância de suporte avançado", VEI, "130101", 26, 318000, "", 20],
    ["Monitor multiparamétrico (modelo antigo)", EQ, "120101", 110, 19800, "000004", null,
      { dias: -60, motivo: "Obsolescência: fabricante não fornece mais peças de reposição" }]
  ],
  "02": [
    ["Incubadora neonatal de parede dupla (leito 1)", EQ, "220101", 22, 58900, "000004", 15],
    ["Incubadora neonatal de parede dupla (leito 2)", EQ, "220101", 22, 58900, "000004", -4],
    ["Incubadora de transporte neonatal", EQ, "220101", 47, 72000, "000004", 33],
    ["Berço aquecido de calor radiante", EQ, "220101", 35, 21500, "000004", 50],
    ["Ventilador pulmonar neonatal", EQ, "220101", 27, 88000, "000004", 8],
    ["Monitor multiparamétrico neonatal", EQ, "220101", 16, 23900, "000004", 64],
    ["Cardiotocógrafo", EQ, "210101", 44, 17400, "000004", -9],
    ["Mesa de parto PPP", EQ, "210101", 60, 38500, "000004", 40],
    ["Aparelho de fototerapia", EQ, "240101", 20, 9800, "000004", 75],
    ["Bomba de infusão de seringa", EQ, "230101", 12, 7600, "000004", 120],
    ["Computador da farmácia", INF, "250101", 66, 3900, "000001", null]
  ],
  "03": [
    ["Arco cirúrgico (arco em C) com intensificador de imagem", EQ, "310101", 38, 486000, "000004", 18],
    ["Máquina de hemodiálise (posto 1)", EQ, "340101", 50, 64500, "000004", -3],
    ["Máquina de hemodiálise (posto 2)", EQ, "340101", 50, 64500, "000004", 27],
    ["Máquina de hemodiálise (posto 3)", EQ, "340101", 13, 69800, "000004", 100],
    ["Sistema de osmose reversa da hemodiálise", EQ, "340101", 62, 128000, "000004", -15],
    ["Mesa cirúrgica ortopédica", EQ, "310101", 80, 168000, "000004", 36],
    ["Autoclave a vapor 150 L", EQ, "310101", 45, 96000, "000004", 54],
    ["Monitor multiparamétrico", EQ, "330101", 24, 24100, "000004", 80],
    ["Poltrona reclinável para hemodiálise", MOB, "340101", 50, 6900, "000001", null],
    ["Computador do ambulatório", INF, "320101", 21, 4300, "000001", null]
  ],
  "04": [
    ["Manequim de simulação adulto de alta fidelidade", EQ, "410101", 31, 365000, "000004", 22],
    ["Simulador de parto materno-fetal", EQ, "410101", 26, 148000, "000004", -8],
    ["Manequim pediátrico de simulação", EQ, "410101", 40, 92000, "000004", 47],
    ["Desfibrilador de treinamento (DEA)", EQ, "410101", 18, 3900, "000004", 140],
    ["Centrífuga refrigerada de bancada", EQ, "440101", 29, 41500, "000004", 13],
    ["Computadores do laboratório de informática (conjunto de 20)", INF, "420101", 34, 86000, "000001", null],
    ["Projetor multimídia do auditório", INF, "420101", 52, 7800, "000001", null],
    ["Carteiras e mesas da sala de aula 3 (conjunto)", MOB, "420101", 70, 24600, "000001", null],
    ["Micro-ônibus para transporte de estagiários", VEI, "490101", 44, 412000, "", 9]
  ]
};

// Ordens de manutenção: [unidade, índice do bem em BENS, abertura (dias), tipo, descrição, conclusão (dias) | null, custo, externa]
const MANUTENCOES = [
  ["01", 3, -40, "corretiva", "Troca da bateria e recalibração das pás", -35, 1850, true],
  ["01", 1, -9, "corretiva", "Alarme de alta pressão sem causa aparente; sensor de fluxo instável", null],
  ["01", 5, -3, "preventiva", "Preventiva semestral: vedação da porta e validação do ciclo", null],
  ["01", 8, -12, "corretiva", "Motor de elevação da cama travado", null],
  ["02", 0, -25, "corretiva", "Sensor de temperatura da pele com leitura errada", -21, 2400, true],
  ["02", 4, -2, "corretiva", "Falha no misturador de oxigênio (blender)", null],
  ["02", 6, -10, "corretiva", "Transdutor de ultrassom sem sinal", null],
  ["03", 2, -30, "corretiva", "Troca do filtro de linha e teste de condutividade", -29, 180, false],
  ["03", 1, -8, "corretiva", "Vazamento na bomba de sangue; alarme de pressão venosa", null],
  ["03", 6, -1, "preventiva", "Preventiva trimestral e teste de Bowie-Dick", null],
  ["04", 6, -20, "corretiva", "Lâmpada queimada", -18, 0, false],
  ["04", 1, -15, "corretiva", "Módulo de contrações uterinas sem resposta", null],
  ["04", 4, -4, "corretiva", "Ruído excessivo e desbalanceamento do rotor", null]
];

export function semente(E, hoje) {
  E.sn1 = [];
  E.manutencoes = [];
  E.seq.SN1 = Math.max(E.seq.SN1 || 0, 1001); // plaquetas a partir de 001001
  const codigos = {};
  for (const [filial, lista] of Object.entries(BENS)) {
    codigos[filial] = lista.map(([descricao, grupo, centroCusto, meses, valor, fornecedor, prev, baixa], i) => {
      const b = { filial, codigo: proximo(E, "SN1", 6), descricao, grupo, centroCusto,
                  aquisicao: somaDias(somaMeses(hoje, -meses), -(i % 9)), valor, vidaUtilMeses: GRUPOS[grupo],
                  fornecedor, situacao: "ativo", proximaPreventiva: prev === null ? "" : somaDias(hoje, prev) };
      if (baixa) { b.situacao = "baixado"; b.baixa = { data: somaDias(hoje, baixa.dias), motivo: baixa.motivo }; b.baixa.valorContabil = depreciacao(b, hoje).contabil; }
      E.sn1.push(b);
      return b.codigo;
    });
  }
  for (const [filial, i, abertura, tipo, descricao, conclusao, custo = 0, externa = false] of MANUTENCOES) {
    const bem = E.sn1.find(b => b.codigo === codigos[filial][i]);
    const m = { filial, numero: proximo(E, "MNT", 6), bem: bem.codigo, abertura: somaDias(hoje, abertura), tipo, descricao,
                status: conclusao === null ? "aberta" : "concluida", conclusao: conclusao === null ? "" : somaDias(hoje, conclusao),
                custo, externa, fornecedor: externa ? bem.fornecedor : "", titulo: "" };
    if (m.status === "aberta") bem.situacao = "manutencao";
    else if (externa && custo > 0) m.titulo = gerarTitulo(E, m, bem).numero;
    E.manutencoes.push(m);
  }
}

// Título a pagar da manutenção externa (vence no prazo do fornecedor)
function gerarTitulo(E, m, bem) {
  const prazo = (E.fornecedores[m.fornecedor] && E.fornecedores[m.fornecedor].prazo) || 30;
  return criarTituloPagar(E, { filial: m.filial, fornecedor: m.fornecedor, valor: m.custo, emissao: m.conclusao,
    vencimento: somaDias(m.conclusao, prazo), historico: `Manutenção ${m.tipo} do bem ${bem.codigo} (OS ${m.numero})`,
    origem: `Manutenção OS ${m.numero}` });
}

// ---------- Consultas ----------
const ordemAberta = (E, filial, codigo) => E.manutencoes.find(m => m.filial === filial && m.bem === codigo && m.status === "aberta");
const preventivaVencida = (E, b, hoje) => b.situacao !== "baixado" && !!b.proximaPreventiva && b.proximaPreventiva < hoje &&
  !E.manutencoes.some(m => m.filial === b.filial && m.bem === b.codigo && m.status === "aberta" && m.tipo === "preventiva");

function visaoBem(E, b, hoje) {
  const aberta = ordemAberta(E, b.filial, b.codigo);
  return { ...b, ...(b.baixa ? { baixa: { ...b.baixa } } : {}), descricaoCC: descCC(E, b.filial, b.centroCusto),
           nomeFornecedor: E.fornecedores[b.fornecedor] ? E.fornecedores[b.fornecedor].nome : "",
           depreciacao: depreciacao(b, hoje), preventivaVencida: preventivaVencida(E, b, hoje),
           ordemAberta: aberta ? aberta.numero : "" };
}

function visaoManutencao(E, m, hoje) {
  const b = E.sn1.find(x => x.filial === m.filial && x.codigo === m.bem);
  return { ...m, descricaoBem: b ? b.descricao : "", grupo: b ? b.grupo : "", centroCusto: b ? b.centroCusto : "",
           nomeFornecedor: E.fornecedores[m.fornecedor] ? E.fornecedores[m.fornecedor].nome : "",
           diasParado: diasEntre(m.abertura, m.status === "aberta" ? hoje : m.conclusao) };
}

// ---------- Alertas e indicadores ----------
export function alertas(E, filial, hoje) {
  const r = [];
  const parados = E.manutencoes.filter(m => m.filial === filial && m.status === "aberta" && diasEntre(m.abertura, hoje) > DIAS_PARADO);
  if (parados.length) r.push({ tom: "atencao", modulo: "Patrimônio", link: "#/patrimonio/manutencao",
    texto: `${parados.length} equipamento(s) parado(s) em manutenção há mais de ${DIAS_PARADO} dias` });
  const prev = E.sn1.filter(b => b.filial === filial && preventivaVencida(E, b, hoje));
  if (prev.length) r.push({ tom: "atencao", modulo: "Patrimônio", link: "#/patrimonio/bens",
    texto: `${prev.length} equipamento(s) com manutenção preventiva vencida` });
  return r;
}

export function indicadores(E, filial, hoje) {
  const bens = E.sn1.filter(b => b.filial === filial && b.situacao !== "baixado");
  const emManutencao = bens.filter(b => b.situacao === "manutencao").length;
  return [
    { rotulo: "Valor contábil do patrimônio", valor: arred(somar(bens, b => depreciacao(b, hoje).contabil)), formato: "moeda",
      link: "#/patrimonio/bens", detalhe: `${bens.length} bem(ns) ativo(s)` },
    { rotulo: "Equipamentos em manutenção", valor: emManutencao, tom: emManutencao ? "atencao" : "", link: "#/patrimonio/manutencao" }
  ];
}

// ---------- Rotas ----------
const PAPEIS_LER = ["financeiro", "suprimentos", "assistencial"];
const centavos = v => arred(v) === v;

export const rotas = [
  {
    rota: "GET /api/hm/v1/bens",
    papeis: PAPEIS_LER,
    descricao: "Bens do ativo fixo da unidade (SN1) com depreciacao linear, valor contabil e preventiva",
    fn: ({ E, filial, query, hoje }) => {
      const grupoQ = texto(query.grupo), situacao = texto(query.situacao);
      const grupo = grupoQ ? grupoCanonico(grupoQ) : "";
      if (grupoQ && !grupo) return erro(400, "Parametro grupo invalido. Use Equipamento medico, Mobiliario, Informatica ou Veiculo.");
      if (situacao && !SITUACOES.includes(situacao)) return erro(400, "Parametro situacao deve ser ativo, manutencao ou baixado.");
      const bens = E.sn1.filter(b => b.filial === filial && (!grupo || b.grupo === grupo) && (!situacao || b.situacao === situacao))
        .sort((a, b) => (a.situacao === "baixado") - (b.situacao === "baixado") || a.codigo.localeCompare(b.codigo))
        .map(b => visaoBem(E, b, hoje));
      const emUso = bens.filter(b => b.situacao !== "baixado");
      return ok({
        bens, grupos: Object.keys(GRUPOS),
        totais: { quantidade: emUso.length, valor: arred(somar(emUso, b => b.valor)),
                  acumulada: arred(somar(emUso, b => b.depreciacao.acumulada)), contabil: arred(somar(emUso, b => b.depreciacao.contabil)),
                  depreciacaoMensal: arred(somar(emUso, b => b.depreciacao.mensalEmCurso)) }
      });
    }
  },
  {
    rota: "POST /api/hm/v1/bens",
    papeis: ["financeiro"],
    descricao: "Cadastra um bem no ativo fixo (plaqueta automatica; centro de custo validado por U_HMVLDCC)",
    fn: ctx => {
      const { E, filial, corpo, hoje } = ctx;
      if (!ehObjeto(corpo)) return erro(400, "Corpo da requisicao nao eh um JSON valido.");
      for (const k of ["descricao", "grupo", "centroCusto", "aquisicao"])
        if (typeof corpo[k] !== "string" || !corpo[k].trim()) return erro(400, `Informe ${k} (texto).`);
      if (typeof corpo.valor !== "number" || !Number.isFinite(corpo.valor)) return erro(400, "Informe o valor de aquisicao (numero).");
      if (corpo.vidaUtilMeses !== undefined && (typeof corpo.vidaUtilMeses !== "number" || !Number.isFinite(corpo.vidaUtilMeses)))
        return erro(400, "vidaUtilMeses deve ser numero (meses).");
      for (const k of ["fornecedor", "proximaPreventiva"])
        if (corpo[k] !== undefined && typeof corpo[k] !== "string") return erro(400, `${k} deve ser texto.`);

      const descricao = corpo.descricao.trim(), grupo = grupoCanonico(corpo.grupo.trim()), cc = corpo.centroCusto.trim();
      const aquisicao = corpo.aquisicao.trim(), valor = corpo.valor, fornecedor = texto(corpo.fornecedor);
      const proximaPreventiva = texto(corpo.proximaPreventiva);
      if (descricao.length > TAM_DESCRICAO) return erro(422, `A descricao passa de ${TAM_DESCRICAO} caracteres.`);
      if (!grupo) return erro(422, "Grupo invalido. Use Equipamento medico, Mobiliario, Informatica ou Veiculo.");
      const erroCC = validaCC(E, filial, cc);
      if (erroCC) return erro(422, erroCC);
      if (!isoValido(aquisicao)) return erro(422, "Data de aquisicao invalida (use AAAA-MM-DD).");
      if (aquisicao > hoje) return erro(422, "A data de aquisicao nao pode ser futura.");
      if (!(valor > 0) || !centavos(valor)) return erro(422, "Valor de aquisicao invalido (maior que zero, ate 2 casas).");
      const vida = corpo.vidaUtilMeses === undefined ? GRUPOS[grupo] : corpo.vidaUtilMeses;
      if (!Number.isInteger(vida) || vida < 1 || vida > 600) return erro(422, "Vida util invalida (meses inteiros, de 1 a 600).");
      if (fornecedor && !fornecedorCompras(E, fornecedor)) return erro(422, `Fornecedor ${semAcento(fornecedor)} nao encontrado entre os fornecedores de compras.`);
      if (proximaPreventiva && !isoValido(proximaPreventiva)) return erro(422, "Data da proxima preventiva invalida (use AAAA-MM-DD).");

      const b = { filial, codigo: proximo(E, "SN1", 6), descricao, grupo, centroCusto: cc, aquisicao, valor, vidaUtilMeses: vida,
                  fornecedor, situacao: "ativo", proximaPreventiva };
      E.sn1.push(b);
      ctx.registro = `Bem ${b.codigo} cadastrado no centro de custo ${cc} (valor ${valor}, vida util ${vida} meses)`;
      return ok({ codigo: b.codigo, mensagem: "Bem cadastrado.", bem: visaoBem(E, b, hoje) }, 201);
    }
  },
  {
    rota: "POST /api/hm/v1/bens/:codigo/manutencoes",
    papeis: ["assistencial", "suprimentos", "financeiro"],
    descricao: "Abre uma ordem de manutencao (corretiva ou preventiva); o bem fica em manutencao",
    fn: ctx => {
      const { E, filial, corpo, params, hoje } = ctx;
      if (!ehObjeto(corpo)) return erro(400, "Corpo da requisicao nao eh um JSON valido.");
      if (typeof corpo.tipo !== "string" || !corpo.tipo.trim()) return erro(400, "Informe o tipo (corretiva ou preventiva).");
      if (typeof corpo.descricao !== "string" || !corpo.descricao.trim()) return erro(400, "Informe a descricao do problema ou do servico.");
      const b = E.sn1.find(x => x.filial === filial && x.codigo === params.codigo);
      if (!b) return erro(404, `Bem ${params.codigo} nao encontrado nesta unidade.`);
      const tipo = corpo.tipo.trim(), descricao = corpo.descricao.trim();
      if (!["corretiva", "preventiva"].includes(tipo)) return erro(422, "Tipo deve ser corretiva ou preventiva.");
      if (descricao.length > TAM_MOTIVO) return erro(422, `A descricao passa de ${TAM_MOTIVO} caracteres.`);
      const aberta = ordemAberta(E, filial, b.codigo);
      if (aberta) return erro(409, `O bem ${b.codigo} ja tem a ordem de manutencao ${aberta.numero} aberta.`, { numero: aberta.numero });
      if (b.situacao !== "ativo") return erro(409, `O bem ${b.codigo} nao esta ativo (situacao ${b.situacao}).`);

      const m = { filial, numero: proximo(E, "MNT", 6), bem: b.codigo, abertura: hoje, tipo, descricao, status: "aberta",
                  conclusao: "", custo: 0, externa: false, fornecedor: "", titulo: "" };
      E.manutencoes.push(m);
      b.situacao = "manutencao";
      ctx.registro = `Ordem de manutencao ${m.numero} (${tipo}) aberta para o bem ${b.codigo}`;
      return ok({ numero: m.numero, mensagem: "Ordem de manutencao aberta.", manutencao: visaoManutencao(E, m, hoje) }, 201);
    }
  },
  {
    rota: "GET /api/hm/v1/manutencoes",
    papeis: PAPEIS_LER,
    descricao: "Ordens de manutencao da unidade (status aberta, concluida ou todas), com dias parado",
    fn: ({ E, filial, query, hoje }) => {
      const status = texto(query.status) || "todas";
      if (!["aberta", "concluida", "todas"].includes(status)) return erro(400, "Parametro status deve ser aberta, concluida ou todas.");
      const lista = E.manutencoes.filter(m => m.filial === filial && (status === "todas" || m.status === status))
        .sort((a, b) => (a.status === "concluida") - (b.status === "concluida") || b.abertura.localeCompare(a.abertura) || b.numero.localeCompare(a.numero))
        .map(m => visaoManutencao(E, m, hoje));
      return ok({ manutencoes: lista });
    }
  },
  {
    rota: "POST /api/hm/v1/manutencoes/:numero/concluir",
    papeis: ["suprimentos", "financeiro"],
    descricao: "Conclui a ordem de manutencao; o bem volta a ativo. Externa com custo gera titulo a pagar (SE2)",
    fn: ctx => {
      const { E, filial, corpo, params, hoje } = ctx;
      if (!ehObjeto(corpo)) return erro(400, "Corpo da requisicao nao eh um JSON valido.");
      if (typeof corpo.custo !== "number" || !Number.isFinite(corpo.custo)) return erro(400, "Informe o custo da manutencao (numero; zero se nao houve).");
      if (corpo.externa !== undefined && typeof corpo.externa !== "boolean") return erro(400, "externa deve ser true ou false.");
      if (corpo.fornecedor !== undefined && typeof corpo.fornecedor !== "string") return erro(400, "fornecedor deve ser texto.");
      const m = E.manutencoes.find(x => x.filial === filial && x.numero === params.numero);
      if (!m) return erro(404, `Ordem de manutencao ${params.numero} nao encontrada nesta unidade.`);
      if (m.status !== "aberta") return erro(409, `A ordem de manutencao ${m.numero} ja foi concluida em ${m.conclusao}.`);
      const custo = corpo.custo, externa = !!corpo.externa, fornecedor = externa ? texto(corpo.fornecedor) : "";
      if (custo < 0 || !centavos(custo)) return erro(422, "Custo invalido (zero ou mais, ate 2 casas).");
      if (externa && !fornecedor) return erro(422, "Manutencao externa: informe o fornecedor que fez o servico.");
      if (fornecedor && !fornecedorCompras(E, fornecedor)) return erro(422, `Fornecedor ${semAcento(fornecedor)} nao encontrado entre os fornecedores de compras.`);
      const b = E.sn1.find(x => x.filial === filial && x.codigo === m.bem);

      // Tudo conferido: grava (ordem + bem + título). Se algo falhar daqui em diante, o roteador desfaz.
      Object.assign(m, { status: "concluida", conclusao: hoje, custo, externa, fornecedor });
      const t = externa && custo > 0 ? gerarTitulo(E, m, b) : null;
      if (t) m.titulo = t.numero;
      if (b.situacao === "manutencao") b.situacao = "ativo";
      if (m.tipo === "preventiva") b.proximaPreventiva = somaMeses(hoje, MESES_PREVENTIVA);
      ctx.registro = `Ordem de manutencao ${m.numero} concluida (bem ${b.codigo})${t ? `, titulo a pagar ${t.numero}` : ""}`;
      return ok({
        numero: m.numero, bem: b.codigo, situacaoBem: b.situacao, proximaPreventiva: b.proximaPreventiva,
        titulo: t ? { numero: t.numero, fornecedor: t.fornecedor, valor: t.valor, vencimento: t.vencimento } : null,
        mensagem: t ? "Manutencao concluida. Titulo a pagar gerado." : "Manutencao concluida."
      }, t ? 201 : 200); // 201 so quando nasce o titulo a pagar
    }
  },
  {
    rota: "POST /api/hm/v1/bens/:codigo/baixa",
    papeis: ["financeiro"],
    descricao: "Baixa do bem (venda, perda, obsolescencia): a depreciacao para na data da baixa",
    fn: ctx => {
      const { E, filial, corpo, params, hoje } = ctx;
      if (!ehObjeto(corpo)) return erro(400, "Corpo da requisicao nao eh um JSON valido.");
      if (typeof corpo.motivo !== "string" || !corpo.motivo.trim()) return erro(400, "Informe o motivo da baixa (texto).");
      const b = E.sn1.find(x => x.filial === filial && x.codigo === params.codigo);
      if (!b) return erro(404, `Bem ${params.codigo} nao encontrado nesta unidade.`);
      const motivo = corpo.motivo.trim();
      if (motivo.length > TAM_MOTIVO) return erro(422, `O motivo passa de ${TAM_MOTIVO} caracteres.`);
      if (b.situacao === "baixado") return erro(409, `O bem ${b.codigo} ja foi baixado em ${b.baixa.data}.`);
      const aberta = ordemAberta(E, filial, b.codigo);
      if (aberta || b.situacao === "manutencao")
        return erro(409, `O bem ${b.codigo} esta em manutencao${aberta ? ` (ordem ${aberta.numero})` : ""}: conclua a ordem antes da baixa.`);

      const contabil = depreciacao(b, hoje).contabil;
      b.situacao = "baixado";
      b.baixa = { data: hoje, motivo, valorContabil: contabil };
      ctx.registro = `Baixa do bem ${b.codigo} (valor contabil ${contabil})`;
      return ok({ codigo: b.codigo, valorContabil: contabil, mensagem: "Bem baixado do ativo fixo.", bem: visaoBem(E, b, hoje) });
    }
  }
];
