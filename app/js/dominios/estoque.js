/*
 * Estoque por unidade (filial): saldo (SB2), lotes (SB8), movimentos internos (SD3) e requisições de kit (ZZ3).
 * Espelha os fontes ADVPL do projeto:
 *   U_HMLOTES -> lotesFEFO | U_HMVLDCC -> validaCC (cadastros.js) | U_HMRQKIT -> requisitarKit
 *   HMESTAPI  -> rotas /saldo, /requisicoes, /alertas | HMEST004 -> alertasEstoque
 *
 * Funções de movimento usadas por OUTROS domínios (farmácia, recebimento, centro cirúrgico, pesquisa):
 *   planejarSaida(E, filial, produto, quantidade, hoje) -> {linhas:[{lote, validade, quantidade}], falta}   (não grava)
 *   gravarSaida(E, cab, produto, linhas)  -> linhas da SD3 gravadas    cab = {filial, doc, emissao, tm, cc, projeto, paciente, origem}
 *   gravarEntrada(E, filial, produto, lote, validade, quantidade)      (entrada de nota ou de transferência)
 *   novoDoc(E) -> número do documento da SD3
 * Regra de ouro: CONFERIR TUDO antes e só depois gravar. Se algo falhar no meio, o roteador desfaz (transação).
 */
import { ok, erro, proximo, arred, texto, ehObjeto, diasDaQuery, somar, semAcento, chaveBusca } from "../nucleo/util.js";
import { somaDias, diasEntre, isoValido } from "../nucleo/datas.js";
import { validaCC, descCC, existe } from "./cadastros.js";

export const id = "estoque";

export const DIAS_AVISO = 30;       // ES_HMDIASV
const MAX_LINHAS = 999;             // limite da MATA241
const MAX_KITS = 999;               // ZZ3_QTDKIT N 3
const TAM_CIRURGIA = 15;            // ZZ3_CIRURG C 15
const TAM_OBSERVACAO = 120;         // mesmo limite das outras observações (a tela já corta em 120)
export const TM_REQUISICAO = "501"; // ES_HMTMREQ
export const TM_DISPENSACAO = "502";
export const TM_TRANSF_SAI = "999"; // RE4: movimento automático, NÃO é consumo
export const TM_TRANSF_ENT = "499"; // DE4

// ---------- Semente: estoque inicial (validades relativas a hoje, para a demonstração não envelhecer) ----------
function lotes(hoje, lista) {
  const r = {};
  for (const [cod, ...ls] of lista) r[cod] = ls.map(([lote, dias, saldo]) => [lote, somaDias(hoje, dias), saldo]);
  return r;
}

// Gerador pseudoaleatório com semente fixa: o histórico é sempre o mesmo
function sorteador(seed) {
  let s = seed;
  return () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
}

// Ponto de pedido por unidade. O cadastro do produto (compartilhado) traz o padrão; aqui ficam as exceções
// de cada unidade, como os indicadores de produto por filial do Protheus (TODO: confirmar no TDN a tabela SBZ).
// 0 = a unidade não estoca o material: não entra no alerta nem na sugestão de compra.
const MED = ["MED000201", "MED000202", "MED000203", "MED000204", "MED000205", "MED000206", "MED000207"];
const EMIN_UNIDADE = {
  "03": { MED000205: 0 }, // especialidades: sem obstetrícia, não estoca ocitocina
  "04": { MAT000101: 30, MAT000102: 0, MAT000103: 40, MAT000104: 0, MAT000105: 0, MAT000106: 0, MAT000107: 100,
          MAT000108: 0, MAT000109: 200, MAT000110: 30, ...Object.fromEntries(MED.map(c => [c, 0])) } // faculdade: só o laboratório
};

export function pontoPedido(E, filial, cod) {
  const proprio = E.emin && E.emin[filial];
  if (proprio && cod in proprio) return proprio[cod];
  return E.produtos[cod] ? E.produtos[cod].emin : 0;
}

export function semente(E, hoje) {
  E.emin = structuredClone(EMIN_UNIDADE);
  E.sb2 = {
    "01": { MAT000102: 260, MAT000109: 1200, MAT000110: 150 },
    "02": { MAT000102: 180, MAT000109: 800, MAT000110: 220 },
    "03": { MAT000102: 140, MAT000110: 90 },
    "04": { MAT000109: 300, MAT000110: 40 }
  };
  E.sb8 = {
    "01": lotes(hoje, [
      ["MAT000101", ["LV2511", -3, 12], ["LV2601", 21, 8], ["LV2603", 95, 60], ["LV2607", 210, 80]],
      ["MAT000103", ["G2602", 40, 90], ["G2605", 150, 50]],
      ["MAT000104", ["F2604", 120, 40], ["F2609", 280, 30]],
      ["MAT000105", ["B2608", 250, 95]],
      ["MAT000106", ["S2512", 12, 3], ["S2606", 180, 20]],
      ["MAT000107", ["SR2603", 100, 900]],
      ["MAT000108", ["EQ2604", 130, 260]],
      ["MED000201", ["C2601", 25, 18], ["C2604", 130, 30]],
      ["MED000202", ["DP2602", 70, 400]],
      ["MED000203", ["CF2601", 28, 60]],
      ["MED000204", ["SF2605", 160, 520]],
      ["MED000205", ["OC2603", 90, 40]],
      ["MED000206", ["EN2602", 50, 75]],
      ["MED000207", ["PC2606", 200, 2000]]
    ]),
    "02": lotes(hoje, [
      ["MAT000101", ["LV2604", 120, 120]],
      ["MAT000103", ["G2603", 80, 140]],
      ["MAT000104", ["F2605", 150, 30]],
      ["MAT000105", ["B2607", 220, 60]],
      ["MAT000106", ["S2604", 110, 25]],
      ["MAT000107", ["SR2605", 150, 600]],
      ["MAT000108", ["EQ2606", 190, 150]],
      ["MED000201", ["C2603", 80, 35]],
      ["MED000202", ["DP2604", 120, 250]],
      ["MED000204", ["SF2604", 140, 300]],
      ["MED000205", ["OC2602", 18, 30], ["OC2606", 170, 120]],
      ["MED000207", ["PC2605", 160, 900]]
    ]),
    "03": lotes(hoje, [
      ["MAT000101", ["LV2605", 150, 90]],
      ["MAT000105", ["B2606", 180, 70]],
      ["MAT000107", ["SR2604", 130, 300]],
      ["MAT000108", ["EQ2605", 160, 120]],
      ["MED000202", ["DP2603", 95, 150]],
      ["MED000203", ["CF2604", 120, 140]],
      ["MED000204", ["SF2603", 100, 200]],
      ["MED000206", ["EN2604", 110, 40]]
    ]),
    "04": lotes(hoje, [
      ["MAT000101", ["LV2602", 45, 40]],
      ["MAT000103", ["G2604", 100, 30]],
      ["MAT000107", ["SR2606", 200, 150]]
    ])
  };

  // Histórico de consumo dos últimos 28 dias (documentos 000004100 em diante), para custos e gráficos.
  // É só histórico: o saldo acima já é o de hoje.
  E.sd3 = [];
  E.zz3 = [];
  const sorte = sorteador(20261203);
  const padroes = [
    ["01", "110201", ["MAT000101", "MAT000102", "MAT000103", "MAT000105"]],
    ["01", "120101", ["MAT000107", "MAT000108", "MED000202", "MED000204", "MED000206"]],
    ["01", "130101", ["MAT000107", "MAT000109", "MED000202", "MED000207"]],
    ["01", "140101", ["MAT000108", "MED000204", "MED000207"]],
    ["02", "210101", ["MAT000101", "MAT000103", "MED000205"]],
    ["02", "220101", ["MAT000107", "MAT000108", "MED000204"]],
    ["02", "230101", ["MAT000107", "MED000202", "MED000207"]],
    ["03", "310101", ["MAT000101", "MAT000105", "MAT000110", "MED000203"]],
    ["03", "340101", ["MAT000108", "MED000204", "MED000206"]],
    ["04", "410101", ["MAT000101", "MAT000107", "MAT000109"], ""],
    ["04", "440101", ["MAT000107", "MAT000103"], "PRJ001"],
    ["04", "440101", ["MAT000101", "MAT000109"], "PRJ002"]
  ];
  E.seq.SD3 = 4100; // no máximo 27 dias x 12 setores = 324 documentos: termina antes do 000004512
  for (let d = -28; d <= -2; d++) {
    for (const [filial, ccod, prods, projeto = ""] of padroes) {
      if (sorte() < 0.55) continue; // nem todo setor requisita todo dia
      const doc = novoDoc(E);
      for (const cod of prods) {
        if (sorte() < 0.35) continue;
        const p = E.produtos[cod];
        const qtd = Math.max(1, Math.round((p.custo > 5 ? 3 : 20) * (0.4 + sorte())));
        E.sd3.push(linhaSD3({ filial, doc, emissao: somaDias(hoje, d), tm: TM_REQUISICAO, cc: ccod, projeto,
                              paciente: "", origem: "Requisicao do setor" }, cod, p, "", "", qtd));
      }
    }
  }
  // Ajusta o contador: o próximo documento é 000004513 (mesmo número dos testes e do exemplo da API)
  E.seq.SD3 = Math.max(E.seq.SD3, 4512);

  // ZZ3 000001: uma cesariana de ontem, já com o documento 000004512
  const kit1 = E.kits["000001"];
  const docKit = novoDoc(E);
  const lotesOntem = { MAT000101: "LV2511", MAT000103: "G2602", MAT000104: "F2604", MAT000105: "B2608",
                       MAT000106: "S2512", MED000201: "C2601" };
  for (const [cod, q] of kit1.itens) {
    const lote = lotesOntem[cod] || "";
    const val = lote ? E.sb8["01"][cod].find(l => l[0] === lote)[1] : "";
    E.sd3.push(linhaSD3({ filial: "01", doc: docKit, emissao: somaDias(hoje, -1), tm: TM_REQUISICAO, cc: "110301",
                          projeto: "", paciente: "", origem: "ZZ3 000001" }, cod, E.produtos[cod], lote, val, q));
  }
  E.zz3.push({ filial: "01", numero: proximo(E, "ZZ3", 6), documento: docKit, data: somaDias(hoje, -1), kit: "000001",
               quantidade: 1, centroCusto: "110301", cirurgia: "CIR2026004498", complementar: false, paciente: "" });
}

// ---------- Funções de movimento (exportadas para outros domínios) ----------
export const novoDoc = E => proximo(E, "SD3", 9);

function linhaSD3(cab, cod, p, lote, validade, quantidade) {
  return { filial: cab.filial, doc: cab.doc, emissao: cab.emissao, tm: cab.tm, cc: cab.cc || "", projeto: cab.projeto || "",
           paciente: cab.paciente || "", origem: cab.origem || "", produto: cod, local: p.local, lote, validade,
           quantidade, custo: arred(quantidade * p.custo), estorno: false };
}

const lotesDe = (E, filial, cod) => (E.sb8[filial] && E.sb8[filial][cod]) || [];

// U_HMLOTES: lotes válidos com saldo, do que vence antes para o que vence depois (FEFO)
export function lotesFEFO(E, filial, cod, hoje) {
  return lotesDe(E, filial, cod)
    .filter(l => l[1] >= hoje && l[2] > 0)
    .sort((a, b) => (a[1] === b[1] ? a[0].localeCompare(b[0]) : a[1].localeCompare(b[1])));
}

// Saldo do armazém (SB2): para produto com lote, a soma de TODOS os lotes, inclusive vencidos
export function saldoArmazem(E, filial, cod) {
  const p = E.produtos[cod];
  if (!p) return 0;
  if (p.rastro === "L") return arred(somar(lotesDe(E, filial, cod), l => l[2]));
  return (E.sb2[filial] && E.sb2[filial][cod]) || 0;
}

// Disponível para sair hoje (sem lote vencido)
export function disponivel(E, filial, cod, hoje) {
  const p = E.produtos[cod];
  if (!p) return 0;
  return p.rastro === "L" ? arred(somar(lotesFEFO(E, filial, cod, hoje), l => l[2])) : saldoArmazem(E, filial, cod);
}

// Planeja a saída por FEFO, sem gravar nada
export function planejarSaida(E, filial, cod, quantidade, hoje) {
  const p = E.produtos[cod];
  const linhas = [];
  let falta = arred(quantidade, 4);
  if (p.rastro === "L") {
    for (const [lote, validade, saldo] of lotesFEFO(E, filial, cod, hoje)) {
      if (falta <= 0) break;
      const usar = Math.min(falta, saldo);
      linhas.push({ lote, validade, quantidade: usar });
      falta = arred(falta - usar, 4);
    }
  } else {
    const disp = saldoArmazem(E, filial, cod);
    if (disp >= falta) { linhas.push({ lote: "", validade: "", quantidade: falta }); falta = 0; }
  }
  return { linhas, falta };
}

// Grava a saída planejada: baixa SB8/SB2 e registra a SD3
export function gravarSaida(E, cab, cod, linhas) {
  const p = E.produtos[cod];
  return linhas.map(l => {
    if (l.lote) {
      const reg = lotesDe(E, cab.filial, cod).find(x => x[0] === l.lote);
      reg[2] = arred(reg[2] - l.quantidade, 4);
    } else {
      E.sb2[cab.filial][cod] = arred(E.sb2[cab.filial][cod] - l.quantidade, 4);
    }
    const linha = linhaSD3(cab, cod, p, l.lote, l.validade, l.quantidade);
    E.sd3.push(linha);
    return linha;
  });
}

// Entrada em estoque (nota fiscal ou transferência): soma no lote (ou cria) ou na SB2
export function gravarEntrada(E, filial, cod, lote, validade, quantidade) {
  const p = E.produtos[cod];
  if (p.rastro === "L") {
    E.sb8[filial] = E.sb8[filial] || {};
    const ls = (E.sb8[filial][cod] = E.sb8[filial][cod] || []);
    const reg = ls.find(x => x[0] === lote);
    if (reg) reg[2] = arred(reg[2] + quantidade, 4);
    else ls.push([lote, validade, quantidade]);
  } else {
    E.sb2[filial] = E.sb2[filial] || {};
    E.sb2[filial][cod] = arred((E.sb2[filial][cod] || 0) + quantidade, 4);
  }
}

export const descricaoItem = (E, l) => {
  const p = E.produtos[l.produto];
  return { produto: l.produto, descricao: p.desc, local: l.local, unidade: p.um, lote: l.lote,
           validade: l.validade, quantidade: l.quantidade, custo: l.custo };
};

// Confere uma lista de itens {produto, quantidade} e planeja tudo. Junta TODAS as faltas numa mensagem só.
// Devolve {erro} (resposta pronta 400/422) ou {planos: [[produto, linhas], ...]} para gravarSaida.
export function planejarItens(E, filial, itens, hoje) {
  if (!Array.isArray(itens) || !itens.length) return { erro: erro(400, "Informe os itens (lista com produto e quantidade).") };
  if (itens.length > 50) return { erro: erro(400, "No maximo 50 itens por pedido.") };
  // O mesmo produto pode vir em mais de uma linha: soma antes de planejar, senão o mesmo lote sairia duas vezes
  const total = new Map();
  for (const it of itens) {
    if (!ehObjeto(it) || typeof it.produto !== "string" || typeof it.quantidade !== "number")
      return { erro: erro(400, "Cada item precisa de produto (texto) e quantidade (numero).") };
    if (!existe(E.produtos, it.produto)) return { erro: erro(422, `Produto ${semAcento(it.produto)} nao encontrado.`) };
    if (!(it.quantidade > 0) || arred(it.quantidade, 2) !== it.quantidade)
      return { erro: erro(422, `Quantidade invalida para ${it.produto} (maior que zero, ate 2 casas).`) };
    total.set(it.produto, arred((total.get(it.produto) || 0) + it.quantidade, 4));
  }
  const planos = [], faltas = [];
  for (const [cod, quantidade] of total) {
    const p = E.produtos[cod];
    const plano = planejarSaida(E, filial, cod, quantidade, hoje);
    // Mesmas mensagens do HMEST02Itn (ADVPL). Mensagem da API sem acento: a descrição do cadastro passa por semAcento
    if (plano.falta > 0) faltas.push(p.rastro === "L"
      ? `${cod} ${semAcento(p.desc)}: faltam ${plano.falta} em lotes dentro da validade`
      : `${cod} ${semAcento(p.desc)}: pede ${quantidade}, disponivel ${saldoArmazem(E, filial, cod)}`);
    planos.push([cod, plano.linhas]);
  }
  if (faltas.length) return { erro: erro(422, "Saldo insuficiente:\n- " + faltas.join("\n- ")) };
  return { planos };
}

// ---------- U_HMRQKIT (também usada pelo centro cirúrgico) ----------
export function requisitarKit(E, filial, corpo, hoje) {
  // 400: pedido mal formado
  if (!ehObjeto(corpo)) return erro(400, "Corpo da requisicao nao eh um JSON valido.");
  if (typeof corpo.kit !== "string" || !corpo.kit.trim()) return erro(400, "Informe o kit (texto).");
  if (typeof corpo.quantidade !== "number" || !Number.isFinite(corpo.quantidade)) return erro(400, "Informe a quantidade de kits (numero).");
  if (typeof corpo.cirurgia !== "string" || !corpo.cirurgia.trim()) return erro(400, "Informe o numero da cirurgia (texto).");
  if (corpo.complementar !== undefined && typeof corpo.complementar !== "boolean") return erro(400, "complementar deve ser true ou false.");
  if (corpo.paciente !== undefined && typeof corpo.paciente !== "string") return erro(400, "paciente deve ser texto (prontuario).");
  if (corpo.centroCusto !== undefined && typeof corpo.centroCusto !== "string") return erro(400, "centroCusto deve ser texto.");

  const kit = corpo.kit.trim(), qtd = corpo.quantidade, cirurgia = corpo.cirurgia.trim(), paciente = texto(corpo.paciente);
  let cc = texto(corpo.centroCusto);

  // 422: a regra recusou
  if (qtd <= 0) return erro(422, "Informe a quantidade de kits (maior que zero).");
  if (!Number.isInteger(qtd)) return erro(422, "A quantidade de kits deve ser um numero inteiro.");
  if (qtd > MAX_KITS) return erro(422, `A quantidade de kits passa do limite (${MAX_KITS}).`);
  if (cirurgia.length > TAM_CIRURGIA) return erro(422, `O numero da cirurgia passa de ${TAM_CIRURGIA} caracteres.`);
  const k = existe(E.kits, kit) && E.kits[kit];
  if (!k) return erro(422, `Kit ${kit} nao encontrado.`);
  if (k.bloq) return erro(422, `Kit ${kit} esta bloqueado.`);
  if (paciente && !(E.pacientes || []).some(p => p.prontuario === paciente)) return erro(422, `Paciente ${paciente} nao encontrado.`);
  cc = cc || k.cc;
  const erroCC = validaCC(E, filial, cc);
  if (erroCC) return erro(422, erroCC);

  // 409: o mesmo kit para a mesma cirurgia já foi requisitado (ZZ3, índice 2: filial + cirurgia)
  const anterior = E.zz3.find(z => z.filial === filial && z.cirurgia === cirurgia && z.kit === kit);
  if (anterior && !corpo.complementar)
    return erro(409, `Kit ${kit} ja foi requisitado para a cirurgia ${cirurgia} (requisicao ${anterior.numero}). ` +
                     "Se for mesmo outro kit, envie como complementar.", { numero: anterior.numero });

  const plano = planejarItens(E, filial, k.itens.map(([produto, q]) => ({ produto, quantidade: q * qtd })), hoje);
  if (plano.erro) return plano.erro;
  if (somar(plano.planos, ([, ls]) => ls.length) > MAX_LINHAS)
    return erro(422, "A requisicao passa de 999 linhas (limite da MATA241). Divida em mais de uma.");

  // Tudo conferido: grava (SD3 + ZZ3). Se algo falhar daqui em diante, o roteador desfaz.
  const documento = novoDoc(E), numero = proximo(E, "ZZ3", 6);
  // paciente: a cirurgia sabe de quem é; o consumo entra na conta da internação (alta)
  const cab = { filial, doc: documento, emissao: hoje, tm: TM_REQUISICAO, cc, paciente, origem: `ZZ3 ${numero}` };
  const itens = plano.planos.flatMap(([cod, linhas]) => gravarSaida(E, cab, cod, linhas)).map(l => descricaoItem(E, l));
  E.zz3.push({ filial, numero, documento, data: hoje, kit, quantidade: qtd, centroCusto: cc, cirurgia,
               complementar: !!corpo.complementar, paciente });
  return ok({ numero, documento, mensagem: "Requisicao gravada.", itens }, 201);
}

// ---------- Alertas e indicadores (o painel junta os de todos os domínios) ----------
export function alertasEstoque(E, filial, hoje, dias = DIAS_AVISO) {
  const limite = somaDias(hoje, dias);
  const abaixo = Object.entries(E.produtos)
    .filter(([cod]) => pontoPedido(E, filial, cod) > 0 && saldoArmazem(E, filial, cod) < pontoPedido(E, filial, cod))
    .map(([cod, p]) => ({ produto: cod, descricao: p.desc, unidade: p.um, saldo: saldoArmazem(E, filial, cod), pontoPedido: pontoPedido(E, filial, cod) }));
  const lotesAlerta = [];
  for (const [cod, ls] of Object.entries(E.sb8[filial] || {}))
    for (const [lote, validade, saldo] of ls)
      if (saldo > 0 && validade <= limite)
        lotesAlerta.push({ produto: cod, descricao: E.produtos[cod].desc, local: E.produtos[cod].local, lote, validade, saldo,
                           vencido: validade < hoje, dias: diasEntre(hoje, validade) });
  lotesAlerta.sort((a, b) => a.validade.localeCompare(b.validade) || a.produto.localeCompare(b.produto));
  return { dias, pontoPedido: abaixo, lotes: lotesAlerta };
}

// Busca global: materiais por código ou descrição (sem acento), com o saldo da unidade
export function buscar(E, filial, q) {
  const s = chaveBusca(q), cod = q.toUpperCase();
  return Object.entries(E.produtos).filter(([c, p]) => c === cod || (s.length >= 3 && (chaveBusca(p.desc).includes(s) || c.includes(cod)))).slice(0, 8)
    .map(([c, p]) => ({ tipo: "Material", titulo: p.desc, detalhe: `${c} · saldo ${saldoArmazem(E, filial, c)} ${p.um || ""}`.trim(), link: `#/estoque/saldo/${c}` }));
}

export function alertas(E, filial, hoje) {
  const a = alertasEstoque(E, filial, hoje);
  const r = [];
  const vencidos = a.lotes.filter(l => l.vencido);
  if (vencidos.length) r.push({ tom: "critico", modulo: "Estoque", link: "#/estoque/alertas",
    texto: `${vencidos.length} lote(s) vencido(s) com saldo: retirar da prateleira` });
  if (a.pontoPedido.length) r.push({ tom: "atencao", modulo: "Estoque", link: "#/estoque/alertas",
    texto: `${a.pontoPedido.length} material(is) abaixo do ponto de pedido` });
  const vencendo = a.lotes.length - vencidos.length;
  if (vencendo) r.push({ tom: "info", modulo: "Estoque", link: "#/estoque/alertas",
    texto: `${vencendo} lote(s) vencem em até ${a.dias} dias` });
  return r;
}

export function indicadores(E, filial, hoje) {
  const a = alertasEstoque(E, filial, hoje);
  const mes = hoje.slice(0, 7);
  const consumoMes = arred(somar(E.sd3.filter(l => l.filial === filial && l.emissao.startsWith(mes) && l.tm >= "501" && l.tm <= "998" && !l.estorno), l => l.custo));
  return [
    { rotulo: "Consumo no mês", valor: consumoMes, formato: "moeda", link: "#/custos" },
    { rotulo: "Abaixo do ponto de pedido", valor: a.pontoPedido.length, tom: a.pontoPedido.length ? "atencao" : "", link: "#/estoque/alertas" },
    { rotulo: "Lotes vencidos", valor: a.lotes.filter(l => l.vencido).length, tom: a.lotes.some(l => l.vencido) ? "critico" : "", link: "#/estoque/alertas" }
  ];
}

// ---------- Rotas ----------
const posicao = (E, filial, cod, hoje) => {
  const p = E.produtos[cod];
  const validos = p.rastro === "L" ? lotesFEFO(E, filial, cod, hoje) : [];
  const saldo = saldoArmazem(E, filial, cod);
  return { produto: cod, descricao: p.desc, tipo: p.tipo, local: p.local, unidade: p.um, saldo, pontoPedido: pontoPedido(E, filial, cod),
           disponivel: disponivel(E, filial, cod, hoje), vencido: p.rastro === "L" ? arred(saldo - somar(validos, l => l[2])) : 0,
           proximaValidade: validos.length ? validos[0][1] : "", custoMedio: p.custo, valor: arred(saldo * p.custo) };
};

export const rotas = [
  {
    rota: "GET /api/hm/v1/saldo",
    descricao: "Saldo de um material na unidade, com lotes validos em ordem FEFO (HMESTAPI)",
    fn: ({ E, filial, query, hoje }) => {
      const cod = texto(query.produto);
      if (!cod) return erro(400, "Informe o produto (parametro produto).");
      const p = existe(E.produtos, cod) && E.produtos[cod];
      if (!p) return erro(404, `Produto ${semAcento(cod)} nao encontrado.`);
      const local = texto(query.local) || p.local;
      const mesmoLocal = local === p.local; // a demonstração tem um armazém por produto
      return ok({
        produto: cod, descricao: p.desc, local, unidade: p.um,
        saldo: mesmoLocal ? saldoArmazem(E, filial, cod) : 0, pontoPedido: pontoPedido(E, filial, cod),
        lotes: mesmoLocal && p.rastro === "L"
          ? lotesFEFO(E, filial, cod, hoje).map(l => ({ lote: l[0], validade: l[1], disponivel: l[2] })) : []
      });
    }
  },
  {
    rota: "GET /api/hm/v1/estoque",
    descricao: "Posicao de estoque da unidade: todos os materiais, com saldo, vencido e valor",
    fn: ({ E, filial, query, hoje }) => {
      const tipo = texto(query.tipo); // MC, ME ou vazio
      const itens = Object.keys(E.produtos).filter(c => !tipo || E.produtos[c].tipo === tipo).map(c => posicao(E, filial, c, hoje));
      return ok({ itens, valorTotal: arred(somar(itens, i => i.valor)) });
    }
  },
  {
    rota: "POST /api/hm/v1/requisicoes",
    papeis: ["assistencial", "farmacia"],
    descricao: "Requisita um kit cirurgico para uma cirurgia (U_HMRQKIT)",
    fn: ctx => {
      const r = requisitarKit(ctx.E, ctx.filial, ctx.corpo, ctx.hoje);
      if (r.status === 201) ctx.registro = `Requisicao ${r.corpo.numero} (kit ${ctx.corpo.kit}, cirurgia ${ctx.corpo.cirurgia.trim()})`;
      return r;
    }
  },
  {
    rota: "GET /api/hm/v1/requisicoes",
    descricao: "Requisicoes de kit da unidade, por cirurgia ou dos ultimos dias, com o que saiu de cada lote",
    fn: ({ E, filial, query, hoje }) => {
      const cirurgia = texto(query.cirurgia);
      const dias = diasDaQuery(query, 30);
      if (dias === null) return erro(400, "Parametro dias deve ser inteiro entre 0 e 365.");
      const desde = somaDias(hoje, -dias);
      const lista = E.zz3
        .filter(z => z.filial === filial && (cirurgia ? z.cirurgia === cirurgia : z.data >= desde))
        .sort((a, b) => b.numero.localeCompare(a.numero))
        .map(z => ({ ...z, descricaoKit: E.kits[z.kit] ? E.kits[z.kit].desc : "", descricaoCC: descCC(E, filial, z.centroCusto),
                     itens: E.sd3.filter(l => l.filial === filial && l.doc === z.documento).map(l => descricaoItem(E, l)) }));
      return ok({ requisicoes: lista });
    }
  },
  {
    rota: "POST /api/hm/v1/requisicoes-avulsas",
    papeis: ["assistencial", "farmacia", "academico"],
    descricao: "Requisicao de materiais para um setor (ou projeto de pesquisa), sem kit",
    fn: ctx => {
      const { E, filial, corpo, hoje } = ctx;
      if (!ehObjeto(corpo)) return erro(400, "Corpo da requisicao nao eh um JSON valido.");
      for (const k of ["centroCusto", "projeto", "observacao"])
        if (corpo[k] !== undefined && typeof corpo[k] !== "string") return erro(400, `${k} deve ser texto.`);
      const cc = texto(corpo.centroCusto), projeto = texto(corpo.projeto);
      const erroCC = validaCC(E, filial, cc);
      if (erroCC) return erro(422, erroCC);
      if (texto(corpo.observacao).length > TAM_OBSERVACAO) return erro(422, `A observacao passa de ${TAM_OBSERVACAO} caracteres.`);
      if (projeto) {
        // O projeto é de uma unidade (a faculdade): outra unidade não gasta a verba dele com o estoque dela
        const prj = (E.projetos || []).find(p => p.codigo === projeto && p.filial === filial);
        if (!prj) return erro(422, `Projeto ${semAcento(projeto)} nao encontrado nesta unidade.`);
        if (prj.status !== "ativo") return erro(422, `Projeto ${projeto} nao esta ativo.`);
      }
      const plano = planejarItens(E, filial, corpo.itens, hoje);
      if (plano.erro) return plano.erro;
      const documento = novoDoc(E);
      const cab = { filial, doc: documento, emissao: hoje, tm: TM_REQUISICAO, cc, projeto, origem: texto(corpo.observacao) || "Requisicao avulsa" };
      const itens = plano.planos.flatMap(([cod, linhas]) => gravarSaida(E, cab, cod, linhas)).map(l => descricaoItem(E, l));
      ctx.registro = `Requisicao avulsa ${documento} para o centro de custo ${cc}${projeto ? " (projeto " + projeto + ")" : ""}`;
      return ok({ documento, mensagem: "Requisicao gravada.", itens }, 201);
    }
  },
  {
    rota: "POST /api/hm/v1/transferencias",
    papeis: ["farmacia"],
    descricao: "Transfere materiais desta unidade para outra (sai por FEFO e entra com o mesmo lote)",
    fn: ctx => {
      const { E, filial, corpo, hoje } = ctx;
      if (!ehObjeto(corpo)) return erro(400, "Corpo da requisicao nao eh um JSON valido.");
      const destino = texto(corpo.destino);
      if (!existe(E.filiais, destino)) return erro(422, `Unidade de destino ${destino} nao existe.`);
      if (destino === filial) return erro(422, "A unidade de destino deve ser diferente da de origem.");
      const plano = planejarItens(E, filial, corpo.itens, hoje);
      if (plano.erro) return plano.erro;
      const documento = novoDoc(E);
      const sai = { filial, doc: documento, emissao: hoje, tm: TM_TRANSF_SAI, origem: `Transferencia para ${destino}` };
      const ent = { filial: destino, doc: documento, emissao: hoje, tm: TM_TRANSF_ENT, origem: `Transferencia de ${filial}` };
      const itens = [];
      for (const [cod, linhas] of plano.planos) {
        for (const l of gravarSaida(E, sai, cod, linhas)) {
          gravarEntrada(E, destino, cod, l.lote, l.validade, l.quantidade);
          E.sd3.push({ ...l, ...ent, custo: l.custo });
          itens.push(descricaoItem(E, l));
        }
      }
      ctx.registro = `Transferencia ${documento} de ${filial} para ${destino}`;
      return ok({ documento, destino, mensagem: "Transferencia gravada.", itens }, 201);
    }
  },
  {
    rota: "GET /api/hm/v1/movimentos",
    descricao: "Movimentos internos (SD3) da unidade: requisicoes, dispensacoes e transferencias",
    fn: ({ E, filial, query, hoje }) => {
      const dias = diasDaQuery(query, 7);
      if (dias === null) return erro(400, "Parametro dias deve ser inteiro entre 0 e 365.");
      const desde = somaDias(hoje, -dias), cod = texto(query.produto);
      const lista = E.sd3.filter(l => l.filial === filial && l.emissao >= desde && (!cod || l.produto === cod))
        .slice(-500).reverse()
        .map(l => ({ ...descricaoItem(E, l), doc: l.doc, emissao: l.emissao, tm: l.tm, centroCusto: l.cc,
                     projeto: l.projeto, paciente: l.paciente, origem: l.origem }));
      return ok({ movimentos: lista });
    }
  },
  {
    rota: "GET /api/hm/v1/alertas",
    descricao: "Materiais abaixo do ponto de pedido e lotes vencidos ou vencendo (job HMEST004)",
    fn: ({ E, filial, query, hoje }) => {
      const dias = diasDaQuery(query, DIAS_AVISO);
      if (dias === null) return erro(400, "Parametro dias deve ser inteiro entre 0 e 365.");
      return ok(alertasEstoque(E, filial, hoje, dias));
    }
  }
];

// Para testes e para quem precisa validar datas vindas do corpo
export { isoValido };
