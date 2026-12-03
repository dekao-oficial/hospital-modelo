// Casca e contratos: SW em dia, telas e domínios no formato combinado, mensagens da API sem acento.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { casca, cascaDoSW, gerarBloco } from "../ferramentas/lista-casca.js";
import { TELAS, GRUPOS } from "../js/telas/registro.js";
import { DOMINIOS } from "../js/dominios/registro.js";
import { sistema } from "./ajuda.js";

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

test("sw.js: a lista CASCA tem todos os arquivos do app (rode npm run casca)", () => {
  assert.equal(cascaDoSW().bloco, gerarBloco(casca()));
});

test("telas: cada uma tem arquivo, grupo valido e exporta render", async () => {
  const ids = new Set();
  for (const t of TELAS) {
    assert.ok(!ids.has(t.id), `tela repetida ${t.id}`);
    ids.add(t.id);
    assert.ok(GRUPOS.includes(t.grupo), `${t.id}: grupo ${t.grupo}`);
    assert.ok(fs.existsSync(path.join(RAIZ, "js/telas", `${t.id}.js`)), `${t.id}.js`);
    const m = await t.carregar();
    assert.equal(typeof m.render, "function", `${t.id}.render`);
  }
});

test("todo modulo JS carrega sem erro de sintaxe (menos app.js, que precisa do navegador)", async () => {
  const js = casca().filter(a => a.endsWith(".js") && a !== "js/app.js");
  for (const a of js) await import(pathToFileURL(path.join(RAIZ, a)).href);
});

test("dominios: contrato (id, rotas, semente, alertas, indicadores) e rotas validas", () => {
  for (const d of DOMINIOS) {
    assert.equal(typeof d.id, "string");
    assert.ok(Array.isArray(d.rotas), `${d.id}.rotas`);
    for (const r of d.rotas) {
      assert.match(r.rota, /^(GET|POST|PUT|PATCH|DELETE) \/api\/hm\/v1\/[\w\-/:]+$/, `${d.id}: ${r.rota}`);
      assert.equal(typeof r.fn, "function");
      assert.ok(r.descricao, `${r.rota} sem descricao`);
    }
  }
});

test("mensagens da API sem acento (como os fontes ADVPL) e descricoes das rotas tambem", () => {
  const { catalogo } = sistema();
  for (const r of catalogo()) assert.match(r.descricao, /^[\x20-\x7e]*$/, r.descricao);
  for (const arq of fs.readdirSync(path.join(RAIZ, "js/dominios"))) {
    const src = fs.readFileSync(path.join(RAIZ, "js/dominios", arq), "utf8");
    for (const m of src.matchAll(/erro\(\d{3},\s*(`[^`]*`|"[^"]*")/g))
      assert.match(m[1], /^[\x20-\x7e]*$/, `${arq}: ${m[1]}`);
  }
});

test("painel: todo alerta e indicador de todas as unidades tem o formato combinado", () => {
  const { chamar } = sistema();
  for (const filial of ["01", "02", "03", "04"]) {
    const p = chamar("GET", "/api/hm/v1/painel", undefined, { filial }).corpo;
    for (const a of p.alertas) {
      assert.ok(["critico", "atencao", "info"].includes(a.tom), JSON.stringify(a));
      assert.ok(a.texto && a.modulo, JSON.stringify(a));
    }
    for (const i of p.indicadores) {
      assert.ok(i.rotulo && typeof i.valor === "number" && Number.isFinite(i.valor), JSON.stringify(i));
      assert.equal(i.valor, Math.round(i.valor * 100) / 100, `${i.rotulo} sem arredondar`);
    }
  }
});

test("estado inicial cabe com folga no localStorage (limite real ~5 MB)", () => {
  const { E } = sistema();
  const kb = JSON.stringify(E).length / 1024;
  assert.ok(kb < 600, `estado com ${kb.toFixed(0)} KB`);
});
