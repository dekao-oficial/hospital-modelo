// Testes das regras (node --test). Data fixa para o resultado não depender do dia.
const test = require("node:test");
const assert = require("node:assert/strict");
const R = require("../regras.js");

const HOJE = "2026-12-02";
const novo = () => R.estoqueInicial(HOJE);
const pedido = (extra = {}) => ({ kit: "000001", quantidade: 1, cirurgia: "CIR1", ...extra });

test("FEFO: divide entre lotes, do que vence antes para o que vence depois", () => {
  const E = novo();
  const r = R.requisitar(E, pedido({ quantidade: 2 }), HOJE);
  assert.equal(r.status, 201);
  const luvas = r.corpo.itens.filter(i => i.produto === "MAT000101").map(i => [i.lote, i.quantidade]);
  assert.deepEqual(luvas, [["LV2601", 8], ["LV2603", 4]]);
});

test("FEFO: lote vencido nunca sai", () => {
  const E = novo();
  const lotes = R.lotesFEFO(E, "MAT000101", HOJE).map(l => l[0]);
  assert.ok(!lotes.includes("LV2511"));
  const r = R.requisitar(E, pedido({ quantidade: 2 }), HOJE);
  assert.ok(r.corpo.itens.every(i => i.lote !== "LV2511"));
});

test("sucesso: baixa o estoque, numera e registra a ZZ3", () => {
  const E = novo();
  const antes = R.saldoArmazem(E, "MAT000102");
  const r = R.requisitar(E, pedido(), HOJE);
  assert.equal(r.status, 201);
  assert.equal(r.corpo.numero, "000002");
  assert.equal(r.corpo.documento, "000004513");
  assert.equal(R.saldoArmazem(E, "MAT000102"), antes - 10);
  assert.equal(E.zz3.length, 1);
  assert.equal(E.zz3[0].centroCusto, "110301"); // vazio = o do kit
  assert.equal(R.requisitar(E, pedido({ cirurgia: "CIR2" }), HOJE).corpo.numero, "000003");
});

test("400: pedido mal formado", () => {
  const E = novo();
  assert.equal(R.requisitar(E, null, HOJE).status, 400);
  assert.equal(R.requisitar(E, [], HOJE).status, 400);
  assert.equal(R.requisitar(E, pedido({ kit: "" }), HOJE).status, 400);
  assert.equal(R.requisitar(E, pedido({ quantidade: "1" }), HOJE).status, 400);
  assert.equal(R.requisitar(E, pedido({ cirurgia: "  " }), HOJE).status, 400);
});

test("422: a regra recusa, sem mexer no estoque", () => {
  const E = novo();
  const foto = JSON.stringify(E);
  const casos = [
    [pedido({ quantidade: 0 }), /maior que zero/],
    [pedido({ quantidade: 1.5 }), /inteiro/],
    [pedido({ quantidade: 1000 }), /limite \(999\)/],
    [pedido({ cirurgia: "CIR" + "9".repeat(13) }), /15 caracteres/],
    [pedido({ kit: "0000012" }), /nao encontrado/],
    [pedido({ kit: "999999" }), /nao encontrado/],
    [pedido({ kit: "000003" }), /bloqueado/],
    [pedido({ centroCusto: "110000" }), /sintetico/],
    [pedido({ centroCusto: "110401" }), /bloqueado/],
    [pedido({ centroCusto: "999999" }), /nao existe/]
  ];
  for (const [p, msg] of casos) {
    const r = R.requisitar(E, p, HOJE);
    assert.equal(r.status, 422, JSON.stringify(p));
    assert.match(r.corpo.erro, msg);
  }
  assert.equal(JSON.stringify(E), foto);
});

test("422: junta todas as faltas numa mensagem só e não baixa nada", () => {
  const E = novo();
  const foto = JSON.stringify(E);
  const r = R.requisitar(E, pedido({ quantidade: 30 }), HOJE);
  assert.equal(r.status, 422);
  for (const cod of ["MAT000101", "MAT000102", "MAT000103", "MAT000104", "MAT000106"]) assert.match(r.corpo.erro, new RegExp(cod));
  assert.equal(JSON.stringify(E), foto);
});

test("GET saldo: 400, 404 e 200 com lotes em ordem FEFO", () => {
  const E = novo();
  assert.equal(R.consultarSaldo(E, {}, HOJE).status, 400);
  assert.equal(R.consultarSaldo(E, { produto: "XYZ" }, HOJE).status, 404);
  const r = R.consultarSaldo(E, { produto: "MAT000101" }, HOJE);
  assert.equal(r.status, 200);
  assert.equal(r.corpo.local, "01");
  assert.equal(r.corpo.saldo, 160); // SB2 inclui o lote vencido
  assert.equal(r.corpo.pontoPedido, 120);
  assert.deepEqual(r.corpo.lotes.map(l => l.lote), ["LV2601", "LV2603", "LV2607"]);
  assert.equal(R.consultarSaldo(E, { produto: "MAT000101", local: "02" }, HOJE).corpo.saldo, 0);
});

test("alertas: ponto de pedido e lotes vencidos ou vencendo", () => {
  const E = novo();
  const r = R.alertas(E, HOJE, 30);
  assert.equal(r.status, 200);
  assert.deepEqual(r.corpo.pontoPedido.map(p => p.produto).sort(), ["MAT000103", "MAT000106"]);
  const lotes = r.corpo.lotes.map(l => l.lote);
  assert.deepEqual(lotes, ["LV2511", "S2512", "LV2601", "C2601"]);
  assert.equal(r.corpo.lotes[0].vencido, true);
  assert.equal(r.corpo.lotes[1].dias, 12);
});

test("datas: somaDias atravessa mês e ano", () => {
  assert.equal(R.somaDias("2026-12-30", 3), "2027-01-02");
  assert.equal(R.somaDias("2026-03-01", -1), "2026-02-28");
  assert.equal(R.diasEntre("2026-12-02", "2026-12-14"), 12);
});
