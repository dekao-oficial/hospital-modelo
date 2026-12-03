// A tabela de rotas do docs/07 é gerada do roteador: este teste falha se alguém mudar uma rota e esquecer de rodar npm run rotas.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { gerarCatalogo, blocoAtual, DOC } from "../ferramentas/catalogo-rotas.js";

test("catalogo de rotas do docs/07 esta em dia com o roteador", () => {
  const atual = blocoAtual(fs.readFileSync(DOC, "utf8"));
  assert.ok(atual, "docs/07-sistema-app.md precisa dos marcadores ROTAS:INICIO / ROTAS:FIM");
  assert.equal(atual, gerarCatalogo(), "Rode: npm run rotas");
});
