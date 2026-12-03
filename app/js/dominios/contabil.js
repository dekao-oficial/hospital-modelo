/*
 * Contabilidade (SIGACTB) por unidade. Ninguém digita lançamento aqui: cada fato dos outros módulos vira
 * partida dobrada, como a contabilização do Protheus faz com os Lançamentos Padrão (CT5):
 *   fato do módulo -> LP (regra: conta débito, conta crédito, valor, histórico) -> lançamento (CT2)
 * Contas no plano (CT1); conta de resultado exige centro de custo (CTT), como CT1_CCOBRG = obrigatório.
 *
 * O razão é RECALCULADO a cada consulta a partir dos fatos (não há CT2 gravada): nunca fica fora de
 * sincronia com os módulos e não precisa de reprocessamento (CTBA190). No Protheus real a CT2 é gravada
 * e o reprocessamento existe justamente para quando algo sai do lugar.
 *
 * Fatos contabilizados (LP de exemplo; os códigos padrão de cada rotina: TODO confirmar no TDN):
 *   650 Nota fiscal de entrada (MATA103)        D Estoques            C Fornecedores
 *   666 Consumo de materiais (SD3, TM 501-998)   D Materiais (CC)      C Estoques           aglutinado por dia e CC
 *   670 Transferência entre unidades (999/499)   D/C Conta corrente entre unidades x Estoques
 *   500 Título a receber (faturamento, alta, mensalidade)  D Clientes  C Receita
 *   510 Título a pagar digitado no financeiro    D Estoques ou Manutenção (CC)  C Fornecedores
 *   520 Baixa a receber (FINA070)                D Bancos              C Clientes (+ juros, descontos)
 *   530 Baixa a pagar (FINA080)                  D Fornecedor/obrigação C Bancos (+ juros, descontos)
 *   911 Folha fechada (GPEM110)                  D Salários, Encargos (CC)  C Salários a pagar, INSS, IRRF, FGTS
 *   912 Férias pagas                             D Férias e rescisões (CC)  C Salários a pagar, INSS, IRRF
 *   913 Rescisão                                 D Férias e rescisões (CC)  C Salários a pagar (+ multa do FGTS)
 *   921 Depreciação do mês (ATFA050)             D Depreciação (CC)    C Depreciação acumulada
 *   922 Baixa de bem (ATFA030)                   D Depreciação acumulada e Perda na baixa (CC)  C Imobilizado
 *
 * Fica de fora, de propósito (docs/08-checklist.md):
 *   - saldo de abertura das contas patrimoniais (carga de implantação): o balancete é de MOVIMENTO do mês;
 *   - compra de bem (o cadastro do patrimônio não gera título; no real, entra pela nota com TES de ativo);
 *   - provisão mensal de férias e 13º (aqui a despesa de férias entra quando são pagas).
 * Lançamento com data futura (férias com pagamento agendado) só entra quando a data chega; a depreciação
 * do mês e a folha entram no fechamento do mês, como no real.
 */
import { ok, erro, arred, texto, somar, agrupar, chaveBusca } from "../nucleo/util.js";
import { somaDias, somaMeses, fimMes, isoValido, mesAno } from "../nucleo/datas.js";
import { descCC, existe } from "./cadastros.js";
import { ehConsumo } from "./financeiro.js";
import { mesesCompletos } from "./patrimonio.js";
import { FORNECEDORES_FOLHA } from "./rh.js";

export const id = "contabil";

// ---------- Plano de contas (CT1), FICTÍCIO e enxuto ----------
// classe: 1 = sintética (soma as de baixo), 2 = analítica (recebe lançamento). normal: D devedora, C credora. cc: exige centro de custo.
const C = (conta, desc, normal, extra = {}) => ({ conta, desc, classe: conta.length === 5 ? "2" : "1", normal, cc: false, ...extra });
export const PLANO = [
  C("1", "Ativo", "D"),
  C("11", "Ativo circulante", "D"),
  C("111", "Disponível", "D"), C("11101", "Bancos conta movimento", "D"),
  C("112", "Créditos a receber", "D"), C("11201", "Pacientes e convênios a receber", "D"), C("11202", "Mensalidades a receber", "D"),
  C("113", "Estoques", "D"), C("11301", "Materiais e medicamentos", "D"),
  C("119", "Outros créditos", "D"), C("11901", "Conta corrente entre unidades", "D"),
  C("12", "Ativo não circulante", "D"),
  C("123", "Imobilizado", "D"), C("12301", "Bens do imobilizado", "D"), C("12391", "(-) Depreciação acumulada", "C"),
  C("2", "Passivo", "C"),
  C("21", "Passivo circulante", "C"),
  C("211", "Fornecedores", "C"), C("21101", "Fornecedores", "C"),
  C("212", "Obrigações trabalhistas", "C"), C("21201", "Salários, férias e rescisões a pagar", "C"), C("21202", "FGTS a recolher", "C"),
  C("213", "Obrigações tributárias", "C"), C("21301", "INSS a recolher", "C"), C("21302", "IRRF a recolher", "C"),
  C("3", "Receitas", "C"),
  C("31", "Receitas operacionais", "C"), C("31101", "Serviços hospitalares", "C"), C("31201", "Mensalidades e cursos", "C"),
  C("32", "Receitas financeiras", "C"), C("32101", "Juros recebidos", "C"), C("32102", "Descontos obtidos", "C"),
  C("4", "Custos e despesas", "D"),
  C("41", "Materiais", "D"), C("41101", "Materiais e medicamentos consumidos", "D", { cc: true }),
  C("42", "Pessoal", "D"), C("42101", "Salários e adicionais", "D", { cc: true }), C("42102", "Encargos sociais (FGTS e INSS)", "D", { cc: true }),
  C("42103", "Férias e rescisões", "D", { cc: true }),
  C("43", "Despesas gerais", "D"), C("43101", "Depreciação", "D", { cc: true }), C("43102", "Manutenção de equipamentos", "D", { cc: true }),
  C("43103", "Perda na baixa de bens", "D", { cc: true }),
  C("44", "Despesas financeiras", "D"), C("44101", "Juros pagos", "D"), C("44102", "Descontos concedidos", "D")
];
const CONTA = Object.fromEntries(PLANO.map(c => [c.conta, c]));
const superior = c => (c.length === 5 ? c.slice(0, 3) : c.slice(0, -1));
export const mascara = c => (c.length === 5 ? `${c[0]}.${c[1]}.${c[2]}.${c.slice(3)}` : c.split("").join("."));

// ---------- Lançamentos padrão (CT5) ----------
export const LPS = {
  "650": { desc: "Nota fiscal de entrada", rotina: "MATA103" },
  "666": { desc: "Consumo de materiais (requisição e dispensação)", rotina: "MATA241 / SD3" },
  "670": { desc: "Transferência entre unidades", rotina: "MATA261 / SD3" },
  "500": { desc: "Inclusão de título a receber", rotina: "FINA040" },
  "510": { desc: "Inclusão de título a pagar (digitado no financeiro)", rotina: "FINA050" },
  "520": { desc: "Baixa a receber", rotina: "FINA070" },
  "530": { desc: "Baixa a pagar", rotina: "FINA080" },
  "911": { desc: "Folha de pagamento fechada", rotina: "GPEM110" },
  "912": { desc: "Férias pagas", rotina: "GPEM110" },
  "913": { desc: "Rescisão", rotina: "GPEM110" },
  "921": { desc: "Depreciação do mês", rotina: "ATFA050" },
  "922": { desc: "Baixa de bem do imobilizado", rotina: "ATFA030" }
};

// Conta do passivo de cada título a pagar: fornecedores da folha caem nas obrigações; o resto, em Fornecedores
const PASSIVO_DO_FORNECEDOR = { [FORNECEDORES_FOLHA.liquido]: "21201", [FORNECEDORES_FOLHA.fgts]: "21202", [FORNECEDORES_FOLHA.inss]: "21301", [FORNECEDORES_FOLHA.irrf]: "21302" };
const ehMensalidade = t => typeof t.origem === "string" && t.origem.startsWith("MENS");
// Título digitado direto no financeiro (a "carga inicial" da demonstração): faturamento de convênio e SUS no
// a receber; compra de material ou contrato de manutenção no a pagar. Os outros a pagar têm LP próprio.
const digitadoNoFinanceiro = t => t.origem === "Carga inicial";
const FORNECEDOR_SERVICO = { "000004": "43102" }; // contrato de manutenção: despesa; os outros fornecedores vendem material (estoque)
const contaReceber = t => (ehMensalidade(t) ? "11202" : "11201");

// ---------- Competências ----------
const competenciaDe = iso => iso.slice(0, 7);
const competenciaValida = c => typeof c === "string" && /^\d{4}-\d{2}$/.test(c) && isoValido(c + "-01");
const mesAnterior = c => somaMeses(c + "-01", -1).slice(0, 7);
const implantacao = E => E.rh.implantacao; // a contabilidade começa junto com a folha no sistema (rh.js)
function competencias(E, hoje) {
  const r = [];
  for (let c = implantacao(E); c <= competenciaDe(hoje); c = somaMeses(c + "-01", 1).slice(0, 7)) r.push(c);
  return r;
}

// Centro de custo que recebe despesa sem setor certo (contrato de manutenção geral): a administração da unidade;
// sem ela, o setor com mais equipamentos. Em produção, isso é rateio contábil (rotina: TODO: confirmar no TDN), decisão no checklist.
function ccAdministrativo(E, filial) {
  const ccs = Object.entries(E.ccs[filial] || {}).filter(([, c]) => c.classe === "2" && !c.bloq);
  const adm = ccs.find(([, c]) => c.desc.startsWith("Administração"));
  if (adm) return adm[0];
  const conta = {};
  for (const b of (E.sn1 || []).filter(b => b.filial === filial)) conta[b.centroCusto] = (conta[b.centroCusto] || 0) + 1;
  return Object.entries(conta).sort((a, b) => b[1] - a[1]).map(([cc]) => cc)[0] || "";
}

// Depreciação acumulada do bem numa data (a de patrimonio.js olha só "hoje"; aqui precisa de qualquer fim de mês)
function acumuladaEm(b, data) {
  if (b.aquisicao > data) return 0;
  const ate = b.baixa && b.baixa.data < data ? b.baixa.data : data;
  const meses = Math.min(b.vidaUtilMeses, Math.max(0, mesesCompletos(b.aquisicao, ate)));
  return meses >= b.vidaUtilMeses ? b.valor : Math.min(b.valor, arred(arred(b.valor / b.vidaUtilMeses) * meses));
}

// ---------- O razão: fatos da unidade entre duas datas -> lançamentos ----------
/**
 * Lançamentos de [de, ate] (ate nunca passa de hoje). Cada um: {data, lp, debito, credito, cc, valor, historico, origem}.
 * cc = centro de custo da conta de resultado do par (quando houver). Devolve também as pendências: fato que não
 * contabiliza porque a conta exige centro de custo e o fato não tem (o CTB recusaria).
 */
export function razao(E, filial, de, ate, hoje) {
  if (ate > hoje) ate = hoje;
  const L = [], pendencias = [];
  const dentro = d => d >= de && d <= ate;
  const lanca = (data, lp, debito, credito, valor, historico, origem, cc = "") => {
    valor = arred(valor);
    if (!(valor > 0)) return;
    const exige = (CONTA[debito].cc || CONTA[credito].cc);
    if (exige && !cc) { pendencias.push({ data, lp, debito, credito, valor, historico, origem, motivo: "conta exige centro de custo" }); return; }
    L.push({ data, lp, debito, credito, cc: exige ? cc : "", valor, historico, origem });
  };
  const nomeFornecedor = cod => (existe(E.fornecedores, cod) ? E.fornecedores[cod].nome : cod);

  // 650: notas de entrada
  for (const nf of (E.sf1 || []).filter(x => x.filial === filial && dentro(x.entrada)))
    lanca(nf.entrada, "650", "11301", "21101", nf.valor, `NF ${nf.numero}/${nf.serie} ${nomeFornecedor(nf.fornecedor)}`, `SF1 ${nf.numero}`);

  // 666: consumo aglutinado por dia e centro de custo; 670: transferências por documento
  const sd3 = (E.sd3 || []).filter(l => l.filial === filial && dentro(l.emissao));
  for (const [chave, ls] of agrupar(sd3.filter(ehConsumo), l => `${l.emissao}|${l.cc || ""}`)) {
    const [data, cc] = chave.split("|");
    lanca(data, "666", "41101", "11301", somar(ls, l => l.custo), `Consumo de materiais (${ls.length} movimento(s))`, "SD3", cc);
  }
  for (const [doc, ls] of agrupar(sd3.filter(l => !l.estorno && (l.tm === "999" || l.tm === "499")), l => `${l.doc}|${l.tm}`)) {
    const sai = ls[0].tm === "999";
    lanca(ls[0].emissao, "670", sai ? "11901" : "11301", sai ? "11301" : "11901", somar(ls, l => l.custo),
      `${ls[0].origem || "Transferencia"} (doc ${doc.split("|")[0]})`, "SD3");
  }

  // 500: títulos a receber. Faculdade: receita de ensino; hospital: serviços hospitalares
  const faculdade = E.filiais[filial] && E.filiais[filial].tipo === "faculdade";
  for (const t of (E.se1 || []).filter(x => x.filial === filial && dentro(x.emissao)))
    lanca(t.emissao, "500", contaReceber(t), ehMensalidade(t) || faculdade ? "31201" : "31101", t.valor, `${t.historico} (${t.cliente})`, `SE1 ${t.numero}`);

  // 510: título a pagar digitado no financeiro (manutenção externa do patrimônio e os digitados direto).
  // Os outros a pagar nascem da nota, da folha, das férias e da rescisão, que têm LP próprio (não contabiliza duas vezes).
  const ccAdm = ccAdministrativo(E, filial);
  for (const t of (E.se2 || []).filter(x => x.filial === filial && dentro(x.emissao))) {
    if (typeof t.origem === "string" && t.origem.startsWith("Manutenção OS")) {
      const m = (E.manutencoes || []).find(x => x.filial === filial && x.titulo === t.numero);
      const bem = m && (E.sn1 || []).find(b => b.codigo === m.bem);
      lanca(t.emissao, "510", "43102", "21101", t.valor, t.historico, `SE2 ${t.numero}`, bem ? bem.centroCusto : "");
    } else if (digitadoNoFinanceiro(t)) {
      const debito = FORNECEDOR_SERVICO[t.fornecedor] || "11301";
      lanca(t.emissao, "510", debito, "21101", t.valor, `${t.historico} - ${nomeFornecedor(t.fornecedor)}`, `SE2 ${t.numero}`, debito === "11301" ? "" : ccAdm);
    }
  }

  // 520 e 530: baixas. valor = abatimento + juros - desconto (financeiro.js)
  for (const t of (E.se1 || []).filter(x => x.filial === filial))
    for (const b of t.baixas.filter(x => dentro(x.data))) {
      const conta = contaReceber(t), origem = `SE1 ${t.numero}/${b.sequencia}`;
      lanca(b.data, "520", "11101", conta, b.valor - (b.juros || 0), `Recebimento: ${t.historico}`, origem);
      lanca(b.data, "520", "11101", "32101", b.juros || 0, `Juros recebidos: titulo ${t.numero}`, origem);
      lanca(b.data, "520", "44102", conta, b.desconto || 0, `Desconto concedido: titulo ${t.numero}`, origem);
    }
  for (const t of (E.se2 || []).filter(x => x.filial === filial))
    for (const b of t.baixas.filter(x => dentro(x.data))) {
      const conta = PASSIVO_DO_FORNECEDOR[t.fornecedor] || "21101", origem = `SE2 ${t.numero}/${b.sequencia}`;
      lanca(b.data, "530", conta, "11101", b.valor - (b.juros || 0), `Pagamento: ${t.historico}`, origem);
      lanca(b.data, "530", "44101", "11101", b.juros || 0, `Juros pagos: titulo ${t.numero}`, origem);
      lanca(b.data, "530", conta, "32102", b.desconto || 0, `Desconto obtido: titulo ${t.numero}`, origem);
    }

  // 911: folha FECHADA, no último dia da competência (regime de competência), aglutinada por centro de custo
  for (const f of (E.folhas || []).filter(x => x.filial === filial)) {
    const data = fimMes(f.competencia + "-01");
    if (data < de || data > fimMes(ate)) continue; // a folha fechada entra mesmo antes do último dia chegar
    for (const [cc, hs] of agrupar(f.holerites, h => h.centroCusto)) {
      const s = k => arred(somar(hs, h => h[k]));
      const hist = `Folha ${f.competencia} (${hs.length} funcionario(s))`, origem = `Folha ${f.competencia}`;
      lanca(data, "911", "42101", "21201", s("liquido"), `${hist}: liquido`, origem, cc);
      lanca(data, "911", "42101", "21301", s("inss"), `${hist}: INSS retido`, origem, cc);
      lanca(data, "911", "42101", "21302", s("irrf"), `${hist}: IRRF retido`, origem, cc);
      lanca(data, "911", "42102", "21202", s("fgts"), `${hist}: FGTS`, origem, cc);
      lanca(data, "911", "42102", "21301", s("patronal"), `${hist}: INSS da empresa`, origem, cc);
    }
  }

  // 912: férias pagas (na data do pagamento) e 913: rescisão (na emissão do título)
  const ccDe = mat => { const f = (E.funcionarios || []).find(x => x.filial === filial && x.matricula === mat); return f ? f.centroCusto : ""; };
  for (const x of (E.ferias || []).filter(x => x.filial === filial && x.status !== "cancelada" && dentro(x.pagamento))) {
    const cc = ccDe(x.matricula), origem = `Ferias ${x.numero}`;
    lanca(x.pagamento, "912", "42103", "21201", x.liquido, `Ferias ${x.numero}: liquido`, origem, cc);
    lanca(x.pagamento, "912", "42103", "21301", x.inss, `Ferias ${x.numero}: INSS retido`, origem, cc);
    lanca(x.pagamento, "912", "42103", "21302", x.irrf, `Ferias ${x.numero}: IRRF retido`, origem, cc);
  }
  for (const f of (E.funcionarios || []).filter(x => x.filial === filial && x.desligamento && x.desligamento.titulo)) {
    const t = (E.se2 || []).find(x => x.filial === filial && x.numero === f.desligamento.titulo);
    if (!t || !dentro(t.emissao)) continue;
    lanca(t.emissao, "913", "42103", "21201", f.desligamento.bruto, `Rescisao de ${f.nome}`, `Rescisao ${f.matricula}`, f.centroCusto);
    lanca(t.emissao, "913", "42102", "21202", f.desligamento.multaFgts || 0, `Multa do FGTS: rescisao de ${f.nome}`, `Rescisao ${f.matricula}`, f.centroCusto);
  }

  // 921: depreciação de cada mês JÁ ENCERRADO dentro do período; 922: baixa de bem
  const bens = (E.sn1 || []).filter(b => b.filial === filial);
  for (let c = competenciaDe(de); c <= competenciaDe(ate); c = somaMeses(c + "-01", 1).slice(0, 7)) {
    const fim = fimMes(c + "-01"), fimAnt = fimMes(mesAnterior(c) + "-01");
    if (fim > ate || fim < de) continue;
    const porCC = {};
    for (const b of bens) {
      const v = arred(acumuladaEm(b, fim) - acumuladaEm(b, fimAnt));
      if (v > 0) porCC[b.centroCusto] = arred((porCC[b.centroCusto] || 0) + v);
    }
    for (const [cc, v] of Object.entries(porCC)) lanca(fim, "921", "43101", "12391", v, `Depreciacao de ${c}`, `ATF ${c}`, cc);
  }
  for (const b of bens.filter(b => b.situacao === "baixado" && b.baixa && dentro(b.baixa.data))) {
    const acum = acumuladaEm(b, b.baixa.data);
    lanca(b.baixa.data, "922", "12391", "12301", acum, `Baixa do bem ${b.codigo}: depreciacao acumulada`, `SN1 ${b.codigo}`);
    lanca(b.baixa.data, "922", "43103", "12301", b.valor - acum, `Baixa do bem ${b.codigo}: valor contabil`, `SN1 ${b.codigo}`, b.centroCusto);
  }

  L.sort((a, b) => a.data.localeCompare(b.data) || a.lp.localeCompare(b.lp) || a.origem.localeCompare(b.origem));
  return { lancamentos: L, pendencias };
}

// ---------- Balancete de movimento e DRE ----------
function movimento(lancamentos) {
  const m = {};
  for (const l of lancamentos) {
    (m[l.debito] = m[l.debito] || { debito: 0, credito: 0 }).debito += l.valor;
    (m[l.credito] = m[l.credito] || { debito: 0, credito: 0 }).credito += l.valor;
  }
  return m;
}

export function balancete(lancamentos) {
  const mov = movimento(lancamentos);
  const soma = {};
  for (const [conta, v] of Object.entries(mov))
    for (let c = conta; c; c = c.length > 1 ? superior(c) : "") {
      const s = (soma[c] = soma[c] || { debito: 0, credito: 0 });
      s.debito += v.debito; s.credito += v.credito;
      if (c.length === 1) break;
    }
  const contas = PLANO.filter(c => soma[c.conta]).map(c => {
    const debito = arred(soma[c.conta].debito), credito = arred(soma[c.conta].credito);
    return { conta: c.conta, mascara: mascara(c.conta), desc: c.desc, classe: c.classe, normal: c.normal,
             nivel: c.conta.length === 5 ? 4 : c.conta.length, debito, credito, saldo: arred(debito - credito) };
  });
  // Conferência: soma das analíticas dos dois lados. Cada lançamento é partida dobrada, então tem que fechar;
  // se não fechar, há conta fora do plano ou valor perdido no caminho (é o que o balancete existe para pegar)
  const analiticas = contas.filter(c => c.classe === "2");
  const debito = arred(somar(analiticas, c => c.debito)), credito = arred(somar(analiticas, c => c.credito));
  return { contas, totais: { debito, credito, fecha: debito === credito } };
}

// Linhas da DRE. Valor de cada conta = crédito - débito: receita fica positiva, custo e despesa negativos
const DRE = [
  { id: "receita", rotulo: "Receita operacional", tipo: "grupo", contas: ["31101", "31201"] },
  { id: "materiais", rotulo: "Materiais e medicamentos", tipo: "grupo", contas: ["41101"] },
  { id: "pessoal", rotulo: "Pessoal", tipo: "grupo", contas: ["42101", "42102", "42103"] },
  { id: "gerais", rotulo: "Despesas gerais", tipo: "grupo", contas: ["43101", "43102", "43103"] },
  { id: "operacional", rotulo: "Resultado operacional", tipo: "total", soma: ["receita", "materiais", "pessoal", "gerais"] },
  { id: "financeiro", rotulo: "Resultado financeiro", tipo: "grupo", contas: ["32101", "32102", "44101", "44102"] },
  { id: "resultado", rotulo: "Superávit (déficit) do período", tipo: "total", soma: ["operacional", "financeiro"] }
];
export function dre(lancamentos) {
  const mov = movimento(lancamentos);
  const r = {}, linhas = [];
  for (const g of DRE) {
    if (g.tipo === "grupo") {
      const itens = g.contas.map(c => ({ conta: c, mascara: mascara(c), rotulo: CONTA[c].desc, valor: arred(mov[c] ? mov[c].credito - mov[c].debito : 0) }));
      r[g.id] = arred(somar(itens, i => i.valor));
      linhas.push({ id: g.id, rotulo: g.rotulo, tipo: "grupo", valor: r[g.id] }, ...itens.map(i => ({ ...i, tipo: "conta" })));
    } else {
      r[g.id] = arred(somar(g.soma, k => r[k]));
      linhas.push({ id: g.id, rotulo: g.rotulo, tipo: "total", valor: r[g.id] });
    }
  }
  return { linhas, receita: r.receita, despesas: arred(r.receita - r.operacional), resultado: r.resultado };
}

const doMes = (E, filial, c, hoje) => razao(E, filial, c + "-01", fimMes(c + "-01"), hoje);
const mesEmAndamento = (c, hoje) => fimMes(c + "-01") > hoje;

// ---------- Alertas, indicadores e busca ----------
export function alertas(E, filial, hoje) {
  const c = competenciaDe(hoje);
  const { pendencias } = doMes(E, filial, c, hoje);
  return pendencias.length ? [{ tom: "atencao", modulo: "Contabilidade", link: "#/contabil/lancamentos",
    texto: `${pendencias.length} fato(s) de ${mesAno(c)} sem contabilizar: a conta exige centro de custo` }] : [];
}

export function indicadores(E, filial, hoje) {
  const c = mesAnterior(competenciaDe(hoje));
  if (c < implantacao(E)) return [];
  const d = dre(doMes(E, filial, c, hoje).lancamentos);
  return [{ rotulo: `Resultado contábil de ${mesAno(c)}`, valor: d.resultado, formato: "moeda", link: "#/contabil/dre",
            tom: d.resultado < 0 ? "atencao" : "", detalhe: d.resultado < 0 ? "déficit no mês" : "superávit no mês" }];
}

// Busca global: conta analítica pelo código (com ou sem pontos: "4.2.1" ou "421") ou pela descrição, sem acento
export function buscar(E, filial, q, papel) {
  if (!["financeiro", "gestor"].includes(papel)) return [];
  const t = chaveBusca(q), cod = /^[\d.]+$/.test(q) ? q.replace(/\./g, "") : ""; // ".." não vira "" (acharia todas)
  return PLANO.filter(c => c.classe === "2" && ((cod && c.conta.startsWith(cod)) || chaveBusca(c.desc).includes(t))).slice(0, 5)
    .map(c => ({ tipo: "Conta contábil", titulo: `${mascara(c.conta)} ${c.desc}`, detalhe: c.cc ? "exige centro de custo" : "", link: `#/contabil/lancamentos/${c.conta}` }));
}

export function semente() {}

// ---------- Rotas (só leitura: a contabilidade aqui é consequência) ----------
const PAPEIS = ["financeiro"];
function lerCompetencia(E, query, hoje) {
  const c = texto(query.competencia) || competenciaDe(hoje);
  if (!competenciaValida(c)) return [null, erro(400, "Parametro competencia invalido (use AAAA-MM).")];
  if (c < implantacao(E)) return [null, erro(422, `Competencia anterior a implantacao (${implantacao(E)}): o razao antigo ficou no sistema anterior.`)];
  if (c > competenciaDe(hoje)) return [null, erro(422, "Competencia futura: ainda nao tem lancamento.")];
  return [c, null];
}

export const rotas = [
  {
    rota: "GET /api/hm/v1/contabil/plano",
    papeis: PAPEIS,
    descricao: "Plano de contas (CT1) e lancamentos padrao (CT5) usados na contabilizacao automatica",
    fn: ({ E, hoje }) => ok({
      contas: PLANO.map(c => ({ ...c, mascara: mascara(c.conta), superior: c.conta.length > 1 ? superior(c.conta) : "" })),
      lps: Object.entries(LPS).map(([codigo, x]) => ({ codigo, ...x })),
      implantacao: implantacao(E), competencias: competencias(E, hoje)
    })
  },
  {
    rota: "GET /api/hm/v1/contabil/lancamentos",
    papeis: PAPEIS,
    descricao: "Lancamentos (CT2) da competencia, derivados dos modulos. Filtros: conta (analitica), lp e cc",
    fn: ({ E, filial, query, hoje }) => {
      const [c, falha] = lerCompetencia(E, query, hoje);
      if (falha) return falha;
      const conta = texto(query.conta), lp = texto(query.lp), cc = texto(query.cc);
      if (conta && !(existe(CONTA, conta) && CONTA[conta].classe === "2")) return erro(400, "Parametro conta deve ser uma conta analitica do plano (5 digitos).");
      if (lp && !existe(LPS, lp)) return erro(400, `Parametro lp invalido. Use ${Object.keys(LPS).join(", ")}.`);
      const { lancamentos, pendencias } = doMes(E, filial, c, hoje);
      let lista = lancamentos;
      if (conta) lista = lista.filter(l => l.debito === conta || l.credito === conta);
      if (lp) lista = lista.filter(l => l.lp === lp);
      if (cc) lista = lista.filter(l => l.cc === cc);
      const LIMITE = 400;
      const linhas = lista.slice(0, LIMITE).map((l, i) => ({ linha: i + 1, ...l, descCC: l.cc ? descCC(E, filial, l.cc) : "",
        descDebito: CONTA[l.debito].desc, descCredito: CONTA[l.credito].desc }));
      const r = { competencia: c, competencias: competencias(E, hoje), mesEmAndamento: mesEmAndamento(c, hoje), total: lista.length,
                  truncado: lista.length > LIMITE, valor: arred(somar(lista, l => l.valor)), lancamentos: linhas, pendencias };
      if (conta) {
        const d = arred(somar(lista.filter(l => l.debito === conta), l => l.valor)), k = arred(somar(lista.filter(l => l.credito === conta), l => l.valor));
        r.conta = { conta, mascara: mascara(conta), desc: CONTA[conta].desc, normal: CONTA[conta].normal, debito: d, credito: k, saldo: arred(d - k) };
      }
      return ok(r);
    }
  },
  {
    rota: "GET /api/hm/v1/contabil/balancete",
    papeis: PAPEIS,
    descricao: "Balancete de verificacao do movimento da competencia: debito, credito e saldo por conta (debitos = creditos)",
    fn: ({ E, filial, query, hoje }) => {
      const [c, falha] = lerCompetencia(E, query, hoje);
      if (falha) return falha;
      const { lancamentos, pendencias } = doMes(E, filial, c, hoje);
      return ok({ competencia: c, competencias: competencias(E, hoje), mesEmAndamento: mesEmAndamento(c, hoje),
                  lancamentos: lancamentos.length, pendencias: pendencias.length, ...balancete(lancamentos) });
    }
  },
  {
    rota: "GET /api/hm/v1/contabil/dre",
    papeis: PAPEIS,
    descricao: "Demonstracao do resultado da competencia e da anterior (escopo unidade ou complexo, com o resultado de cada unidade)",
    fn: ({ E, filial, query, hoje }) => {
      const [c, falha] = lerCompetencia(E, query, hoje);
      if (falha) return falha;
      const escopo = texto(query.escopo) || "unidade";
      if (!["unidade", "complexo"].includes(escopo)) return erro(400, "Parametro escopo deve ser unidade ou complexo.");
      const ant = mesAnterior(c), temAnterior = ant >= implantacao(E);
      const filiais = escopo === "complexo" ? Object.keys(E.filiais) : [filial];
      const lancs = comp => filiais.flatMap(f => doMes(E, f, comp, hoje).lancamentos);
      const atual = dre(lancs(c)), anterior = temAnterior ? dre(lancs(ant)) : null;
      const r = { competencia: c, anterior: temAnterior ? ant : null, escopo, competencias: competencias(E, hoje), mesEmAndamento: mesEmAndamento(c, hoje),
                  linhas: atual.linhas.map((l, i) => ({ ...l, anterior: anterior ? anterior.linhas[i].valor : null })),
                  receita: atual.receita, despesas: atual.despesas, resultado: atual.resultado };
      if (escopo === "complexo")
        r.unidades = filiais.map(f => { const d = dre(doMes(E, f, c, hoje).lancamentos);
          return { filial: f, sigla: E.filiais[f].sigla, nome: E.filiais[f].nome, receita: d.receita, despesas: d.despesas, resultado: d.resultado }; });
      return ok(r);
    }
  }
];
