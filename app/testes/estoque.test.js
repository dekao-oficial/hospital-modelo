// Estoque: FEFO, requisição de kit (U_HMRQKIT), avulsa, transferência, alertas e indicadores.
import { test } from "node:test";
import assert from "node:assert/strict";
import { sistema, HOJE } from "./ajuda.js";
import { lotesFEFO, planejarSaida, saldoArmazem } from "../js/dominios/estoque.js";

test("FEFO: lote vencido fica de fora; o que vence antes sai primeiro", () => {
  const { E } = sistema();
  const lotes = lotesFEFO(E, "01", "MAT000101", HOJE).map(l => l[0]);
  assert.deepEqual(lotes, ["LV2601", "LV2603", "LV2607"]);
  const p = planejarSaida(E, "01", "MAT000101", 12, HOJE);
  assert.deepEqual(p.linhas.map(l => [l.lote, l.quantidade]), [["LV2601", 8], ["LV2603", 4]]);
  assert.equal(p.falta, 0);
});

test("GET /saldo: saldo do armazem inclui vencido; lotes so os validos", () => {
  const { chamar } = sistema();
  const r = chamar("GET", "/api/hm/v1/saldo?produto=MAT000101");
  assert.equal(r.status, 200);
  assert.equal(r.corpo.saldo, 160);
  assert.deepEqual(r.corpo.lotes.map(l => l.lote), ["LV2601", "LV2603", "LV2607"]);
  assert.equal(chamar("GET", "/api/hm/v1/saldo").status, 400);
  assert.equal(chamar("GET", "/api/hm/v1/saldo?produto=XYZ").status, 404);
});

test("requisicao de kit: 201, baixa por FEFO e numero/documento em sequencia", () => {
  const { E, chamar } = sistema();
  const r = chamar("POST", "/api/hm/v1/requisicoes", { kit: "000001", quantidade: 2, cirurgia: "CIR2026004501" }, { papel: "assistencial" });
  assert.equal(r.status, 201, JSON.stringify(r.corpo));
  assert.equal(r.corpo.numero, "000002");
  assert.equal(r.corpo.documento, "000004513");
  const luvas = r.corpo.itens.filter(i => i.produto === "MAT000101");
  assert.deepEqual(luvas.map(i => [i.lote, i.quantidade]), [["LV2601", 8], ["LV2603", 4]]);
  assert.equal(saldoArmazem(E, "01", "MAT000101"), 148);
});

test("requisicao de kit duplicada: 409 com o numero anterior; complementar passa", () => {
  const { chamar } = sistema();
  const corpo = { kit: "000002", quantidade: 1, cirurgia: "CIR9" };
  assert.equal(chamar("POST", "/api/hm/v1/requisicoes", corpo).status, 201);
  const dup = chamar("POST", "/api/hm/v1/requisicoes", corpo);
  assert.equal(dup.status, 409);
  assert.equal(dup.corpo.numero, "000002");
  assert.equal(chamar("POST", "/api/hm/v1/requisicoes", { ...corpo, complementar: true }).status, 201);
});

test("requisicao de kit: validacoes (400 formato, 422 regra) e nada gravado", () => {
  const { E, chamar } = sistema();
  const antes = JSON.stringify(E.sb8);
  assert.equal(chamar("POST", "/api/hm/v1/requisicoes", { kit: 1 }).status, 400);
  assert.equal(chamar("POST", "/api/hm/v1/requisicoes", { kit: "000003", quantidade: 1, cirurgia: "C" }).status, 422); // bloqueado
  assert.equal(chamar("POST", "/api/hm/v1/requisicoes", { kit: "000002", quantidade: 1.5, cirurgia: "C" }).status, 422);
  assert.equal(chamar("POST", "/api/hm/v1/requisicoes", { kit: "000002", quantidade: 1, cirurgia: "C", centroCusto: "110000" }).status, 422); // sintetico
  assert.equal(chamar("POST", "/api/hm/v1/requisicoes", { kit: "000002", quantidade: 1, cirurgia: "C", centroCusto: "110401" }).status, 422); // bloqueado
  assert.equal(chamar("POST", "/api/hm/v1/requisicoes", { kit: "000004", quantidade: 1, cirurgia: "C" }).status, 422); // kit sem CC padrao
  const falta = chamar("POST", "/api/hm/v1/requisicoes", { kit: "000001", quantidade: 50, cirurgia: "C" });
  assert.equal(falta.status, 422);
  assert.match(falta.corpo.erro, /Saldo insuficiente/);
  assert.equal(JSON.stringify(E.sb8), antes);
});

test("requisicao avulsa: centro de custo valido e projeto ativo", () => {
  const { chamar } = sistema();
  const itens = [{ produto: "MAT000107", quantidade: 10 }, { produto: "MAT000107", quantidade: 5 }];
  const r = chamar("POST", "/api/hm/v1/requisicoes-avulsas", { centroCusto: "140101", itens }, { papel: "assistencial" });
  assert.equal(r.status, 201, JSON.stringify(r.corpo));
  assert.equal(r.corpo.itens.reduce((s, i) => s + i.quantidade, 0), 15); // linhas iguais somadas antes de planejar
  assert.equal(chamar("POST", "/api/hm/v1/requisicoes-avulsas", { centroCusto: "999999", itens }).status, 422);
  assert.equal(chamar("POST", "/api/hm/v1/requisicoes-avulsas", { centroCusto: "440101", projeto: "NAOEXISTE", itens }, { filial: "04" }).status, 422);
});

test("transferencia: sai por FEFO de uma unidade e entra com o mesmo lote na outra", () => {
  const { E, chamar } = sistema();
  const antes02 = saldoArmazem(E, "02", "MAT000107");
  const r = chamar("POST", "/api/hm/v1/transferencias", { destino: "02", itens: [{ produto: "MAT000107", quantidade: 100 }] }, { papel: "farmacia" });
  assert.equal(r.status, 201, JSON.stringify(r.corpo));
  assert.equal(saldoArmazem(E, "02", "MAT000107"), antes02 + 100);
  assert.ok(E.sb8["02"].MAT000107.some(l => l[0] === "SR2603"));
  assert.equal(chamar("POST", "/api/hm/v1/transferencias", { destino: "01", itens: [{ produto: "MAT000107", quantidade: 1 }] }).status, 422);
});

test("alertas e indicadores do estoque", () => {
  const { chamar } = sistema();
  const a = chamar("GET", "/api/hm/v1/alertas?dias=30").corpo;
  assert.ok(a.lotes.some(l => l.lote === "LV2511" && l.vencido));
  assert.ok(a.lotes.every((l, i, ls) => i === 0 || ls[i - 1].validade <= l.validade));
  assert.equal(chamar("GET", "/api/hm/v1/alertas?dias=abc").status, 400);
  const p = chamar("GET", "/api/hm/v1/painel").corpo;
  assert.ok(p.alertas.some(x => x.dominio === "estoque" && x.tom === "critico"));
  const consumo = p.indicadores.find(i => i.rotulo === "Consumo no mês");
  assert.ok(consumo.valor > 0);
  assert.equal(consumo.valor, Math.round(consumo.valor * 100) / 100);
});

test("movimentos e requisicoes por cirurgia", () => {
  const { chamar } = sistema();
  const req = chamar("GET", "/api/hm/v1/requisicoes?cirurgia=CIR2026004498").corpo.requisicoes;
  assert.equal(req.length, 1);
  assert.ok(req[0].itens.length > 0);
  const mv = chamar("GET", "/api/hm/v1/movimentos?dias=30").corpo.movimentos;
  assert.ok(mv.length > 0 && mv.length <= 500);
});

test("ponto de pedido por unidade: a faculdade nao estoca medicamento e nao recebe alerta deles", () => {
  const { chamar } = sistema();
  const a04 = chamar("GET", "/api/hm/v1/alertas", undefined, { filial: "04" }).corpo.pontoPedido.map(p => p.produto);
  assert.ok(!a04.some(c => c.startsWith("MED")), a04.join(","));
  assert.deepEqual(a04, ["MAT000103"]);
  assert.equal(chamar("GET", "/api/hm/v1/saldo?produto=MED000202", undefined, { filial: "04" }).corpo.pontoPedido, 0);
  assert.equal(chamar("GET", "/api/hm/v1/saldo?produto=MED000202", undefined, { filial: "01" }).corpo.pontoPedido, 200);
});

test("codigos do pedido so valem se forem do cadastro: kit, produto e destino (sem 500 nem poluir o Object.prototype)", () => {
  const { E, chamar } = sistema();
  const antes = JSON.stringify(E);
  // antes: kit "constructor" achava o Object e estourava em k.itens.map (500)
  assert.equal(chamar("POST", "/api/hm/v1/requisicoes", { kit: "constructor", quantidade: 1, cirurgia: "C1", centroCusto: "110201" }).status, 422);
  assert.equal(chamar("POST", "/api/hm/v1/requisicoes", { kit: "__proto__", quantidade: 1, cirurgia: "C1", centroCusto: "110201" }).status, 422);
  assert.equal(chamar("GET", "/api/hm/v1/saldo?produto=constructor").status, 404);
  const avulsa = chamar("POST", "/api/hm/v1/requisicoes-avulsas", { centroCusto: "140101", itens: [{ produto: "toString", quantidade: 1 }] });
  assert.equal(avulsa.status, 422);
  assert.match(avulsa.corpo.erro, /Produto toString nao encontrado/);
  // antes: destino "__proto__" gravava o lote em Object.prototype e respondia 201
  for (const destino of ["__proto__", "constructor", "hasOwnProperty"])
    assert.equal(chamar("POST", "/api/hm/v1/transferencias", { destino, itens: [{ produto: "MAT000107", quantidade: 1 }] }, { papel: "farmacia" }).status, 422, destino);
  assert.equal(({}).MAT000107, undefined);
  assert.equal(Object.MAT000107, undefined);
  assert.equal(JSON.stringify(E), antes);
});

test("requisicao avulsa: tipos errados = 400, observacao ate 120 e projeto so da propria unidade", () => {
  const { E, chamar } = sistema();
  const itens = [{ produto: "MAT000107", quantidade: 1 }];
  const fac = { filial: "04", papel: "academico" };
  // antes: projeto numerico era ignorado e a requisicao saia sem projeto (201)
  assert.equal(chamar("POST", "/api/hm/v1/requisicoes-avulsas", { centroCusto: "440101", projeto: 1, itens }, fac).status, 400);
  assert.equal(chamar("POST", "/api/hm/v1/requisicoes-avulsas", { centroCusto: 440101, itens }, fac).status, 400);
  assert.equal(chamar("POST", "/api/hm/v1/requisicoes-avulsas", { centroCusto: "440101", observacao: 5, itens }, fac).status, 400);
  assert.equal(chamar("POST", "/api/hm/v1/requisicoes-avulsas", { centroCusto: "440101", observacao: "x".repeat(121), itens }, fac).status, 422);
  assert.equal(chamar("POST", "/api/hm/v1/requisicoes-avulsas", { centroCusto: "440101", observacao: "x".repeat(120), itens }, fac).status, 201);
  // antes: o hospital 01 gastava a verba do PRJ001 (da faculdade) com o estoque dele
  const consumo = E.sd3.filter(l => l.projeto === "PRJ001").length;
  const outra = chamar("POST", "/api/hm/v1/requisicoes-avulsas", { centroCusto: "140101", projeto: "PRJ001", itens }, { papel: "assistencial" });
  assert.equal(outra.status, 422);
  assert.match(outra.corpo.erro, /nesta unidade/);
  assert.equal(E.sd3.filter(l => l.projeto === "PRJ001").length, consumo);
  // kit: centro de custo de tipo errado era ignorado em silencio (caia no CC padrao do kit)
  assert.equal(chamar("POST", "/api/hm/v1/requisicoes", { kit: "000002", quantidade: 1, cirurgia: "C2", centroCusto: 110201 }).status, 400);
});

test("saldo insuficiente: a mensagem da API sai sem acento (descricao do cadastro passa por semAcento)", () => {
  const { chamar } = sistema();
  const r = chamar("POST", "/api/hm/v1/requisicoes", { kit: "000001", quantidade: 50, cirurgia: "C" });
  assert.equal(r.status, 422);
  assert.match(r.corpo.erro, /^[\x20-\x7e\n]*$/, r.corpo.erro);
  assert.match(r.corpo.erro, /MAT000101 Luva cirurgica esteril no 7,5 \(par\): faltam/);
});
