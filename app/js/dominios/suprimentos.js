/*
 * Suprimentos (compras) por unidade: solicitação de compra, aprovação por alçada, pedido de compra e
 * nota fiscal de entrada. A nota dá entrada nos lotes (gravarEntrada, estoque.js) e gera o título a
 * pagar (criarTituloPagar, cadastros.js -> SE2).
 * Rotinas Protheus equivalentes: MATA110 (solicitação), MATA170 (solicitação pelo ponto de pedido),
 * alçada de aprovação (SCR), MATA121 (pedido de compra), MATA103 (documento de entrada).
 *
 * Coleções (dono: suprimentos; ninguém mais grava):
 *   E.sc1 [{filial, numero, emissao, centroCusto, origem: "manual"|"sugestao", solicitante (perfil), observacao,
 *           itens: [{produto, quantidade, custo, valor}], valor (estimado), status, decisao, pedido}]
 *         status: aberta | aprovada | reprovada | atendida (virou pedido; pedido = número do SC7)
 *         decisao: null | {papel, data, motivo}   (quem aprovou ou reprovou; motivo só na reprovação)
 *   E.sc7 [{filial, numero, emissao, fornecedor, entrega (prevista), solicitacoes: [números do SC1],
 *           itens: [{produto, quantidade, preco, total, recebido}], valor, status}]
 *         status: aberto | parcial | atendido
 *   E.sf1 [{filial, numero (NF, 9 dígitos), serie, fornecedor, emissao, entrada (digitação), pedido,
 *           itens: [{produto, quantidade, preco, total, lote, validade}], valor, titulo (número do SE2)}]
 *         (os itens fazem o papel da SD1)
 *
 * Fluxo: alerta de ponto de pedido -> solicitação (sugestão) -> aprovação -> pedido -> nota -> estoque + SE2.
 * Regra de ouro: CONFERIR TUDO antes e só depois gravar. Se algo falhar no meio, o roteador desfaz.
 */
import { ok, erro, proximo, arred, texto, ehObjeto, diasDaQuery, somar, semAcento } from "../nucleo/util.js";
import { somaDias, isoValido, inicioMes } from "../nucleo/datas.js";
import { validaCC, descCC, criarTituloPagar, existe, fornecedorCompras } from "./cadastros.js";
import { gravarEntrada, alertasEstoque } from "./estoque.js";

export const id = "suprimentos";

export const LIMITE_ALCADA = 5000;   // Compras aprova até R$ 5.000,00; acima disso, só a Gestão
export const PRAZO_ENTREGA = 7;      // dias entre o pedido e a entrega prevista
// Centro de custo do almoxarifado/farmácia de cada unidade: recebe a solicitação sugerida pelo ponto de pedido
export const CC_SUGESTAO = { "01": "160101", "02": "250101", "03": "350101", "04": "490101" };
export const STATUS_SC = ["aberta", "aprovada", "reprovada", "atendida"];
export const STATUS_PC = ["aberto", "parcial", "atendido"];
const MAX_ITENS = 50;
const MAX_SOLICITACOES = 20;
const MAX_QTD = 999999;
const TAM_TEXTO = 120;               // observação e motivo
const TAM_LOTE = 10;                 // B8_LOTECTL C 10
const TAM_SERIE = 3;                 // F1_SERIE C 3

// Dinheiro nas mensagens da API: só ASCII (o toLocaleString põe espaço especial depois do R$)
const reais = v => "R$ " + arred(v).toFixed(2).replace(".", ",").replace(/\B(?=(\d{3})+(?!\d))/g, ".");
const qtdValida = q => typeof q === "number" && Number.isFinite(q) && q > 0 && q <= MAX_QTD && arred(q, 2) === q;

const sc1De = (E, filial, numero) => E.sc1.find(s => s.filial === filial && s.numero === numero);
const sc7De = (E, filial, numero) => E.sc7.find(p => p.filial === filial && p.numero === numero);
const lotesDe = (E, filial, cod) => (E.sb8[filial] && E.sb8[filial][cod]) || [];

const emAberto = p => p.status === "aberto" || p.status === "parcial";
const atrasado = (p, hoje) => emAberto(p) && p.entrega < hoje;
const pendente = i => arred(Math.max(0, i.quantidade - i.recebido), 4);
const valorPendente = p => arred(somar(p.itens, i => pendente(i) * i.preco));
const situacaoPedido = p =>
  p.itens.every(i => i.recebido >= i.quantidade) ? "atendido" : p.itens.some(i => i.recebido > 0) ? "parcial" : "aberto";

// ---------- Gravação (só depois de tudo conferido; a semente usa as mesmas funções) ----------
function gravarSolicitacao(E, { filial, emissao, centroCusto, origem, solicitante, observacao = "", itens }) {
  const linhas = itens.map(([produto, quantidade]) => {
    const custo = E.produtos[produto].custo;
    return { produto, quantidade, custo, valor: arred(quantidade * custo) };
  });
  const sc = { filial, numero: proximo(E, "SC1", 6), emissao, centroCusto, origem, solicitante, observacao,
               itens: linhas, valor: arred(somar(linhas, l => l.valor)), status: "aberta", decisao: null, pedido: "" };
  E.sc1.push(sc);
  return sc;
}

// Junta os itens das solicitações (mesmo produto = uma linha). Preço = custo do cadastro (SB1).
function gravarPedido(E, { filial, emissao, fornecedor, solicitacoes }) {
  const soma = new Map();
  for (const sc of solicitacoes)
    for (const i of sc.itens) soma.set(i.produto, arred((soma.get(i.produto) || 0) + i.quantidade, 4));
  const itens = [...soma].map(([produto, quantidade]) => {
    const preco = E.produtos[produto].custo;
    return { produto, quantidade, preco, total: arred(quantidade * preco), recebido: 0 };
  });
  const pc = { filial, numero: proximo(E, "SC7", 6), emissao, fornecedor, entrega: somaDias(emissao, PRAZO_ENTREGA),
               solicitacoes: solicitacoes.map(s => s.numero), itens, valor: arred(somar(itens, i => i.total)), status: "aberto" };
  for (const sc of solicitacoes) { sc.status = "atendida"; sc.pedido = pc.numero; }
  E.sc7.push(pc);
  return pc;
}

// Nota de entrada: estoque (opcional: a semente não mexe no saldo, que já é o de hoje), pedido e título a pagar
function gravarNota(E, { filial, numero, serie, emissao, entrada, pc, linhas }, { entrarNoEstoque = true } = {}) {
  const itens = linhas.map(l => {
    const item = pc.itens.find(i => i.produto === l.produto);
    if (entrarNoEstoque) gravarEntrada(E, filial, l.produto, l.lote, l.validade, l.quantidade);
    item.recebido = arred(item.recebido + l.quantidade, 4);
    return { produto: l.produto, quantidade: l.quantidade, preco: item.preco, total: arred(l.quantidade * item.preco),
             lote: l.lote, validade: l.validade };
  });
  pc.status = situacaoPedido(pc);
  const valor = arred(somar(itens, i => i.total));
  const titulo = criarTituloPagar(E, {
    filial, fornecedor: pc.fornecedor, valor, emissao, vencimento: somaDias(emissao, E.fornecedores[pc.fornecedor].prazo),
    historico: `NF ${numero}/${serie} - pedido de compra ${pc.numero}`, origem: `SF1 NF ${numero}/${serie} PC ${pc.numero}`
  });
  const nf = { filial, numero, serie, fornecedor: pc.fornecedor, emissao, entrada, pedido: pc.numero, itens, valor, titulo: titulo.numero };
  E.sf1.push(nf);
  return { nf, titulo };
}

// ---------- Semente (datas relativas a hoje; números em ordem de data) ----------
export function semente(E, hoje) {
  E.sc1 = [];
  E.sc7 = [];
  E.sf1 = [];
  const d = n => somaDias(hoje, n);
  // validade do lote que já está no estoque (a nota antiga é a origem daquele lote)
  const val = (filial, cod, lote) => { const l = lotesDe(E, filial, cod).find(x => x[0] === lote); return l ? l[1] : d(365); };
  const sc = (filial, dias, centroCusto, itens, extra = {}) =>
    gravarSolicitacao(E, { filial, emissao: d(dias), centroCusto, origem: "manual", solicitante: "suprimentos", itens, ...extra });
  const decidir = (s, dias, status, motivo = "") => { s.status = status; s.decisao = { papel: "suprimentos", data: d(dias), motivo }; return s; };
  const nota = (pc, numero, serie, dias, linhas) => gravarNota(E, {
    filial: pc.filial, numero, serie, emissao: d(dias), entrada: d(dias + 1), pc,
    linhas: linhas.map(([produto, quantidade, lote = ""]) => ({ produto, quantidade, lote, validade: lote ? val(pc.filial, produto, lote) : "" }))
  }, { entrarNoEstoque: false });

  // Histórico: pedidos já recebidos (títulos a pagar gerados pelas notas)
  const sc1 = decidir(sc("01", -27, "110201", [["MAT000104", 60], ["MAT000105", 100]]), -26, "aprovada");
  const sc2 = decidir(sc("03", -20, "350101", [["MED000203", 100], ["MED000206", 30]], { origem: "sugestao", solicitante: "farmacia",
    observacao: "Sugestao pelo ponto de pedido" }), -19, "aprovada");
  const sc3 = decidir(sc("01", -16, "160101", [["MAT000102", 300], ["MAT000110", 100]]), -16, "aprovada");
  const sc4 = decidir(sc("02", -14, "250101", [["MED000204", 400], ["MED000205", 200]], { origem: "sugestao", solicitante: "farmacia",
    observacao: "Sugestao pelo ponto de pedido" }), -13, "aprovada");
  const pc1 = gravarPedido(E, { filial: "01", emissao: d(-25), fornecedor: "000005", solicitacoes: [sc1] });
  const pc2 = gravarPedido(E, { filial: "03", emissao: d(-18), fornecedor: "000002", solicitacoes: [sc2] });
  const pc3 = gravarPedido(E, { filial: "01", emissao: d(-15), fornecedor: "000003", solicitacoes: [sc3] });
  const pc4 = gravarPedido(E, { filial: "02", emissao: d(-12), fornecedor: "000002", solicitacoes: [sc4] }); // entrega vencida: atrasado
  nota(pc1, "000004321", "1", -20, [["MAT000104", 60, "F2609"], ["MAT000105", 100, "B2608"]]);
  nota(pc2, "000018734", "2", -14, [["MED000203", 100, "CF2604"], ["MED000206", 30, "EN2604"]]);
  nota(pc3, "000000877", "1", -10, [["MAT000102", 300], ["MAT000110", 100]]);
  nota(pc4, "000019102", "2", -7, [["MED000204", 400, "SF2604"], ["MED000205", 80, "OC2606"]]); // parcial: faltam 120 ampolas

  // Em andamento na unidade 01
  const sc5 = decidir(sc("01", -6, "160101", [["MAT000101", 200], ["MAT000103", 300]], { solicitante: "farmacia",
    observacao: "Reposição de luvas e gaze do almoxarifado" }), -5, "aprovada");
  decidir(sc("01", -6, "190101", [["MAT000110", 1000]], { solicitante: "farmacia" }), -5, "reprovada",
    "Quantidade acima do consumo do setor; refazer com 300 unidades.");
  decidir(sc("01", -2, "110201", [["MAT000104", 40], ["MAT000105", 100]], { solicitante: "assistencial",
    observacao: "Mutirão de cirurgias eletivas" }), -1, "aprovada");                                       // pronta para virar pedido
  sc("01", -1, "120101", [["MED000206", 200], ["MAT000106", 100]], { solicitante: "assistencial",
    observacao: "Ocupação alta na UTI: reposição do mês" });                                               // R$ 5.620,00: só a Gestão
  sc("01", 0, "130101", [["MED000202", 300], ["MAT000107", 500]], { solicitante: "assistencial" });       // R$ 480,00: Compras aprova
  // Pedido aberto para a demonstração do recebimento (emitido neste mês, para "Compras no mês")
  const emissao = d(-3) < inicioMes(hoje) ? inicioMes(hoje) : d(-3);
  gravarPedido(E, { filial: "01", emissao, fornecedor: "000001", solicitacoes: [sc5] });
}

// ---------- Sugestão pelo ponto de pedido (MATA170) ----------
// Os mesmos materiais do alerta do estoque; quantidade = 2 x ponto de pedido - saldo, arredondada para cima.
// Material que já está numa sugestão em aberto (aberta ou aprovada, ainda sem pedido) fica de fora.
function planejarSugestao(E, filial, hoje) {
  const emSugestao = new Map();
  for (const s of E.sc1)
    if (s.filial === filial && s.origem === "sugestao" && (s.status === "aberta" || s.status === "aprovada"))
      for (const i of s.itens) if (!emSugestao.has(i.produto)) emSugestao.set(i.produto, s.numero);
  const itens = alertasEstoque(E, filial, hoje).pontoPedido.map(a => {
    const quantidade = Math.ceil(arred(2 * a.pontoPedido - a.saldo, 4));
    const custo = E.produtos[a.produto].custo;
    return { produto: a.produto, descricao: a.descricao, unidade: a.unidade, saldo: a.saldo, pontoPedido: a.pontoPedido,
             quantidade, custo, valor: arred(quantidade * custo), solicitacao: emSugestao.get(a.produto) || "" };
  });
  const novos = itens.filter(i => !i.solicitacao);
  return { centroCusto: CC_SUGESTAO[filial] || "", descricaoCC: descCC(E, filial, CC_SUGESTAO[filial]), alcada: LIMITE_ALCADA,
           itens, valor: arred(somar(novos, i => i.valor)) };
}

// ---------- Visões para as telas (com descrições) ----------
const itemComDescricao = (E, i) => {
  const p = E.produtos[i.produto] || {};
  return { ...i, descricao: p.desc || "", unidade: p.um || "", rastro: p.rastro || "N" };
};
const vistaSC = (E, s) => ({ ...s, descricaoCC: descCC(E, s.filial, s.centroCusto), acimaAlcada: s.valor > LIMITE_ALCADA,
                             itens: s.itens.map(i => itemComDescricao(E, i)) });
const vistaPC = (E, p, hoje) => ({
  ...p, nomeFornecedor: E.fornecedores[p.fornecedor] ? E.fornecedores[p.fornecedor].nome : "",
  atrasado: atrasado(p, hoje), valorPendente: valorPendente(p),
  itens: p.itens.map(i => ({ ...itemComDescricao(E, i), pendente: pendente(i) })),
  notas: E.sf1.filter(n => n.filial === p.filial && n.pedido === p.numero)
    .map(n => ({ numero: n.numero, serie: n.serie, emissao: n.emissao, valor: n.valor, titulo: n.titulo }))
});
const vistaNF = (E, n) => {
  const t = E.se2.find(x => x.filial === n.filial && x.numero === n.titulo);
  return { ...n, nomeFornecedor: E.fornecedores[n.fornecedor] ? E.fornecedores[n.fornecedor].nome : "",
           tituloPagar: t ? { numero: t.numero, vencimento: t.vencimento, valor: t.valor, saldo: t.saldo } : null,
           itens: n.itens.map(i => itemComDescricao(E, i)) };
};

// ---------- Conferências ----------
// Itens {produto, quantidade}: mesmo produto em mais de uma linha é somado. Devolve {erro} ou {itens: [[produto, qtd]]}
function conferirItens(E, itens) {
  if (!Array.isArray(itens) || !itens.length) return { erro: erro(400, "Informe os itens (lista com produto e quantidade).") };
  if (itens.length > MAX_ITENS) return { erro: erro(400, `No maximo ${MAX_ITENS} itens por solicitacao.`) };
  const total = new Map();
  for (const it of itens) {
    if (!ehObjeto(it) || typeof it.produto !== "string" || typeof it.quantidade !== "number")
      return { erro: erro(400, "Cada item precisa de produto (texto) e quantidade (numero).") };
    if (!existe(E.produtos, it.produto)) return { erro: erro(422, `Produto ${semAcento(it.produto)} nao encontrado.`) };
    if (!qtdValida(it.quantidade)) return { erro: erro(422, `Quantidade invalida para ${it.produto} (maior que zero, ate ${MAX_QTD}, com ate 2 casas).`) };
    total.set(it.produto, arred((total.get(it.produto) || 0) + it.quantidade, 4));
  }
  return { itens: [...total] };
}

// Número da NF: texto (ou inteiro) com 1 a 9 dígitos; grava com zeros à esquerda (F1_DOC C 9)
function numeroNF(v) {
  const s = typeof v === "number" && Number.isInteger(v) ? String(v) : texto(v);
  if (!/^\d{1,9}$/.test(s) || Number(s) === 0) return "";
  return s.padStart(9, "0");
}

// Nota de entrada: confere TUDO. Devolve {erro} ou {pc, numero, serie, emissao, linhas}
function conferirNota(E, filial, corpo, hoje) {
  // 400: pedido mal formado
  if (!ehObjeto(corpo)) return { erro: erro(400, "Corpo da requisicao nao eh um JSON valido.") };
  if (typeof corpo.pedido !== "string" || !corpo.pedido.trim()) return { erro: erro(400, "Informe o pedido de compra (texto).") };
  if (corpo.numero === undefined || corpo.numero === "") return { erro: erro(400, "Informe o numero da nota fiscal.") };
  if (typeof corpo.numero !== "string" && typeof corpo.numero !== "number") return { erro: erro(400, "numero da nota deve ser texto.") };
  if (typeof corpo.serie !== "string" || !corpo.serie.trim()) return { erro: erro(400, "Informe a serie da nota fiscal (texto).") };
  if (typeof corpo.emissao !== "string" || !corpo.emissao.trim()) return { erro: erro(400, "Informe a data de emissao da nota (AAAA-MM-DD).") };
  const itens = corpo.itens;
  if (!Array.isArray(itens) || !itens.length) return { erro: erro(400, "Informe os itens da nota (lista com produto e quantidade).") };
  if (itens.length > MAX_ITENS) return { erro: erro(400, `No maximo ${MAX_ITENS} itens por nota.`) };
  for (const it of itens) {
    if (!ehObjeto(it) || typeof it.produto !== "string" || typeof it.quantidade !== "number")
      return { erro: erro(400, "Cada item precisa de produto (texto) e quantidade (numero).") };
    if ((it.lote !== undefined && typeof it.lote !== "string") || (it.validade !== undefined && typeof it.validade !== "string"))
      return { erro: erro(400, "lote e validade devem ser texto.") };
  }

  // 422 / 409: a regra recusou
  const numero = numeroNF(corpo.numero);
  if (!numero) return { erro: erro(422, "Numero da nota deve ter de 1 a 9 digitos (e nao pode ser zero).") };
  const serie = corpo.serie.trim().toUpperCase();
  if (!/^[A-Z0-9]+$/.test(serie) || serie.length > TAM_SERIE) return { erro: erro(422, `Serie da nota deve ter de 1 a ${TAM_SERIE} letras ou numeros.`) };
  const emissao = corpo.emissao.trim();
  if (!isoValido(emissao)) return { erro: erro(422, "Data de emissao invalida (use AAAA-MM-DD).") };
  if (emissao > hoje) return { erro: erro(422, "A data de emissao da nota nao pode ser futura.") };

  const pc = sc7De(E, filial, corpo.pedido.trim());
  if (!pc) return { erro: erro(422, `Pedido de compra ${corpo.pedido.trim()} nao encontrado nesta unidade.`) };
  if (!emAberto(pc)) return { erro: erro(409, `Pedido de compra ${pc.numero} ja foi todo recebido.`, { status: pc.status }) };
  const dup = E.sf1.find(n => n.filial === filial && n.numero === numero && n.serie === serie && n.fornecedor === pc.fornecedor);
  if (dup) return { erro: erro(409, `Nota ${numero}/${serie} do fornecedor ${pc.fornecedor} ja foi lancada (pedido ${dup.pedido}).`, { pedido: dup.pedido }) };

  const linhas = [], validadeLote = new Map(), soma = new Map();
  for (const it of itens) {
    const item = pc.itens.find(i => i.produto === it.produto);
    if (!item) return { erro: erro(422, `Produto ${semAcento(it.produto)} nao consta no pedido ${pc.numero}.`) };
    if (!qtdValida(it.quantidade)) return { erro: erro(422, `Quantidade invalida para ${it.produto} (maior que zero, com ate 2 casas).`) };
    let lote = "", validade = "";
    if (E.produtos[it.produto].rastro === "L") {
      lote = texto(it.lote).toUpperCase();
      validade = texto(it.validade);
      if (!lote) return { erro: erro(422, `Informe o lote de ${it.produto} (material com controle de lote).`) };
      if (lote.length > TAM_LOTE) return { erro: erro(422, `Lote de ${it.produto} passa de ${TAM_LOTE} caracteres.`) };
      if (!isoValido(validade)) return { erro: erro(422, `Informe a validade do lote ${lote} de ${it.produto} (AAAA-MM-DD).`) };
      if (validade <= hoje) return { erro: erro(422, `Validade do lote ${lote} de ${it.produto} (${validade}) precisa ser depois de hoje.`) };
      // o mesmo lote tem uma validade so (no estoque e dentro da propria nota)
      const naBase = lotesDe(E, filial, it.produto).find(l => l[0] === lote);
      const chave = `${it.produto}|${lote}`;
      const anterior = naBase ? naBase[1] : validadeLote.get(chave);
      if (anterior && anterior !== validade)
        return { erro: erro(422, `Lote ${lote} de ${it.produto} ja existe com validade ${anterior}. Confira a nota.`) };
      validadeLote.set(chave, validade);
    }
    soma.set(it.produto, arred((soma.get(it.produto) || 0) + it.quantidade, 4));
    linhas.push({ produto: it.produto, quantidade: it.quantidade, lote, validade });
  }
  const excessos = [];
  for (const [cod, q] of soma) {
    const falta = pendente(pc.itens.find(i => i.produto === cod));
    if (q > falta) excessos.push(`${cod}: nota com ${q}, pendente ${falta}`);
  }
  if (excessos.length) return { erro: erro(422, `Quantidade acima do pendente no pedido ${pc.numero}:\n- ` + excessos.join("\n- ")) };
  return { pc, numero, serie, emissao, linhas };
}

// ---------- Alertas e indicadores (o painel junta os de todos os domínios) ----------
export function alertas(E, filial, hoje) {
  const r = [];
  const atrasados = (E.sc7 || []).filter(p => p.filial === filial && atrasado(p, hoje));
  if (atrasados.length) r.push({ tom: "critico", modulo: "Recebimento", link: "#/recebimento",
    texto: `${atrasados.length} pedido(s) de compra com entrega atrasada (${atrasados.map(p => p.numero).join(", ")})` });
  const abertas = (E.sc1 || []).filter(s => s.filial === filial && s.status === "aberta");
  if (abertas.length) {
    const acima = abertas.filter(s => s.valor > LIMITE_ALCADA).length;
    r.push({ tom: "atencao", modulo: "Compras", link: "#/compras/aprovar",
      texto: `${abertas.length} solicitação(ões) de compra aguardando aprovação${acima ? ` (${acima} acima da alçada: só a Gestão aprova)` : ""}` });
  }
  const aprovadas = (E.sc1 || []).filter(s => s.filial === filial && s.status === "aprovada").length;
  if (aprovadas) r.push({ tom: "info", modulo: "Compras", link: "#/compras/pedidos",
    texto: `${aprovadas} solicitação(ões) aprovada(s) esperando pedido de compra` });
  return r;
}

export function indicadores(E, filial, hoje) {
  const abertas = (E.sc1 || []).filter(s => s.filial === filial && s.status === "aberta");
  const pedidos = (E.sc7 || []).filter(p => p.filial === filial);
  const pendentes = pedidos.filter(emAberto);
  const atrasados = pendentes.filter(p => atrasado(p, hoje)).length;
  const mes = inicioMes(hoje);
  const acima = abertas.filter(s => s.valor > LIMITE_ALCADA).length;
  return [
    { rotulo: "Solicitações aguardando aprovação", valor: abertas.length, tom: abertas.length ? "atencao" : "", link: "#/compras/aprovar",
      detalhe: acima ? `${acima} acima da alçada de Compras` : "" },
    { rotulo: "Pedidos em aberto", valor: arred(somar(pendentes, valorPendente)), formato: "moeda", tom: atrasados ? "critico" : "",
      link: "#/recebimento", detalhe: `${pendentes.length} pedido(s) a receber${atrasados ? `, ${atrasados} atrasado(s)` : ""}` },
    { rotulo: "Compras no mês", valor: arred(somar(pedidos.filter(p => p.emissao >= mes && p.emissao <= hoje), p => p.valor)),
      formato: "moeda", destaque: true, link: "#/compras/pedidos", detalhe: "pedidos de compra emitidos no mês" }
  ];
}

// ---------- Rotas ----------
export const rotas = [
  {
    rota: "GET /api/hm/v1/solicitacoes",
    descricao: "Solicitacoes de compra da unidade (SC1), com filtro opcional por status, e a alcada de Compras",
    fn: ({ E, filial, query }) => {
      const status = texto(query.status);
      if (status && !STATUS_SC.includes(status)) return erro(400, `Parametro status deve ser ${STATUS_SC.join(", ")}.`);
      const lista = E.sc1.filter(s => s.filial === filial && (!status || s.status === status))
        .sort((a, b) => b.numero.localeCompare(a.numero)).map(s => vistaSC(E, s));
      return ok({ alcada: LIMITE_ALCADA, solicitacoes: lista });
    }
  },
  {
    rota: "POST /api/hm/v1/solicitacoes",
    papeis: ["suprimentos", "farmacia", "assistencial", "academico"],
    descricao: "Solicitacao de compra de um setor (MATA110): centro de custo, itens e valor estimado pelo custo do cadastro",
    fn: ctx => {
      const { E, filial, corpo, hoje, papel } = ctx;
      if (!ehObjeto(corpo)) return erro(400, "Corpo da requisicao nao eh um JSON valido.");
      if (corpo.observacao !== undefined && typeof corpo.observacao !== "string") return erro(400, "observacao deve ser texto.");
      const conf = conferirItens(E, corpo.itens);
      if (conf.erro) return conf.erro;
      const cc = texto(corpo.centroCusto);
      const erroCC = validaCC(E, filial, cc);
      if (erroCC) return erro(422, erroCC);
      const observacao = texto(corpo.observacao);
      if (observacao.length > TAM_TEXTO) return erro(422, `A observacao passa de ${TAM_TEXTO} caracteres.`);
      const sc = gravarSolicitacao(E, { filial, emissao: hoje, centroCusto: cc, origem: "manual", solicitante: papel, observacao, itens: conf.itens });
      ctx.registro = `Solicitacao de compra ${sc.numero} para o centro de custo ${cc} (${sc.itens.length} item(ns), ${reais(sc.valor)})`;
      const acima = sc.valor > LIMITE_ALCADA;
      return ok({ numero: sc.numero, status: sc.status, centroCusto: cc, valor: sc.valor, acimaAlcada: acima, itens: vistaSC(E, sc).itens,
                  mensagem: `Solicitacao gravada. Aguardando aprovacao${acima ? " da Gestao (acima da alcada de Compras)" : " de Compras"}.` }, 201);
    }
  },
  {
    rota: "GET /api/hm/v1/solicitacoes/sugestao",
    descricao: "Previa da sugestao pelo ponto de pedido: materiais abaixo do ponto e quantidade (2 x ponto - saldo)",
    fn: ({ E, filial, hoje }) => ok(planejarSugestao(E, filial, hoje))
  },
  {
    rota: "POST /api/hm/v1/solicitacoes/sugestao",
    papeis: ["suprimentos", "farmacia"],
    descricao: "Gera a solicitacao de compra com os materiais abaixo do ponto de pedido (MATA170), no CC do almoxarifado",
    fn: ctx => {
      const { E, filial, hoje, papel } = ctx;
      const plano = planejarSugestao(E, filial, hoje);
      if (!plano.itens.length) return erro(422, "Nenhum material abaixo do ponto de pedido nesta unidade.");
      const novos = plano.itens.filter(i => !i.solicitacao);
      if (!novos.length) {
        const nums = [...new Set(plano.itens.map(i => i.solicitacao))];
        return erro(409, `Os materiais abaixo do ponto de pedido ja estao em sugestao em aberto (${nums.join(", ")}). Aprove ou reprove antes de sugerir de novo.`,
                    { solicitacoes: nums });
      }
      const erroCC = validaCC(E, filial, plano.centroCusto);
      if (erroCC) return erro(422, erroCC);
      const sc = gravarSolicitacao(E, { filial, emissao: hoje, centroCusto: plano.centroCusto, origem: "sugestao", solicitante: papel,
        observacao: "Sugestao pelo ponto de pedido (2 x ponto de pedido - saldo)", itens: novos.map(i => [i.produto, i.quantidade]) });
      const ignorados = plano.itens.filter(i => i.solicitacao).map(i => ({ produto: i.produto, solicitacao: i.solicitacao }));
      ctx.registro = `Solicitacao de compra ${sc.numero} sugerida pelo ponto de pedido (${sc.itens.length} item(ns), ${reais(sc.valor)})`;
      return ok({ numero: sc.numero, status: sc.status, centroCusto: sc.centroCusto, valor: sc.valor, acimaAlcada: sc.valor > LIMITE_ALCADA,
                  itens: vistaSC(E, sc).itens, ignorados,
                  mensagem: `Solicitacao gravada com ${sc.itens.length} material(is) abaixo do ponto de pedido.` +
                            (ignorados.length ? ` ${ignorados.length} ja estava(m) em sugestao aberta.` : "") }, 201);
    }
  },
  {
    rota: "POST /api/hm/v1/solicitacoes/:numero/aprovar",
    papeis: ["suprimentos"],
    descricao: "Aprova uma solicitacao aberta. Alcada: Compras aprova ate R$ 5.000,00; acima disso, so a Gestao",
    fn: ctx => {
      const { E, filial, params, papel, hoje } = ctx;
      const sc = sc1De(E, filial, params.numero);
      if (!sc) return erro(404, `Solicitacao ${params.numero} nao encontrada nesta unidade.`);
      if (sc.status !== "aberta")
        return erro(409, `Solicitacao ${sc.numero} esta ${sc.status}: so solicitacao aberta pode ser aprovada.`, { status: sc.status });
      if (sc.valor > LIMITE_ALCADA && papel !== "gestor")
        return erro(403, `Solicitacao ${sc.numero} de ${reais(sc.valor)} passa da alcada de Compras (ate ${reais(LIMITE_ALCADA)}). So o perfil Gestao pode aprovar.`);
      sc.status = "aprovada";
      sc.decisao = { papel, data: hoje, motivo: "" };
      ctx.registro = `Solicitacao de compra ${sc.numero} aprovada (${reais(sc.valor)})`;
      return ok({ numero: sc.numero, status: sc.status, valor: sc.valor, mensagem: "Solicitacao aprovada. Ja pode virar pedido de compra." });
    }
  },
  {
    rota: "POST /api/hm/v1/solicitacoes/:numero/reprovar",
    papeis: ["suprimentos"],
    descricao: "Reprova uma solicitacao aberta, com motivo obrigatorio",
    fn: ctx => {
      const { E, filial, params, corpo, papel, hoje } = ctx;
      if (!ehObjeto(corpo) || typeof corpo.motivo !== "string" || !corpo.motivo.trim())
        return erro(400, "Informe o motivo da reprovacao (texto).");
      const motivo = corpo.motivo.trim();
      if (motivo.length > TAM_TEXTO) return erro(422, `O motivo passa de ${TAM_TEXTO} caracteres.`);
      const sc = sc1De(E, filial, params.numero);
      if (!sc) return erro(404, `Solicitacao ${params.numero} nao encontrada nesta unidade.`);
      if (sc.status !== "aberta")
        return erro(409, `Solicitacao ${sc.numero} esta ${sc.status}: so solicitacao aberta pode ser reprovada.`, { status: sc.status });
      sc.status = "reprovada";
      sc.decisao = { papel, data: hoje, motivo };
      ctx.registro = `Solicitacao de compra ${sc.numero} reprovada`;
      return ok({ numero: sc.numero, status: sc.status, motivo, mensagem: "Solicitacao reprovada." });
    }
  },
  {
    rota: "GET /api/hm/v1/pedidos",
    descricao: "Pedidos de compra da unidade (SC7) com o que falta receber; status pode ser lista (aberto,parcial)",
    fn: ({ E, filial, query, hoje }) => {
      const status = texto(query.status) ? texto(query.status).split(",").map(s => s.trim()) : [];
      if (status.some(s => !STATUS_PC.includes(s))) return erro(400, `Parametro status deve ser ${STATUS_PC.join(", ")} (um ou mais, separados por virgula).`);
      const lista = E.sc7.filter(p => p.filial === filial && (!status.length || status.includes(p.status)))
        .sort((a, b) => b.numero.localeCompare(a.numero)).map(p => vistaPC(E, p, hoje));
      return ok({ pedidos: lista });
    }
  },
  {
    rota: "POST /api/hm/v1/pedidos",
    papeis: ["suprimentos"],
    descricao: "Pedido de compra (MATA121) a partir de solicitacoes aprovadas da unidade, para um fornecedor",
    fn: ctx => {
      const { E, filial, corpo, hoje } = ctx;
      if (!ehObjeto(corpo)) return erro(400, "Corpo da requisicao nao eh um JSON valido.");
      const lista = corpo.solicitacoes;
      if (!Array.isArray(lista) || !lista.length || lista.some(n => typeof n !== "string" || !n.trim()))
        return erro(400, "Informe as solicitacoes (lista com os numeros das solicitacoes aprovadas).");
      if (lista.length > MAX_SOLICITACOES) return erro(400, `No maximo ${MAX_SOLICITACOES} solicitacoes por pedido.`);
      if (typeof corpo.fornecedor !== "string" || !corpo.fornecedor.trim()) return erro(400, "Informe o fornecedor (codigo, texto).");
      const fornecedor = corpo.fornecedor.trim();
      if (!fornecedorCompras(E, fornecedor)) return erro(422, `Fornecedor ${semAcento(fornecedor)} nao encontrado entre os fornecedores de compras.`);
      const scs = [];
      for (const n of new Set(lista.map(x => x.trim()))) {
        const sc = sc1De(E, filial, n);
        if (!sc) return erro(422, `Solicitacao ${n} nao encontrada nesta unidade.`);
        if (sc.status !== "aprovada")
          return erro(409, `Solicitacao ${n} esta ${sc.status}${sc.pedido ? " (pedido " + sc.pedido + ")" : ""}: so solicitacao aprovada vira pedido.`,
                      { status: sc.status });
        scs.push(sc);
      }
      if (new Set(scs.flatMap(s => s.itens.map(i => i.produto))).size > MAX_ITENS)
        return erro(422, `O pedido passaria de ${MAX_ITENS} itens. Divida em mais de um.`);
      const pc = gravarPedido(E, { filial, emissao: hoje, fornecedor, solicitacoes: scs });
      ctx.registro = `Pedido de compra ${pc.numero} para o fornecedor ${fornecedor} (${reais(pc.valor)}), solicitacoes ${pc.solicitacoes.join(", ")}`;
      const v = vistaPC(E, pc, hoje);
      return ok({ numero: pc.numero, fornecedor, nomeFornecedor: v.nomeFornecedor, emissao: pc.emissao, entrega: pc.entrega,
                  valor: pc.valor, solicitacoes: pc.solicitacoes, itens: v.itens,
                  mensagem: `Pedido de compra gravado. Entrega prevista em ${pc.entrega}.` }, 201);
    }
  },
  {
    rota: "POST /api/hm/v1/notas-entrada",
    papeis: ["suprimentos", "farmacia"],
    descricao: "Nota fiscal de entrada (MATA103) contra um pedido: entrada nos lotes do estoque e titulo a pagar (SE2)",
    fn: ctx => {
      const { E, filial, corpo, hoje } = ctx;
      const c = conferirNota(E, filial, corpo, hoje);
      if (c.erro) return c.erro;
      // Tudo conferido: grava estoque (SB8/SB2), pedido (SC7), nota (SF1) e título (SE2). Se algo falhar, o roteador desfaz.
      const { nf, titulo } = gravarNota(E, { filial, numero: c.numero, serie: c.serie, emissao: c.emissao, entrada: hoje, pc: c.pc, linhas: c.linhas });
      ctx.registro = `NF ${nf.numero}/${nf.serie} do fornecedor ${nf.fornecedor} (pedido ${nf.pedido}, ${reais(nf.valor)}): titulo a pagar ${titulo.numero}`;
      return ok({ numero: nf.numero, serie: nf.serie, fornecedor: nf.fornecedor, pedido: nf.pedido, statusPedido: c.pc.status,
                  valor: nf.valor, titulo: { numero: titulo.numero, vencimento: titulo.vencimento, valor: titulo.valor },
                  itens: vistaNF(E, nf).itens,
                  mensagem: `Nota de entrada gravada. Estoque atualizado e titulo a pagar ${titulo.numero} gerado.` }, 201);
    }
  },
  {
    rota: "GET /api/hm/v1/notas-entrada",
    descricao: "Notas fiscais de entrada da unidade dos ultimos dias, com o titulo a pagar que cada uma gerou",
    fn: ({ E, filial, query, hoje }) => {
      const dias = diasDaQuery(query, 30);
      if (dias === null) return erro(400, "Parametro dias deve ser inteiro entre 0 e 365.");
      const desde = somaDias(hoje, -dias);
      const lista = E.sf1.filter(n => n.filial === filial && n.entrada >= desde)
        .sort((a, b) => b.entrada.localeCompare(a.entrada) || b.titulo.localeCompare(a.titulo)).map(n => vistaNF(E, n));
      return ok({ notas: lista, valorTotal: arred(somar(lista, n => n.valor)) });
    }
  }
];
