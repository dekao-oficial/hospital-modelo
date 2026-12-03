// Testes de integração da API simulada: sobe o servidor numa porta livre e chama por HTTP.
const test = require("node:test");
const assert = require("node:assert/strict");
const { criarServidor } = require("../api-simulada/server.js");

let servidor, base;
test.before(async () => {
  servidor = criarServidor({ hoje: () => "2026-12-02", log: () => {} });
  await new Promise(ok => servidor.listen(0, "127.0.0.1", ok));
  base = `http://127.0.0.1:${servidor.address().port}`;
});
test.after(() => new Promise(ok => servidor.close(ok)));

const chamar = async (metodo, caminho, corpo, cru) => {
  const r = await fetch(base + caminho, {
    method: metodo,
    headers: { "Content-Type": "application/json", tenantId: "01,01" },
    body: cru !== undefined ? cru : corpo ? JSON.stringify(corpo) : undefined
  });
  const tipo = r.headers.get("content-type") || "";
  return { status: r.status, tipo, corpo: tipo.includes("json") ? await r.json() : await r.text() };
};

test("GET /saldo: 200 em JSON, 400 sem produto, 404 produto inexistente", async () => {
  const ok = await chamar("GET", "/api/hm/v1/saldo?produto=MAT000101&local=01");
  assert.equal(ok.status, 200);
  assert.match(ok.tipo, /application\/json/);
  assert.equal(ok.corpo.lotes[0].lote, "LV2601");
  assert.equal((await chamar("GET", "/api/hm/v1/saldo")).status, 400);
  assert.equal((await chamar("GET", "/api/hm/v1/saldo?produto=NAOEXISTE")).status, 404);
});

test("POST /requisicoes: 201 com itens, 400 JSON inválido, 422 regra recusou", async () => {
  const criado = await chamar("POST", "/api/hm/v1/requisicoes", { kit: "000002", quantidade: 1, cirurgia: "CIR9" });
  assert.equal(criado.status, 201);
  assert.equal(criado.corpo.mensagem, "Requisicao gravada.");
  assert.ok(criado.corpo.itens.length >= 6);
  assert.equal((await chamar("POST", "/api/hm/v1/requisicoes", null, "{nao eh json")).status, 400);
  const recusado = await chamar("POST", "/api/hm/v1/requisicoes", { kit: "000003", quantidade: 1, cirurgia: "CIR9" });
  assert.equal(recusado.status, 422);
  assert.match(recusado.corpo.erro, /bloqueado/);
});

test("POST /requisicoes: corpo grande demais devolve 413", async () => {
  const r = await chamar("POST", "/api/hm/v1/requisicoes", null, JSON.stringify({ x: "a".repeat(20000) }));
  assert.equal(r.status, 413);
});

test("GET /alertas: 200 e validação do parâmetro dias", async () => {
  const r = await chamar("GET", "/api/hm/v1/alertas?dias=30");
  assert.equal(r.status, 200);
  assert.equal(r.corpo.dias, 30);
  assert.ok(r.corpo.lotes.some(l => l.vencido));
  assert.equal((await chamar("GET", "/api/hm/v1/alertas?dias=abc")).status, 400);
});

test("rotas: 405 método errado, 404 rota desconhecida", async () => {
  assert.equal((await chamar("DELETE", "/api/hm/v1/saldo")).status, 405);
  assert.equal((await chamar("GET", "/api/hm/v1/nada")).status, 404);
});

test("arquivos: serve o app e não expõe o servidor nem sai da pasta", async () => {
  const pagina = await chamar("GET", "/");
  assert.equal(pagina.status, 200);
  assert.match(pagina.tipo, /text\/html/);
  assert.equal((await chamar("GET", "/api-simulada/server.js")).status, 404);
  assert.equal((await chamar("GET", "/package.json")).status, 404);
  assert.equal((await chamar("GET", "/..%2f..%2fREADME.md")).status, 404);
  assert.equal((await chamar("GET", "/config.json")).corpo.modo, "api");
});

test("reiniciar devolve o estoque ao início", async () => {
  await chamar("POST", "/api/hm/v1/requisicoes", { kit: "000001", quantidade: 1, cirurgia: "CIR10" });
  await chamar("POST", "/demo/reiniciar");
  const r = await chamar("GET", "/api/hm/v1/saldo?produto=MAT000102");
  assert.equal(r.corpo.saldo, 260);
});
