// Patrimônio: depreciação linear, cadastro de bens, ordens de manutenção (externa gera SE2), baixa, alertas.
import { test } from "node:test";
import assert from "node:assert/strict";
import { sistema, HOJE } from "./ajuda.js";
import { somaDias, somaMeses } from "../js/nucleo/datas.js";
import { arred } from "../js/nucleo/util.js";
import { depreciacao, mesesCompletos, depreciacaoPorCC } from "../js/dominios/patrimonio.js";

const BENS = "/api/hm/v1/bens", MANUT = "/api/hm/v1/manutencoes";
const ativo = (E, filial = "01") => E.sn1.find(b => b.filial === filial && b.situacao === "ativo");
// Sempre buscar de novo: uma gravação recusada restaura o estado a partir de uma cópia (transação)
const bem = (E, codigo) => E.sn1.find(b => b.codigo === codigo);
const novoBem = { descricao: "Eletrocardiógrafo de 12 canais", grupo: "Equipamento médico", centroCusto: "140101",
                  aquisicao: somaMeses(HOJE, -30), valor: 12000, fornecedor: "000004" };

test("depreciacao linear: mensal = valor / vida; acumulada limitada ao valor; contabil = valor - acumulada", () => {
  const b = { valor: 12000, vidaUtilMeses: 120, aquisicao: somaMeses(HOJE, -30), situacao: "ativo" };
  assert.deepEqual(depreciacao(b, HOJE), { taxaAnual: 10, mensal: 100, meses: 30, acumulada: 3000, contabil: 9000,
                                            totalmenteDepreciado: false, mensalEmCurso: 100 });
  // um dia antes de completar o mês: ainda 29 meses
  assert.equal(mesesCompletos(somaDias(somaMeses(HOJE, -30), 1), HOJE), 29);
  assert.equal(mesesCompletos(somaDias(HOJE, 5), HOJE), 0); // aquisição futura não deprecia
  // vida útil vencida: acumulada = valor (nunca passa), contábil zero, não pesa mais no custo do mês
  const velho = depreciacao({ valor: 4200, vidaUtilMeses: 60, aquisicao: somaMeses(HOJE, -70), situacao: "ativo" }, HOJE);
  assert.equal(velho.acumulada, 4200);
  assert.equal(velho.contabil, 0);
  assert.equal(velho.mensalEmCurso, 0);
  // valor que não divide exato: no último mês a acumulada fecha no valor
  const quebrado = { valor: 1000, vidaUtilMeses: 3, aquisicao: somaMeses(HOJE, -3), situacao: "ativo" };
  assert.equal(depreciacao(quebrado, HOJE).mensal, 333.33);
  assert.equal(depreciacao(quebrado, HOJE).acumulada, 1000);
  // bem baixado: a depreciação para na data da baixa
  const baixado = { ...b, situacao: "baixado", baixa: { data: somaMeses(HOJE, -10) } };
  assert.equal(depreciacao(baixado, HOJE).meses, 20);
  assert.equal(depreciacao(baixado, HOJE).mensalEmCurso, 0);
});

test("GET /bens: depreciacao em cada bem, totais, filtros (grupo com ou sem acento) e 400", () => {
  const { E, chamar } = sistema();
  const r = chamar("GET", BENS, undefined, { papel: "assistencial" });
  assert.equal(r.status, 200);
  const { bens, totais } = r.corpo;
  assert.ok(bens.length >= 8 && bens.length <= 12);
  assert.ok(bens.every(b => b.filial === "01" && /^\d{6}$/.test(b.codigo) && b.descricaoCC));
  for (const b of bens) assert.deepEqual(b.depreciacao, depreciacao(E.sn1.find(x => x.codigo === b.codigo), HOJE));
  const emUso = bens.filter(b => b.situacao !== "baixado");
  assert.equal(totais.contabil, arred(emUso.reduce((s, b) => s + b.depreciacao.contabil, 0)));
  assert.equal(totais.valor, arred(totais.acumulada + totais.contabil));
  assert.equal(totais.depreciacaoMensal, arred(Object.values(depreciacaoPorCC(E, "01", HOJE)).reduce((s, v) => s + v, 0)));

  const info = chamar("GET", `${BENS}?grupo=Informatica`).corpo.bens;
  assert.ok(info.length > 0 && info.every(b => b.grupo === "Informática"));
  assert.ok(chamar("GET", `${BENS}?grupo=${encodeURIComponent("Equipamento médico")}`).corpo.bens.every(b => b.grupo === "Equipamento médico"));
  const man = chamar("GET", `${BENS}?situacao=manutencao`).corpo.bens;
  assert.ok(man.length > 0 && man.every(b => b.situacao === "manutencao" && b.ordemAberta));
  assert.equal(chamar("GET", `${BENS}?grupo=Imovel`).status, 400);
  assert.equal(chamar("GET", `${BENS}?situacao=quebrado`).status, 400);
  assert.equal(chamar("GET", BENS, undefined, { papel: "farmacia" }).status, 403);
});

test("semente: bens de cada unidade, CC valido, ordens abertas e preventivas vencidas", () => {
  const { E } = sistema();
  for (const filial of ["01", "02", "03", "04"]) {
    const bens = E.sn1.filter(b => b.filial === filial);
    assert.ok(bens.length >= 8 && bens.length <= 12, filial);
    assert.ok(bens.every(b => E.ccs[filial][b.centroCusto] && E.ccs[filial][b.centroCusto].classe === "2" && !E.ccs[filial][b.centroCusto].bloq), filial);
    const abertas = E.manutencoes.filter(m => m.filial === filial && m.status === "aberta");
    assert.ok(abertas.length >= 2 && abertas.length <= 3, filial);
    assert.ok(abertas.every(m => bens.find(b => b.codigo === m.bem).situacao === "manutencao"), filial);
  }
  assert.ok(E.sn1.some(b => b.filial === "02" && /Incubadora/.test(b.descricao)));
  assert.ok(E.sn1.some(b => b.filial === "03" && /arco em C/.test(b.descricao)));
  assert.ok(E.sn1.some(b => b.filial === "03" && /hemodiálise/.test(b.descricao)));
  assert.ok(E.sn1.some(b => b.filial === "04" && /Manequim/.test(b.descricao)));
  assert.ok(E.sn1.some(b => b.proximaPreventiva && b.proximaPreventiva < HOJE));
  // a manutenção externa já concluída da semente gerou o título a pagar
  const externa = E.manutencoes.find(m => m.status === "concluida" && m.externa && m.custo > 0);
  const t = E.se2.find(x => x.numero === externa.titulo);
  assert.equal(t.valor, externa.custo);
  assert.equal(t.filial, externa.filial);
});

test("POST /bens: cadastra com plaqueta e vida util do grupo; valida CC; so financeiro", () => {
  const { E, chamar } = sistema();
  const r = chamar("POST", BENS, novoBem, { papel: "financeiro" });
  assert.equal(r.status, 201, JSON.stringify(r.corpo));
  assert.match(r.corpo.codigo, /^\d{6}$/);
  assert.equal(r.corpo.bem.vidaUtilMeses, 120);
  assert.equal(r.corpo.bem.depreciacao.acumulada, 3000);
  assert.equal(r.corpo.bem.depreciacao.contabil, 9000);
  assert.ok(E.sn1.some(b => b.codigo === r.corpo.codigo && b.filial === "01"));
  const outro = chamar("POST", BENS, { ...novoBem, grupo: "Informatica", vidaUtilMeses: 48 });
  assert.equal(outro.corpo.bem.grupo, "Informática");
  assert.equal(outro.corpo.bem.vidaUtilMeses, 48);
  assert.equal(Number(outro.corpo.codigo), Number(r.corpo.codigo) + 1);

  assert.equal(chamar("POST", BENS, novoBem, { papel: "suprimentos" }).status, 403);
  assert.equal(chamar("POST", BENS, { ...novoBem, valor: "12000" }).status, 400);
  assert.equal(chamar("POST", BENS, { ...novoBem, descricao: "" }).status, 400);
  assert.equal(chamar("POST", BENS, { ...novoBem, centroCusto: "110000" }).status, 422); // sintético
  assert.equal(chamar("POST", BENS, { ...novoBem, centroCusto: "110401" }).status, 422); // bloqueado
  assert.equal(chamar("POST", BENS, { ...novoBem, centroCusto: "210101" }).status, 422); // de outra unidade
  assert.equal(chamar("POST", BENS, { ...novoBem, grupo: "Imovel" }).status, 422);
  assert.equal(chamar("POST", BENS, { ...novoBem, aquisicao: somaDias(HOJE, 1) }).status, 422);
  assert.equal(chamar("POST", BENS, { ...novoBem, aquisicao: "2026-02-30" }).status, 422);
  assert.equal(chamar("POST", BENS, { ...novoBem, valor: 0 }).status, 422);
  assert.equal(chamar("POST", BENS, { ...novoBem, vidaUtilMeses: 12.5 }).status, 422);
  assert.equal(chamar("POST", BENS, { ...novoBem, fornecedor: "999999" }).status, 422);
  assert.equal(chamar("POST", BENS, { ...novoBem, descricao: "x".repeat(61) }).status, 422);
});

test("manutencao: abre (bem fica em manutencao), 409 com ordem aberta, externa concluida gera titulo a pagar", () => {
  const { E, chamar } = sistema();
  const { codigo } = ativo(E);
  const url = `${BENS}/${codigo}/manutencoes`;
  const r = chamar("POST", url, { tipo: "corretiva", descricao: "Tela sem imagem" }, { papel: "assistencial" });
  assert.equal(r.status, 201, JSON.stringify(r.corpo));
  assert.equal(bem(E, codigo).situacao, "manutencao");
  assert.equal(r.corpo.manutencao.status, "aberta");
  assert.equal(r.corpo.manutencao.abertura, HOJE);
  const dup = chamar("POST", url, { tipo: "preventiva", descricao: "Outra" });
  assert.equal(dup.status, 409);
  assert.equal(dup.corpo.numero, r.corpo.numero);
  assert.ok(chamar("GET", `${MANUT}?status=aberta`).corpo.manutencoes.some(m => m.numero === r.corpo.numero && m.diasParado === 0));

  const concluir = `${MANUT}/${r.corpo.numero}/concluir`;
  const corpo = { custo: 2350.5, externa: true, fornecedor: "000004" };
  assert.equal(chamar("POST", concluir, corpo, { papel: "assistencial" }).status, 403);
  const qtdSE2 = E.se2.length;
  const c = chamar("POST", concluir, corpo, { papel: "suprimentos" });
  assert.equal(c.status, 201, JSON.stringify(c.corpo));
  assert.equal(c.corpo.situacaoBem, "ativo");
  assert.equal(bem(E, codigo).situacao, "ativo");
  assert.equal(E.se2.length, qtdSE2 + 1);
  const t = E.se2.find(x => x.numero === c.corpo.titulo.numero);
  assert.equal(t.filial, "01");
  assert.equal(t.fornecedor, "000004");
  assert.equal(t.valor, 2350.5);
  assert.equal(t.saldo, 2350.5);
  assert.equal(t.emissao, HOJE);
  assert.equal(t.vencimento, somaDias(HOJE, E.fornecedores["000004"].prazo));
  assert.equal(E.manutencoes.find(m => m.numero === r.corpo.numero).titulo, t.numero);
  // o título aparece no financeiro e pode ser pago
  assert.ok(chamar("GET", "/api/hm/v1/titulos-pagar").corpo.titulos.some(x => x.numero === t.numero));
  assert.equal(chamar("POST", `/api/hm/v1/titulos-pagar/${t.numero}/baixa`, { valor: 2350.5 }, { papel: "financeiro" }).status, 201);
  assert.equal(chamar("POST", concluir, corpo).status, 409);
});

test("manutencao: interna ou sem custo nao gera titulo; preventiva reagenda; validacoes", () => {
  const { E, chamar } = sistema();
  const [b1, b2] = E.sn1.filter(b => b.filial === "01" && b.situacao === "ativo");
  const qtdSE2 = E.se2.length;
  const m1 = chamar("POST", `${BENS}/${b1.codigo}/manutencoes`, { tipo: "preventiva", descricao: "Preventiva anual" }).corpo.numero;
  assert.equal(chamar("POST", `${MANUT}/${m1}/concluir`, { custo: 300, externa: false }).status, 200); // sem titulo: 200
  assert.equal(b1.proximaPreventiva, somaMeses(HOJE, 6));
  const m2 = chamar("POST", `${BENS}/${b2.codigo}/manutencoes`, { tipo: "corretiva", descricao: "Garantia" }).corpo.numero;
  assert.equal(chamar("POST", `${MANUT}/${m2}/concluir`, { custo: 0, externa: true, fornecedor: "000004" }).status, 200);
  assert.equal(E.se2.length, qtdSE2, "sem título");

  const b3 = ativo(E);
  const url = `${BENS}/${b3.codigo}/manutencoes`;
  assert.equal(chamar("POST", url, { tipo: "corretiva" }).status, 400);
  assert.equal(chamar("POST", url, { tipo: 1, descricao: "x" }).status, 400);
  assert.equal(chamar("POST", url, { tipo: "calibracao", descricao: "x" }).status, 422);
  assert.equal(chamar("POST", url, { tipo: "corretiva", descricao: "x" }, { papel: "farmacia" }).status, 403);
  assert.equal(chamar("POST", `${BENS}/999999/manutencoes`, { tipo: "corretiva", descricao: "x" }).status, 404);
  const de02 = ativo(E, "02");
  assert.equal(chamar("POST", `${BENS}/${de02.codigo}/manutencoes`, { tipo: "corretiva", descricao: "x" }).status, 404); // outra unidade
  const m3 = chamar("POST", url, { tipo: "corretiva", descricao: "x" }).corpo.numero;
  const conc = `${MANUT}/${m3}/concluir`;
  assert.equal(chamar("POST", conc, {}).status, 400);
  assert.equal(chamar("POST", conc, { custo: 10, externa: "sim" }).status, 400);
  assert.equal(chamar("POST", conc, { custo: -1 }).status, 422);
  assert.equal(chamar("POST", conc, { custo: 10.555 }).status, 422);
  assert.equal(chamar("POST", conc, { custo: 10, externa: true, fornecedor: "999999" }).status, 422);
  assert.equal(chamar("POST", conc, { custo: 10 }, { filial: "02" }).status, 404); // ordem de outra unidade
  assert.equal(chamar("GET", `${MANUT}?status=x`).status, 400);
});

test("transacao: conclusao recusada nao deixa rastro (ordem, bem, titulo e numeracao)", () => {
  const { E, chamar } = sistema();
  const m = E.manutencoes.find(x => x.filial === "01" && x.status === "aberta");
  const antes = JSON.stringify({ manutencoes: E.manutencoes, sn1: E.sn1, se2: E.se2, seq: E.seq });
  const r = chamar("POST", `${MANUT}/${m.numero}/concluir`, { custo: 900, externa: true }, { papel: "financeiro" }); // sem fornecedor
  assert.equal(r.status, 422);
  assert.match(r.corpo.erro, /fornecedor/);
  assert.equal(JSON.stringify({ manutencoes: E.manutencoes, sn1: E.sn1, se2: E.se2, seq: E.seq }), antes);
});

test("baixa do bem: 409 em manutencao, 200 congela a depreciacao, 409 se ja baixado; valor contabil cai", () => {
  const { E, chamar } = sistema();
  const emManut = E.sn1.find(b => b.filial === "01" && b.situacao === "manutencao");
  const r409 = chamar("POST", `${BENS}/${emManut.codigo}/baixa`, { motivo: "Sucata" }, { papel: "financeiro" });
  assert.equal(r409.status, 409);
  assert.match(r409.corpo.erro, /manutencao/);

  const valorContabil = () => chamar("GET", "/api/hm/v1/painel").corpo.indicadores.find(i => i.rotulo === "Valor contábil do patrimônio").valor;
  const antes = valorContabil();
  const { codigo } = ativo(E);
  const contabil = depreciacao(bem(E, codigo), HOJE).contabil;
  assert.equal(chamar("POST", `${BENS}/${codigo}/baixa`, { motivo: "Venda" }, { papel: "suprimentos" }).status, 403);
  assert.equal(chamar("POST", `${BENS}/${codigo}/baixa`, {}).status, 400);
  const r = chamar("POST", `${BENS}/${codigo}/baixa`, { motivo: "Doação para instituição parceira (fictícia)" });
  const b = bem(E, codigo);
  assert.equal(r.status, 200, JSON.stringify(r.corpo)); // baixa do bem so muda a situacao
  assert.equal(r.corpo.valorContabil, contabil);
  assert.equal(b.situacao, "baixado");
  assert.equal(b.baixa.data, HOJE);
  assert.equal(valorContabil(), arred(antes - contabil));
  // depois da baixa a depreciação não anda mais
  assert.equal(depreciacao(b, somaMeses(HOJE, 12)).acumulada, depreciacao(b, HOJE).acumulada);
  assert.equal(chamar("POST", `${BENS}/${b.codigo}/baixa`, { motivo: "De novo" }).status, 409);
  assert.equal(chamar("POST", `${BENS}/${b.codigo}/manutencoes`, { tipo: "corretiva", descricao: "x" }).status, 409);
  assert.equal(chamar("POST", `${BENS}/${b.codigo}/baixa`, { motivo: "x" }, { filial: "02" }).status, 404);
});

test("alertas e indicadores do patrimonio; depreciacao entra no custo do setor", () => {
  const { E, chamar } = sistema();
  for (const filial of ["01", "02", "03", "04"]) {
    const p = chamar("GET", "/api/hm/v1/painel", undefined, { filial }).corpo;
    const al = p.alertas.filter(a => a.dominio === "patrimonio");
    assert.ok(al.length > 0 && al.every(a => a.tom === "atencao" && a.link.startsWith("#/patrimonio")), filial);
    const ind = p.indicadores.filter(i => i.dominio === "patrimonio");
    assert.deepEqual(ind.map(i => i.rotulo), ["Valor contábil do patrimônio", "Equipamentos em manutenção"]);
    for (const i of ind) assert.equal(i.valor, Math.round(i.valor * 100) / 100);
    assert.equal(ind[1].valor, E.sn1.filter(b => b.filial === filial && b.situacao === "manutencao").length);
  }
  const p01 = chamar("GET", "/api/hm/v1/painel").corpo.alertas.filter(a => a.dominio === "patrimonio");
  assert.ok(p01.some(a => /mais de 7 dias/.test(a.texto)));
  assert.ok(p01.some(a => /preventiva vencida/.test(a.texto)));
  const custos = chamar("GET", "/api/hm/v1/custos?agrupar=cc", undefined, { papel: "financeiro" }).corpo;
  assert.deepEqual(Object.fromEntries(custos.depreciacaoMensal.porCC.map(d => [d.chave, d.valor])), depreciacaoPorCC(E, "01", HOJE));
});

test("mesesCompletos: fim de mes fecha o mes, como o somaMeses (31/01 -> 28/02 = 1 mes)", () => {
  assert.equal(somaMeses("2026-01-31", 1), "2026-02-28");
  assert.equal(mesesCompletos("2026-01-31", "2026-02-28"), 1); // antes: 0
  assert.equal(mesesCompletos("2026-01-31", "2026-02-27"), 0);
  assert.equal(mesesCompletos("2024-01-31", "2024-02-29"), 1); // bissexto
  assert.equal(mesesCompletos("2024-01-31", "2024-02-28"), 0);
  assert.equal(mesesCompletos("2026-03-31", "2026-04-30"), 1);
  assert.equal(mesesCompletos("2026-01-30", "2026-02-28"), 1);
  assert.equal(mesesCompletos("2026-01-15", "2026-02-14"), 0); // meio do mes continua igual
  const b = { valor: 1200, vidaUtilMeses: 12, aquisicao: "2026-01-31", situacao: "ativo" };
  assert.equal(depreciacao(b, "2026-02-28").acumulada, 100);
});

test("fornecedor so vale se for do cadastro: constructor = 422 no bem e na conclusao da manutencao", () => {
  const { E, chamar } = sistema();
  assert.equal(chamar("POST", BENS, { ...novoBem, fornecedor: "constructor" }).status, 422);
  const m = E.manutencoes.find(x => x.filial === "01" && x.status === "aberta");
  const qtdSE2 = E.se2.length;
  const r = chamar("POST", `${MANUT}/${m.numero}/concluir`, { custo: 100, externa: true, fornecedor: "__proto__" });
  assert.equal(r.status, 422);
  assert.equal(E.se2.length, qtdSE2);
});
