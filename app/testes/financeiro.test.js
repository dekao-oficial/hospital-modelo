// Financeiro e custos: títulos (SE1/SE2), baixa total e parcial, fluxo de caixa, custos da SD3, projetos, alertas.
import { test } from "node:test";
import assert from "node:assert/strict";
import { sistema, HOJE } from "./ajuda.js";
import { somaDias } from "../js/nucleo/datas.js";
import { arred } from "../js/nucleo/util.js";
import { consumoProjeto } from "../js/dominios/academico.js";

const RECEBER = "/api/hm/v1/titulos-receber", PAGAR = "/api/hm/v1/titulos-pagar";
// Um título em aberto, sem baixa, da unidade (o primeiro por número)
const aberto = (E, colecao, filial = "01") =>
  E[colecao].filter(t => t.filial === filial && t.saldo > 0 && !t.baixas.length && t.vencimento >= HOJE).sort((a, b) => a.numero.localeCompare(b.numero))[0];
const consumo30 = (E, filial) => arred(E.sd3.filter(l => l.filial === filial && l.emissao >= somaDias(HOJE, -30) &&
  l.tm >= "501" && l.tm <= "998" && !l.estorno).reduce((s, l) => s + l.custo, 0));

test("titulos a receber e a pagar: so da unidade, com status e dias de atraso; aberto inclui vencidos", () => {
  const { E, chamar } = sistema();
  for (const rota of [RECEBER, PAGAR]) {
    const todos = chamar("GET", `${rota}?status=todos`).corpo.titulos;
    assert.ok(todos.length > 0);
    assert.ok(todos.every(t => t.filial === "01"));
    assert.ok(todos.every((t, i) => i === 0 || todos[i - 1].vencimento <= t.vencimento), "ordem de vencimento");
    for (const t of todos) {
      if (t.status === "vencido") assert.ok(t.saldo > 0 && t.vencimento < HOJE && t.diasAtraso > 0);
      if (t.status === "baixado") assert.equal(t.saldo, 0);
      if (t.status === "aberto") assert.ok(t.saldo > 0 && t.vencimento >= HOJE && t.diasAtraso === 0);
    }
    const emAberto = chamar("GET", rota).corpo; // padrão: aberto
    assert.equal(emAberto.status, "aberto");
    assert.ok(emAberto.titulos.some(t => t.status === "vencido"), "aberto inclui os vencidos");
    assert.ok(emAberto.titulos.every(t => t.saldo > 0));
    assert.equal(emAberto.totais.saldo, arred(emAberto.titulos.reduce((s, t) => s + t.saldo, 0)));
    assert.ok(chamar("GET", `${rota}?status=vencido`).corpo.titulos.every(t => t.status === "vencido"));
    assert.equal(chamar("GET", `${rota}?status=pago`).status, 400);
  }
  const pagar = chamar("GET", `${PAGAR}?status=todos`).corpo.titulos;
  assert.ok(pagar.every(t => E.fornecedores[t.fornecedor] && t.nomeFornecedor));
});

test("baixa parcial mantem o saldo; baixa do restante com juros quita; nova baixa = 409", () => {
  const { E, chamar } = sistema();
  const t = aberto(E, "se1");
  const saldo = t.saldo, metade = arred(saldo / 2);
  const url = `${RECEBER}/${t.numero}/baixa`;
  const p = chamar("POST", url, { valor: metade }, { papel: "financeiro" });
  assert.equal(p.status, 201, JSON.stringify(p.corpo));
  assert.equal(p.corpo.saldo, arred(saldo - metade));
  assert.equal(p.corpo.status, "aberto");
  assert.equal(p.corpo.baixa.sequencia, "01");
  assert.equal(p.corpo.baixa.data, HOJE);
  assert.equal(t.baixas.length, 1);
  assert.equal(chamar("GET", RECEBER).corpo.titulos.find(x => x.numero === t.numero).parcial, true);

  const resto = t.saldo;
  const total = chamar("POST", url, { valor: arred(resto + 12.5), juros: 12.5, data: somaDias(HOJE, -1) });
  assert.equal(total.status, 201, JSON.stringify(total.corpo));
  assert.equal(total.corpo.saldo, 0);
  assert.equal(total.corpo.status, "baixado");
  assert.equal(total.corpo.baixa.abatimento, resto);
  assert.deepEqual(t.baixas.map(b => b.sequencia), ["01", "02"]);
  assert.equal(arred(t.baixas.reduce((s, b) => s + b.abatimento, 0)), t.valor);

  const deNovo = chamar("POST", url, { valor: 1 });
  assert.equal(deNovo.status, 409);
  assert.match(deNovo.corpo.erro, /baixado/);
});

test("baixa de titulo a pagar com desconto quita o titulo e vai para a auditoria", () => {
  const { E, chamar } = sistema();
  const t = aberto(E, "se2");
  const r = chamar("POST", `${PAGAR}/${t.numero}/baixa`, { valor: arred(t.saldo - 50), desconto: 50 }, { papel: "financeiro" });
  assert.equal(r.status, 201, JSON.stringify(r.corpo));
  assert.equal(r.corpo.saldo, 0);
  assert.equal(t.saldo, 0);
  assert.equal(E.auditoria[0].rota, `POST ${PAGAR}/${t.numero}/baixa`);
  assert.match(E.auditoria[0].resumo, new RegExp(`titulo a pagar ${t.numero}`));
});

test("baixa: 404 de outra unidade, 400 formato, 422 regra (valor, juros, desconto, data)", () => {
  const { E, chamar } = sistema();
  const t = aberto(E, "se1"), outro = aberto(E, "se1", "02");
  const url = `${RECEBER}/${t.numero}/baixa`;
  assert.equal(chamar("POST", `${RECEBER}/${outro.numero}/baixa`, { valor: 1 }).status, 404);
  assert.equal(chamar("POST", `${RECEBER}/${outro.numero}/baixa`, { valor: 1 }, { filial: "02" }).status, 201);
  assert.equal(chamar("POST", `${RECEBER}/999999999/baixa`, { valor: 1 }).status, 404);

  assert.equal(chamar("POST", url, { valor: "10" }).status, 400);
  assert.equal(chamar("POST", url, {}).status, 400);
  assert.equal(chamar("POST", url, { valor: 10, juros: "1" }).status, 400);
  assert.equal(chamar("POST", url, { valor: 10, data: 20261201 }).status, 400);
  assert.equal(chamar("POST", url, [1]).status, 400);

  const maior = chamar("POST", url, { valor: arred(t.saldo + 0.01) });
  assert.equal(maior.status, 422);
  assert.equal(maior.corpo.maximo, t.saldo);
  assert.equal(chamar("POST", url, { valor: arred(t.saldo + 5), juros: 5, desconto: 0.01 }).status, 422); // passa de saldo + juros - desconto
  assert.equal(chamar("POST", url, { valor: 0 }).status, 422);
  assert.equal(chamar("POST", url, { valor: -5 }).status, 422);
  assert.equal(chamar("POST", url, { valor: 1.234 }).status, 422);
  assert.equal(chamar("POST", url, { valor: 10, juros: -1 }).status, 422);
  assert.equal(chamar("POST", url, { valor: 10, juros: 10 }).status, 422); // nada abateria do saldo
  assert.equal(chamar("POST", url, { valor: 10, data: somaDias(HOJE, 1) }).status, 422); // futura
  assert.equal(chamar("POST", url, { valor: 10, data: "2026-02-30" }).status, 422);
  assert.equal(chamar("POST", url, { valor: 10, data: "03/12/2026" }).status, 422);
  assert.equal(chamar("POST", url, { valor: 10, data: somaDias(t.emissao, -1) }).status, 422); // antes da emissão
  // (busca de novo: cada recusa restaurou o estado a partir de uma cópia)
  assert.equal(E.se1.find(x => x.numero === t.numero).baixas.length, 0, "nenhuma recusa gravou baixa");
});

test("baixa: 403 para quem nao e do financeiro; recusa nao deixa rastro (transacao)", () => {
  const { E, chamar } = sistema();
  const t = aberto(E, "se1");
  for (const papel of ["assistencial", "farmacia", "suprimentos", "academico"]) {
    assert.equal(chamar("POST", `${RECEBER}/${t.numero}/baixa`, { valor: 1 }, { papel }).status, 403, papel);
    assert.equal(chamar("GET", RECEBER, undefined, { papel }).status, 403, papel);
  }
  const antes = JSON.stringify({ se1: E.se1, se2: E.se2, seq: E.seq, auditoria: E.auditoria });
  assert.equal(chamar("POST", `${RECEBER}/${t.numero}/baixa`, { valor: arred(t.saldo * 2) }, { papel: "financeiro" }).status, 422);
  assert.equal(JSON.stringify({ se1: E.se1, se2: E.se2, seq: E.seq, auditoria: E.auditoria }), antes);
});

test("fluxo de caixa: semanas somam os titulos em aberto do periodo; saldo projetado acumula", () => {
  const { E, chamar } = sistema();
  const f = chamar("GET", "/api/hm/v1/fluxo-caixa?dias=30", undefined, { papel: "financeiro" }).corpo;
  assert.equal(f.ate, somaDias(HOJE, 30));
  assert.equal(f.semanas[0].rotulo, "Em atraso");
  assert.equal(f.semanas.length, 1 + 5); // atraso + 5 semanas (0-6, 7-13, 14-20, 21-27, 28-30)
  const ate = f.ate;
  const esperado = col => arred(E[col].filter(t => t.filial === "01" && t.saldo > 0 && t.vencimento <= ate).reduce((s, t) => s + t.saldo, 0));
  assert.equal(f.totais.receber, esperado("se1"));
  assert.equal(f.totais.pagar, esperado("se2"));
  let acumulado = 0;
  for (const s of f.semanas) {
    assert.equal(s.liquido, arred(s.receber - s.pagar));
    acumulado = arred(acumulado + s.liquido);
    assert.equal(s.acumulado, acumulado);
  }
  assert.equal(f.totais.saldoProjetado, acumulado);
  assert.equal(chamar("GET", "/api/hm/v1/fluxo-caixa?dias=-1").status, 400);
  assert.equal(chamar("GET", "/api/hm/v1/fluxo-caixa", undefined, { papel: "suprimentos" }).status, 403);
});

test("custos: agrupado por cc, produto ou tipo soma o mesmo que a SD3 de consumo (sem transferencia)", () => {
  const { E, chamar } = sistema();
  for (const agrupar of ["cc", "produto", "tipo"]) {
    const c = chamar("GET", `/api/hm/v1/custos?dias=30&agrupar=${agrupar}`, undefined, { papel: "suprimentos" }).corpo;
    assert.equal(c.total, consumo30(E, "01"), agrupar);
    assert.equal(arred(c.grupos.reduce((s, g) => s + g.valor, 0)), c.total, agrupar);
    assert.ok(c.grupos.every((g, i, gs) => i === 0 || gs[i - 1].valor >= g.valor), "maior primeiro");
  }
  const porCC = chamar("GET", "/api/hm/v1/custos?agrupar=cc").corpo;
  assert.ok(porCC.grupos.some(g => g.chave === "120101" && g.descricao === "UTI Adulto"));
  assert.ok(porCC.depreciacaoMensal.total > 0);
  assert.deepEqual(chamar("GET", "/api/hm/v1/custos?agrupar=tipo").corpo.grupos.map(g => g.chave).sort(), ["MC", "ME"]);

  // Transferência (TM 999) não é consumo; requisição (TM 501) é
  const antes = consumo30(E, "01");
  assert.equal(chamar("POST", "/api/hm/v1/transferencias", { destino: "02", itens: [{ produto: "MAT000107", quantidade: 10 }] }, { papel: "farmacia" }).status, 201);
  assert.equal(chamar("GET", "/api/hm/v1/custos").corpo.total, antes);
  const req = chamar("POST", "/api/hm/v1/requisicoes-avulsas", { centroCusto: "140101", itens: [{ produto: "MAT000104", quantidade: 2 }] }, { papel: "assistencial" });
  assert.equal(req.status, 201, JSON.stringify(req.corpo));
  assert.equal(chamar("GET", "/api/hm/v1/custos").corpo.total, arred(antes + 2 * E.produtos.MAT000104.custo));

  assert.equal(chamar("GET", "/api/hm/v1/custos?agrupar=paciente").status, 400);
  assert.equal(chamar("GET", "/api/hm/v1/custos?dias=abc").status, 400);
  assert.equal(chamar("GET", "/api/hm/v1/custos", undefined, { papel: "assistencial" }).status, 403);
});

test("custos do complexo: cada unidade separada em MC e ME; so financeiro", () => {
  const { E, chamar } = sistema();
  const c = chamar("GET", "/api/hm/v1/custos/complexo?dias=30", undefined, { papel: "financeiro" }).corpo;
  assert.deepEqual(c.unidades.map(u => u.filial), ["01", "02", "03", "04"]);
  for (const u of c.unidades) {
    assert.equal(arred(u.MC + u.ME), u.total, u.filial);
    assert.equal(u.total, consumo30(E, u.filial), u.filial);
  }
  assert.equal(c.total, arred(c.unidades.reduce((s, u) => s + u.total, 0)));
  assert.equal(chamar("GET", "/api/hm/v1/custos/complexo", undefined, { papel: "suprimentos" }).status, 403);
});

test("custos dos projetos de pesquisa: verba x consumo e percentual usado", () => {
  const { E, chamar } = sistema();
  const p = chamar("GET", "/api/hm/v1/custos/projetos", undefined, { filial: "04", papel: "academico" }).corpo.projetos;
  assert.ok(p.length > 0);
  for (const x of p) {
    assert.equal(x.consumo, consumoProjeto(E, x.codigo));
    assert.equal(x.saldo, arred(x.orcamento - x.consumo));
    assert.equal(x.pctUsado, arred((x.consumo / x.orcamento) * 100));
  }
  const antes = p.find(x => x.codigo === "PRJ001").consumo;
  const r = chamar("POST", "/api/hm/v1/requisicoes-avulsas", { centroCusto: "440101", projeto: "PRJ001", itens: [{ produto: "MAT000107", quantidade: 10 }] },
                   { filial: "04", papel: "academico" });
  assert.equal(r.status, 201, JSON.stringify(r.corpo));
  const depois = chamar("GET", "/api/hm/v1/custos/projetos", undefined, { filial: "04" }).corpo.projetos.find(x => x.codigo === "PRJ001");
  assert.equal(depois.consumo, arred(antes + 10 * E.produtos.MAT000107.custo));
  assert.deepEqual(chamar("GET", "/api/hm/v1/custos/projetos").corpo.projetos, []); // a unidade 01 não tem projetos
  assert.equal(chamar("GET", "/api/hm/v1/custos/projetos", undefined, { papel: "farmacia" }).status, 403);
});

test("alertas e indicadores do financeiro (painel), valores arredondados", () => {
  const { E, chamar } = sistema();
  const p = chamar("GET", "/api/hm/v1/painel").corpo;
  const al = p.alertas.filter(a => a.dominio === "financeiro");
  assert.ok(al.some(a => a.tom === "critico" && /a pagar vencido/.test(a.texto)));
  assert.ok(al.some(a => a.tom === "atencao" && /a receber vencido/.test(a.texto)));
  const ind = Object.fromEntries(p.indicadores.filter(i => i.dominio === "financeiro").map(i => [i.rotulo, i]));
  const aberto01 = arred(E.se1.filter(t => t.filial === "01" && t.saldo > 0).reduce((s, t) => s + t.saldo, 0));
  assert.equal(ind["A receber em aberto"].valor, aberto01);
  assert.equal(ind["A receber em aberto"].destaque, true);
  assert.equal(ind["A receber em aberto"].formato, "moeda");
  assert.equal(ind["Inadimplência"].formato, "pct");
  assert.ok(ind["Inadimplência"].valor > 0 && ind["Inadimplência"].valor < 100);
  assert.ok(ind["A pagar em 30 dias"].valor > 0);
  for (const i of Object.values(ind)) assert.equal(i.valor, Math.round(i.valor * 100) / 100, i.rotulo);

  // Quitar todos os títulos a pagar vencidos tira o alerta crítico
  for (const t of E.se2.filter(x => x.filial === "01" && x.saldo > 0 && x.vencimento < HOJE))
    assert.equal(chamar("POST", `${PAGAR}/${t.numero}/baixa`, { valor: t.saldo }).status, 201);
  assert.ok(!chamar("GET", "/api/hm/v1/painel").corpo.alertas.some(a => a.dominio === "financeiro" && a.tom === "critico"));
});

test("semente do financeiro: deterministica, relativa a hoje, emissao nos ultimos 60 dias", () => {
  const a = sistema().E, b = sistema().E;
  assert.equal(JSON.stringify(a.se1), JSON.stringify(b.se1));
  assert.equal(JSON.stringify(a.se2), JSON.stringify(b.se2));
  const carga = [...a.se1, ...a.se2].filter(t => t.origem === "Carga inicial");
  assert.ok(carga.length >= 40);
  for (const t of carga) {
    assert.ok(t.emissao >= somaDias(HOJE, -60) && t.emissao < HOJE, t.numero);
    assert.ok(t.vencimento >= somaDias(HOJE, -20) && t.vencimento <= somaDias(HOJE, 40), t.numero);
    assert.ok(t.emissao <= t.vencimento, t.numero);
    for (const bx of t.baixas) assert.ok(bx.data >= t.emissao && bx.data <= HOJE, t.numero);
    assert.equal(t.saldo, arred(t.valor - t.baixas.reduce((s, x) => s + x.abatimento, 0)), t.numero);
  }
  // A faculdade tem poucos títulos a receber avulsos (as mensalidades vêm do acadêmico)
  assert.ok(a.se1.filter(t => t.filial === "04" && t.origem === "Carga inicial").length <= 3);
  // Outro dia, mesmas posições relativas
  const outro = sistema("2027-03-15").E;
  const vencidos = (lista, hoje) => lista.filter(t => t.origem === "Carga inicial" && t.saldo > 0 && t.vencimento < hoje).length;
  assert.equal(vencidos(outro.se1, "2027-03-15"), vencidos(a.se1, HOJE));
  assert.equal(vencidos(outro.se2, "2027-03-15"), vencidos(a.se2, HOJE));
});
