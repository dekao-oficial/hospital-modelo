// API simulada por HTTP: tenantId, perfil, corpo, arquivos estáticos e CORS.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { criarServidor } from "../api-simulada/server.js";
import { HOJE } from "./ajuda.js";

let servidor, base;
before(async () => {
  servidor = criarServidor({ hoje: () => HOJE, log: () => {} });
  await new Promise(r => servidor.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${servidor.address().port}`;
});
after(() => new Promise(r => servidor.close(r)));

const pedir = async (metodo, caminho, { corpo, headers = {} } = {}) => {
  const resp = await fetch(base + caminho, { method: metodo, headers: { "Content-Type": "application/json", ...headers },
    body: corpo === undefined ? undefined : typeof corpo === "string" ? corpo : JSON.stringify(corpo) });
  const tipo = resp.headers.get("content-type") || "";
  return { status: resp.status, headers: resp.headers, corpo: tipo.includes("json") ? await resp.json() : await resp.text() };
};

test("config.json diz que este endereco tem API", async () => {
  const r = await pedir("GET", "/config.json");
  assert.equal(r.corpo.modo, "api");
});

test("tenantId escolhe a unidade (filial)", async () => {
  const p1 = await pedir("GET", "/api/hm/v1/painel", { headers: { tenantId: "01,01" } });
  const p4 = await pedir("GET", "/api/hm/v1/painel", { headers: { tenantId: "01,04" } });
  assert.equal(p1.corpo.unidade, "01");
  assert.equal(p4.corpo.unidade, "04");
  assert.equal(p4.headers.get("x-hm-tenant"), "01,04");
  assert.equal((await pedir("GET", "/api/hm/v1/painel", { headers: { tenantId: "02,01" } })).status, 400);
  assert.equal((await pedir("GET", "/api/hm/v1/painel", { headers: { tenantId: "01,77" } })).status, 400);
});

test("X-HM-Papel simula o perfil: sem permissao = 403", async () => {
  const corpo = { destino: "02", itens: [{ produto: "MAT000107", quantidade: 1 }] };
  assert.equal((await pedir("POST", "/api/hm/v1/transferencias", { corpo, headers: { "X-HM-Papel": "academico" } })).status, 403);
  assert.equal((await pedir("POST", "/api/hm/v1/transferencias", { corpo, headers: { "X-HM-Papel": "farmacia" } })).status, 201);
});

test("corpo invalido = 400; corpo grande = 413", async () => {
  assert.equal((await pedir("POST", "/api/hm/v1/requisicoes", { corpo: "{nao eh json" })).status, 400);
  assert.equal((await pedir("POST", "/api/hm/v1/requisicoes", { corpo: JSON.stringify({ x: "a".repeat(11 * 1024) }) })).status, 413);
});

test("requisicao de kit por HTTP: 201 e depois 409", async () => {
  const corpo = { kit: "000002", quantidade: 1, cirurgia: "CIRHTTP1" };
  assert.equal((await pedir("POST", "/api/hm/v1/requisicoes", { corpo })).status, 201);
  const dup = await pedir("POST", "/api/hm/v1/requisicoes", { corpo });
  assert.equal(dup.status, 409);
  assert.ok(dup.corpo.numero);
});

test("reiniciar a demonstracao volta os dados ao inicio", async () => {
  await pedir("POST", "/api/hm/v1/requisicoes", { corpo: { kit: "000002", quantidade: 1, cirurgia: "CIRHTTP2" } });
  assert.equal((await pedir("POST", "/demo/reiniciar")).status, 200);
  const r = await pedir("GET", "/api/hm/v1/requisicoes?cirurgia=CIRHTTP2");
  assert.equal(r.corpo.requisicoes.length, 0);
});

test("404 e 405 nas rotas da API", async () => {
  assert.equal((await pedir("GET", "/api/hm/v1/nada")).status, 404);
  assert.equal((await pedir("PUT", "/api/hm/v1/saldo")).status, 405);
});

test("arquivos: so o que o app precisa; nada de codigo do servidor", async () => {
  for (const ok of ["/", "/index.html", "/css/app.css", "/js/app.js", "/js/nucleo/roteador.js", "/sw.js", "/icons/icon.svg"])
    assert.equal((await pedir("GET", ok)).status, 200, ok);
  for (const nao of ["/package.json", "/api-simulada/server.js", "/testes/api.test.js", "/js/../package.json", "/%2e%2e/README.md", "/js/x.js"])
    assert.equal((await pedir("GET", nao)).status, 404, nao);
  const js = await pedir("GET", "/js/app.js");
  assert.match(js.headers.get("content-type"), /javascript/);
});

test("CORS: preflight responde 204 com os headers do contrato", async () => {
  const r = await fetch(base + "/api/hm/v1/requisicoes", { method: "OPTIONS" });
  assert.equal(r.status, 204);
  assert.match(r.headers.get("access-control-allow-headers"), /tenantId/);
});

test("pedido mal formado nao vira 500: %XX invalido e alvo que nao eh URL = 400", async () => {
  assert.equal((await pedir("GET", "/api/hm/v1/pacientes/%E0%A4%A")).status, 400);
  assert.equal((await pedir("GET", "/api/hm/v1/painel", { headers: { tenantId: "01,__proto__" } })).status, 400);
  const net = await import("node:net");
  const { port } = servidor.address();
  const linha = await new Promise((ok, falha) => {
    const c = net.connect(port, "127.0.0.1", () => c.write("GET //[ HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n"));
    let d = "";
    c.on("data", x => { d += x; });
    c.on("end", () => ok(d.split("\r\n")[0]));
    c.on("error", falha);
  });
  assert.match(linha, /^HTTP\/1\.1 400 /);
});
