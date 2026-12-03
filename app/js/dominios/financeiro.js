/*
 * Financeiro e custos por unidade (filial).
 *   SE1 contas a receber | SE2 contas a pagar | baixa (FINA070 / FINA080, movimento na SE5) | fluxo de caixa (FINC020)
 *   Custos: consumo da SD3 (TM 501 a 998, sem estorno) por centro de custo (CTT), produto ou tipo,
 *           comparação entre unidades e verba de materiais dos projetos de pesquisa.
 *
 * Os títulos nascem por criarTituloReceber / criarTituloPagar (cadastros.js). Outros módulos também criam:
 * alta (SE1), mensalidades (SE1), nota de entrada (SE2), manutenção externa (SE2). Aqui ninguém supõe
 * ser o único a gravar: o número vem sempre de proximo().
 *
 * Baixa: valor = quanto entrou/saiu do caixa. O saldo do título cai em (valor - juros + desconto).
 *   Ex.: saldo 1.000, juros 20, desconto 0 -> pagar 1.020 quita o título.
 */
import { ok, erro, arred, texto, ehObjeto, somar, diasDaQuery, agrupar } from "../nucleo/util.js";
import { somaDias, somaMeses, diasEntre, isoValido } from "../nucleo/datas.js";
import { criarTituloPagar, criarTituloReceber, descCC } from "./cadastros.js";
import { consumoProjeto } from "./academico.js";
import { depreciacaoPorCC } from "./patrimonio.js";
import { folhaDe } from "./rh.js";

export const id = "financeiro";

export const DIAS_AVISO_PAGAR = 3;     // alerta: títulos a pagar que vencem em até 3 dias
const STATUS = ["aberto", "vencido", "baixado", "todos"];
const AGRUPAMENTOS = ["cc", "produto", "tipo"];
const TIPOS = { MC: "Material de consumo", ME: "Medicamento" };

// ---------- Semente: carteira dos últimos 60 dias (vencimentos de -20 a +40 dias) ----------
function sorteador(seed) {
  let s = seed;
  return () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
}

const PARTICULARES = ["Helena Moraes Teixeira", "Rogério Batista Lins", "Camila Ferraz Duarte", "Joaquim Prates Viana",
                      "Lúcia Almeida Rocha", "Tiago Nunes Bastos", "Aurora Siqueira Campos", "Vicente Lobo Andrade"];
// [cliente, valor mínimo, valor máximo, prazo (dias), histórico]
const CLIENTES = [
  ["SUS", 18000, 90000, 30, "Faturamento SUS: produção de internações (AIH)"],
  ["Plano Modelo Saúde", 6000, 45000, 30, "Faturamento de guias de internação e SADT"],
  ["Convênio Exemplo", 4000, 30000, 45, "Faturamento de contas de convênio"],
  ["", 900, 12000, 10, "Conta hospitalar de paciente particular"]
];
// [valor mínimo, valor máximo, histórico] por fornecedor
const COMPRAS = {
  "000001": [3000, 28000, "Materiais hospitalares"],
  "000002": [5000, 40000, "Medicamentos"],
  "000003": [1500, 9000, "Rouparia e campos cirúrgicos"],
  "000004": [2500, 35000, "Contrato de manutenção de equipamentos"],
  "000005": [1800, 12000, "Fios de sutura e materiais cirúrgicos"]
};
const VENC_RECEBER = [-19, -15, -11, -8, -5, -2, 1, 4, 9, 14, 20, 27, 34, 39];
const VENC_PAGAR = [-17, -12, -6, -3, -1, 2, 3, 8, 13, 19, 26, 33, 38];
// O que aconteceu com cada título já vencido (em ciclo): baixado, vencido sem pagar, pago em parte
const PASSADO = ["baixado", "vencido", "parcial", "baixado", "baixado", "vencido"];

export function semente(E, hoje) {
  const sorte = sorteador(20261204);
  const entre = (min, max) => arred(min + (max - min) * sorte());
  const emissaoDe = (venc, prazo) => Math.min(-1, Math.max(-60, venc - prazo));
  let nf = 18300;

  // Grava as baixas da semente do mesmo jeito que a rota (sequência, data, juros, abatimento)
  const baixaSemente = (t, data, valor, juros = 0) => {
    const abatimento = arred(valor - juros);
    t.baixas.push({ sequencia: String(t.baixas.length + 1).padStart(2, "0"), data, valor: arred(valor), juros, desconto: 0, abatimento });
    t.saldo = arred(t.saldo - abatimento);
  };
  const historia = (t, venc, i, juroDia) => {
    const tipo = venc < 0 ? PASSADO[i % PASSADO.length] : i % 5 === 3 ? "parcial" : i % 7 === 2 ? "baixado" : "aberto";
    const emissao = diasEntre(hoje, t.emissao);
    if (tipo === "baixado") {
      const atraso = venc < 0 ? Math.min(-venc - 1, i % 4) : 0;     // pago no vencimento ou até 3 dias depois (nunca no futuro)
      const dia = venc < 0 ? venc + atraso : Math.max(emissao, -1);  // a vencer: pago antecipado, ontem
      const juros = arred(t.valor * juroDia * atraso);
      baixaSemente(t, somaDias(hoje, dia), arred(t.saldo + juros), juros);
    } else if (tipo === "parcial") {
      baixaSemente(t, somaDias(hoje, Math.max(emissao, Math.min(venc, -1))), arred(t.valor * (0.3 + 0.3 * sorte())));
    }
  };

  for (const [filial, f] of Object.entries(E.filiais)) {
    const faculdade = f.tipo === "faculdade";
    // ----- SE1: a faculdade recebe sobretudo mensalidades (módulo acadêmico); aqui só alguns serviços avulsos
    if (faculdade) {
      const avulsos = [
        ["Convênio Exemplo", "Curso de atualização em urgência e emergência (turma fechada)", 18600, -30, 12],
        ["Plano Modelo Saúde", "Locação do laboratório de simulação para treinamento", 9400, -36, -6],
        ["Débora Quintana Reis", "Inscrição em curso de extensão", 850, -24, -14]
      ];
      avulsos.forEach(([cliente, historico, valor, emissao, venc], i) => {
        const t = criarTituloReceber(E, { filial, cliente, valor, emissao: somaDias(hoje, emissao), vencimento: somaDias(hoje, venc),
                                          historico, origem: "Carga inicial" });
        if (i === 2) baixaSemente(t, somaDias(hoje, venc), valor);
      });
    } else {
      VENC_RECEBER.forEach((venc, i) => {
        const [nome, min, max, prazo, historico] = CLIENTES[(i + Number(filial)) % CLIENTES.length];
        const cliente = nome || PARTICULARES[(i + Number(filial) * 3) % PARTICULARES.length]; // particular: o paciente paga (como na alta)
        const t = criarTituloReceber(E, { filial, cliente, valor: entre(min, max), emissao: somaDias(hoje, emissaoDe(venc, prazo)),
                                          vencimento: somaDias(hoje, venc), historico, origem: "Carga inicial" });
        historia(t, venc, i, 0.00033); // juros de mora de 1% ao mês
      });
    }
    // ----- SE2: compras e serviços dos fornecedores do cadastro
    const fornecedores = Object.keys(E.fornecedores).filter(c => COMPRAS[c]);
    const vencs = faculdade ? VENC_PAGAR.filter((_, i) => i % 2 === 0) : VENC_PAGAR;
    vencs.forEach((venc, i) => {
      const cod = faculdade ? ["000001", "000003", "000004"][i % 3] : fornecedores[(i + Number(filial)) % fornecedores.length];
      const [min, max, oque] = COMPRAS[cod];
      const prazo = E.fornecedores[cod].prazo || 30;
      const t = criarTituloPagar(E, { filial, fornecedor: cod, valor: entre(faculdade ? min / 2 : min, faculdade ? max / 3 : max),
        emissao: somaDias(hoje, emissaoDe(venc, prazo)), vencimento: somaDias(hoje, venc),
        historico: `${oque} (NF ${nf++})`, origem: "Carga inicial" });
      historia(t, venc, i + Number(filial), 0.0002);
    });
  }
}

// ---------- Situação de um título ----------
// aberto = tem saldo e ainda não venceu | vencido = tem saldo e já venceu | baixado = saldo zero
export const statusTitulo = (t, hoje) => (t.saldo <= 0 ? "baixado" : t.vencimento < hoje ? "vencido" : "aberto");
// No filtro, "aberto" quer dizer "em aberto" (com saldo): inclui os vencidos, como no Protheus
const passaFiltro = (t, filtro, hoje) => {
  const s = statusTitulo(t, hoje);
  return filtro === "todos" || s === filtro || (filtro === "aberto" && s === "vencido");
};

function visaoTitulo(E, t, hoje) {
  const status = statusTitulo(t, hoje);
  const v = { ...t, baixas: t.baixas.map(b => ({ ...b })), status, parcial: status !== "baixado" && t.baixas.length > 0,
              diasAtraso: status === "vencido" ? diasEntre(t.vencimento, hoje) : 0,
              diasParaVencer: status === "aberto" ? diasEntre(hoje, t.vencimento) : 0 };
  if (t.fornecedor !== undefined) v.nomeFornecedor = E.fornecedores[t.fornecedor] ? E.fornecedores[t.fornecedor].nome : "";
  return v;
}

function listar(colecao) {
  return ({ E, filial, query, hoje }) => {
    const filtro = texto(query.status) || "aberto";
    if (!STATUS.includes(filtro)) return erro(400, "Parametro status deve ser aberto, vencido, baixado ou todos.");
    const daUnidade = E[colecao].filter(t => t.filial === filial);
    const titulos = daUnidade.filter(t => passaFiltro(t, filtro, hoje))
      .sort((a, b) => a.vencimento.localeCompare(b.vencimento) || a.numero.localeCompare(b.numero))
      .map(t => visaoTitulo(E, t, hoje));
    const emAberto = daUnidade.filter(t => t.saldo > 0);
    const vencidos = emAberto.filter(t => t.vencimento < hoje);
    return ok({
      status: filtro, titulos,
      totais: { quantidade: titulos.length, valor: arred(somar(titulos, t => t.valor)), saldo: arred(somar(titulos, t => t.saldo)),
                emAberto: arred(somar(emAberto, t => t.saldo)), vencido: arred(somar(vencidos, t => t.saldo)), quantidadeVencidos: vencidos.length }
    });
  };
}

// ---------- Baixa (FINA070 a receber / FINA080 a pagar) ----------
function baixar(colecao, rotulo) {
  return ctx => {
    const { E, filial, params, corpo, hoje } = ctx;
    // 400: pedido mal formado
    if (!ehObjeto(corpo)) return erro(400, "Corpo da requisicao nao eh um JSON valido.");
    if (typeof corpo.valor !== "number" || !Number.isFinite(corpo.valor)) return erro(400, "Informe o valor da baixa (numero).");
    for (const k of ["juros", "desconto"])
      if (corpo[k] !== undefined && corpo[k] !== null && (typeof corpo[k] !== "number" || !Number.isFinite(corpo[k])))
        return erro(400, `${k} deve ser numero.`);
    if (corpo.data !== undefined && corpo.data !== null && typeof corpo.data !== "string")
      return erro(400, "data deve ser texto no formato AAAA-MM-DD.");
    // 404: o título precisa ser DESTA unidade
    const t = E[colecao].find(x => x.filial === filial && x.numero === params.numero);
    if (!t) return erro(404, `Titulo ${rotulo} ${params.numero} nao encontrado nesta unidade.`);
    // 409: o estado não permite
    if (t.saldo <= 0) return erro(409, `Titulo ${t.numero} ja esta baixado (saldo zero).`);
    // 422: a regra recusou
    const valor = corpo.valor, juros = corpo.juros || 0, desconto = corpo.desconto || 0, data = texto(corpo.data) || hoje;
    if (!(valor > 0) || arred(valor) !== valor) return erro(422, "Valor da baixa invalido (maior que zero, ate 2 casas).");
    if (juros < 0 || arred(juros) !== juros) return erro(422, "Juros invalidos (zero ou mais, ate 2 casas).");
    if (desconto < 0 || arred(desconto) !== desconto) return erro(422, "Desconto invalido (zero ou mais, ate 2 casas).");
    if (!isoValido(data)) return erro(422, "Data da baixa invalida (use AAAA-MM-DD).");
    if (data > hoje) return erro(422, "A data da baixa nao pode ser futura.");
    if (data < t.emissao) return erro(422, `A data da baixa nao pode ser anterior a emissao do titulo (${t.emissao}).`);
    const maximo = arred(t.saldo + juros - desconto);
    if (valor > maximo)
      return erro(422, `Valor maior que o saldo do titulo: saldo ${t.saldo} + juros ${juros} - desconto ${desconto} = ${maximo}.`,
                  { saldo: t.saldo, maximo });
    const abatimento = arred(valor - juros + desconto);
    if (abatimento <= 0) return erro(422, "O valor precisa ser maior que os juros menos o desconto.");

    // Tudo conferido: grava a baixa (o movimento da SE5) e abate o saldo
    const baixa = { sequencia: String(t.baixas.length + 1).padStart(2, "0"), data, valor, juros, desconto, abatimento };
    t.baixas.push(baixa);
    t.saldo = arred(t.saldo - abatimento);
    ctx.registro = `Baixa ${baixa.sequencia} do titulo ${rotulo} ${t.numero}: valor ${valor}, saldo ${t.saldo}`;
    return ok({ numero: t.numero, saldo: t.saldo, status: statusTitulo(t, hoje), baixa,
                mensagem: t.saldo === 0 ? "Titulo baixado por completo." : "Baixa parcial gravada. O titulo continua com saldo." }, 201);
  };
}

// ---------- Fluxo de caixa: o que entra e o que sai, semana a semana ----------
export function fluxoCaixa(E, filial, hoje, dias) {
  const ate = somaDias(hoje, dias);
  const semanas = [{ rotulo: "Em atraso", inicio: "", fim: somaDias(hoje, -1), receber: 0, pagar: 0 }];
  for (let d = 0; d <= dias; d += 7)
    semanas.push({ rotulo: `Semana ${semanas.length}`, inicio: somaDias(hoje, d), fim: somaDias(hoje, Math.min(d + 6, dias)), receber: 0, pagar: 0 });
  const somarEm = (colecao, campo) => {
    for (const t of E[colecao]) {
      if (t.filial !== filial || t.saldo <= 0 || t.vencimento > ate) continue;
      const k = t.vencimento < hoje ? 0 : 1 + Math.floor(diasEntre(hoje, t.vencimento) / 7);
      semanas[k][campo] = arred(semanas[k][campo] + t.saldo);
    }
  };
  somarEm("se1", "receber");
  somarEm("se2", "pagar");
  let acumulado = 0;
  for (const s of semanas) {
    s.liquido = arred(s.receber - s.pagar);
    s.acumulado = acumulado = arred(acumulado + s.liquido);
  }
  return {
    dias, de: hoje, ate, semanas, consideraAtrasados: true,
    totais: { receber: arred(somar(semanas, s => s.receber)), pagar: arred(somar(semanas, s => s.pagar)), saldoProjetado: acumulado }
  };
}

// ---------- Custos: consumo da SD3 ----------
export const ehConsumo = l => l.tm >= "501" && l.tm <= "998" && !l.estorno;
const consumoDe = (E, filial, desde) => E.sd3.filter(l => l.filial === filial && l.emissao >= desde && ehConsumo(l));

function agruparConsumo(E, filial, linhas, por) {
  const chave = { cc: l => l.cc || "", produto: l => l.produto, tipo: l => (E.produtos[l.produto] || {}).tipo || "" }[por];
  return [...agrupar(linhas, chave)].map(([k, ls]) => {
    const g = { chave: k, valor: arred(somar(ls, l => l.custo)), linhas: ls.length };
    if (por === "cc") g.descricao = descCC(E, filial, k) || (k ? k : "Sem centro de custo");
    if (por === "tipo") g.descricao = TIPOS[k] || k;
    if (por === "produto") {
      const p = E.produtos[k] || {};
      Object.assign(g, { descricao: p.desc || k, tipo: p.tipo || "", unidade: p.um || "", quantidade: arred(somar(ls, l => l.quantidade), 4) });
    }
    return g;
  }).sort((a, b) => b.valor - a.valor || a.chave.localeCompare(b.chave));
}

// ---------- Alertas e indicadores ----------
export function alertas(E, filial, hoje) {
  const r = [];
  const receber = E.se1.filter(t => t.filial === filial && t.saldo > 0);
  const pagar = E.se2.filter(t => t.filial === filial && t.saldo > 0);
  const pagarVencidos = pagar.filter(t => t.vencimento < hoje);
  const limite = somaDias(hoje, DIAS_AVISO_PAGAR);
  const pagarLogo = pagar.filter(t => t.vencimento >= hoje && t.vencimento <= limite);
  const receberVencidos = receber.filter(t => t.vencimento < hoje);
  const reais = v => `R$ ${arred(v).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  if (pagarVencidos.length) r.push({ tom: "critico", modulo: "Financeiro", link: "#/financeiro/pagar",
    texto: `${pagarVencidos.length} título(s) a pagar vencido(s): ${reais(somar(pagarVencidos, t => t.saldo))}` });
  if (receberVencidos.length) r.push({ tom: "atencao", modulo: "Financeiro", link: "#/financeiro/receber",
    texto: `${receberVencidos.length} título(s) a receber vencido(s): ${reais(somar(receberVencidos, t => t.saldo))}` });
  if (pagarLogo.length) r.push({ tom: "info", modulo: "Financeiro", link: "#/financeiro/pagar",
    texto: `${pagarLogo.length} título(s) a pagar vencem em até ${DIAS_AVISO_PAGAR} dias: ${reais(somar(pagarLogo, t => t.saldo))}` });
  return r;
}

export function indicadores(E, filial, hoje) {
  const receber = E.se1.filter(t => t.filial === filial && t.saldo > 0);
  const emAberto = arred(somar(receber, t => t.saldo));
  const vencido = arred(somar(receber.filter(t => t.vencimento < hoje), t => t.saldo));
  const limite = somaDias(hoje, 30);
  const pagar30 = arred(somar(E.se2.filter(t => t.filial === filial && t.saldo > 0 && t.vencimento <= limite), t => t.saldo));
  const inadimplencia = emAberto > 0 ? arred((vencido / emAberto) * 100) : 0;
  return [
    { rotulo: "A receber em aberto", valor: emAberto, formato: "moeda", destaque: true, link: "#/financeiro/receber",
      detalhe: `${receber.length} título(s)` },
    { rotulo: "A pagar em 30 dias", valor: pagar30, formato: "moeda", link: "#/financeiro/pagar", detalhe: "inclui os vencidos" },
    { rotulo: "Inadimplência", valor: inadimplencia, formato: "pct", tom: inadimplencia >= 20 ? "critico" : inadimplencia >= 10 ? "atencao" : "",
      link: "#/financeiro/receber", detalhe: "saldo vencido sobre o saldo em aberto" }
  ];
}

// ---------- Rotas ----------
export const rotas = [
  {
    rota: "GET /api/hm/v1/titulos-receber",
    papeis: ["financeiro"],
    descricao: "Titulos a receber (SE1) da unidade. status: aberto (inclui vencidos), vencido, baixado ou todos",
    fn: listar("se1")
  },
  {
    rota: "GET /api/hm/v1/titulos-pagar",
    papeis: ["financeiro"],
    descricao: "Titulos a pagar (SE2) da unidade. status: aberto (inclui vencidos), vencido, baixado ou todos",
    fn: listar("se2")
  },
  {
    rota: "POST /api/hm/v1/titulos-receber/:numero/baixa",
    papeis: ["financeiro"],
    descricao: "Baixa (recebimento) total ou parcial de um titulo a receber, com juros e desconto (FINA070)",
    fn: baixar("se1", "a receber")
  },
  {
    rota: "POST /api/hm/v1/titulos-pagar/:numero/baixa",
    papeis: ["financeiro"],
    descricao: "Baixa (pagamento) total ou parcial de um titulo a pagar, com juros e desconto (FINA080)",
    fn: baixar("se2", "a pagar")
  },
  {
    rota: "GET /api/hm/v1/fluxo-caixa",
    papeis: ["financeiro"],
    descricao: "Fluxo de caixa: titulos em aberto a receber e a pagar por semana e saldo projetado (FINC020)",
    fn: ({ E, filial, query, hoje }) => {
      const dias = diasDaQuery(query, 30);
      if (dias === null) return erro(400, "Parametro dias deve ser inteiro entre 0 e 365.");
      return ok(fluxoCaixa(E, filial, hoje, dias));
    }
  },
  {
    rota: "GET /api/hm/v1/custos",
    papeis: ["financeiro", "suprimentos"],
    descricao: "Custo de consumo da unidade (SD3, TM 501 a 998, sem estorno) por centro de custo, produto ou tipo; por setor, tambem depreciacao e pessoal do mes",
    fn: ({ E, filial, query, hoje, papel }) => {
      const dias = diasDaQuery(query, 30);
      if (dias === null) return erro(400, "Parametro dias deve ser inteiro entre 0 e 365.");
      const por = texto(query.agrupar) || "cc";
      if (!AGRUPAMENTOS.includes(por)) return erro(400, "Parametro agrupar deve ser cc, produto ou tipo.");
      const desde = somaDias(hoje, -dias);
      const linhas = consumoDe(E, filial, desde);
      const r = { dias, de: desde, ate: hoje, agrupar: por, total: arred(somar(linhas, l => l.custo)), grupos: agruparConsumo(E, filial, linhas, por) };
      if (por === "cc") {
        // Depreciação do mês dos bens de cada setor (patrimônio): o outro pedaço do custo do setor
        const dep = depreciacaoPorCC(E, filial, hoje);
        const porCC = Object.entries(dep).map(([cc, valor]) => ({ chave: cc, descricao: descCC(E, filial, cc), valor }))
          .sort((a, b) => b.valor - a.valor);
        r.depreciacaoMensal = { total: arred(somar(porCC, d => d.valor)), porCC };
        // Pessoal: custo da empresa (bruto + FGTS + patronal) da folha do mês passado, por setor. So Financeiro e Gestao (LGPD)
        if (["financeiro", "gestor"].includes(papel)) {
          const competencia = somaMeses(hoje.slice(0, 7) + "-01", -1).slice(0, 7);
          const f = folhaDe(E, filial, competencia);
          r.pessoalMensal = { competencia, status: f.status, total: f.totais.custoEmpresa,
            porCC: f.porCC.map(c => ({ chave: c.centroCusto, descricao: c.descricao, valor: c.custoEmpresa, funcionarios: c.funcionarios })) };
        }
      }
      return ok(r);
    }
  },
  {
    rota: "GET /api/hm/v1/custos/complexo",
    papeis: ["financeiro"],
    descricao: "Custo de consumo de cada unidade do complexo, separado em material de consumo (MC) e medicamento (ME)",
    fn: ({ E, query, hoje }) => {
      const dias = diasDaQuery(query, 30);
      if (dias === null) return erro(400, "Parametro dias deve ser inteiro entre 0 e 365.");
      const desde = somaDias(hoje, -dias);
      const unidades = Object.entries(E.filiais).map(([filial, f]) => {
        const linhas = consumoDe(E, filial, desde);
        const porTipo = tipo => arred(somar(linhas.filter(l => (E.produtos[l.produto] || {}).tipo === tipo), l => l.custo));
        return { filial, sigla: f.sigla, nome: f.nome, MC: porTipo("MC"), ME: porTipo("ME"), total: arred(somar(linhas, l => l.custo)) };
      });
      return ok({ dias, de: desde, ate: hoje, tipos: TIPOS, unidades, total: arred(somar(unidades, u => u.total)) });
    }
  },
  {
    rota: "GET /api/hm/v1/custos/projetos",
    papeis: ["financeiro", "suprimentos", "academico"],
    descricao: "Projetos de pesquisa da unidade: verba de materiais, consumo (SD3 com projeto) e percentual usado",
    fn: ({ E, filial }) => {
      const projetos = (E.projetos || []).filter(p => p.filial === filial).map(p => {
        const consumo = consumoProjeto(E, p.codigo);
        return { codigo: p.codigo, titulo: p.titulo, coordenador: p.coordenador, financiador: p.financiador, status: p.status,
                 inicio: p.inicio, fim: p.fim, centroCusto: p.centroCusto, orcamento: p.orcamento, consumo,
                 saldo: arred(p.orcamento - consumo), pctUsado: p.orcamento > 0 ? arred((consumo / p.orcamento) * 100) : 0 };
      });
      return ok({ projetos, totais: { orcamento: arred(somar(projetos, p => p.orcamento)), consumo: arred(somar(projetos, p => p.consumo)) } });
    }
  }
];
