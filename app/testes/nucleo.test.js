// Núcleo: roteador (404/405/403/400, transação, auditoria), estado e utilitários.
import { test } from "node:test";
import assert from "node:assert/strict";
import { sistema } from "./ajuda.js";
import { criarRoteador } from "../js/nucleo/roteador.js";
import { arred, proximo, diasDaQuery, semAcento, chaveBusca } from "../js/nucleo/util.js";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { somaDias, somaMeses, diasEntre, isoValido, idade } from "../js/nucleo/datas.js";
import { DOMINIOS } from "../js/dominios/registro.js";
import { ehConsumo } from "../js/dominios/financeiro.js";

test("rota desconhecida = 404, metodo errado = 405", () => {
  const { chamar } = sistema();
  assert.equal(chamar("GET", "/api/hm/v1/naoexiste").status, 404);
  assert.equal(chamar("DELETE", "/api/hm/v1/saldo").status, 405);
});

test("perfil sem permissao = 403; gestao pode tudo; perfil inexistente = 403", () => {
  const { chamar } = sistema();
  const corpo = { destino: "02", itens: [{ produto: "MAT000107", quantidade: 1 }] };
  assert.equal(chamar("POST", "/api/hm/v1/transferencias", corpo, { papel: "academico" }).status, 403);
  assert.equal(chamar("POST", "/api/hm/v1/transferencias", corpo, { papel: "hacker" }).status, 403);
  assert.equal(chamar("POST", "/api/hm/v1/transferencias", corpo, { papel: "gestor" }).status, 201);
});

test("unidade inexistente = 400", () => {
  const { chamar } = sistema();
  assert.equal(chamar("GET", "/api/hm/v1/painel", undefined, { filial: "99" }).status, 400);
});

test("transacao: gravacao que falha nao deixa rastro (nem numero consumido)", () => {
  const dominio = {
    id: "teste",
    rotas: [{ rota: "POST /api/teste/falha", fn: ({ E }) => { E.seq.X = 99; E.sd3.push({ lixo: true }); return { status: 422, corpo: { erro: "nao" } }; } },
            { rota: "POST /api/teste/estoura", fn: ({ E }) => { E.sd3.push({ lixo: true }); throw new Error("bum"); } }]
  };
  const { E } = sistema();
  const r = criarRoteador([dominio]);
  const antes = JSON.stringify(E);
  assert.equal(r.despachar(E, { metodo: "POST", url: "/api/teste/falha", filial: "01" }).status, 422);
  const e500 = r.despachar(E, { metodo: "POST", url: "/api/teste/estoura", filial: "01" });
  assert.equal(e500.status, 500);
  assert.match(e500.corpo.erro, /bum/);
  assert.equal(JSON.stringify(E), antes);
});

test("auditoria: gravacao que deu certo fica registrada com perfil, unidade e resumo", () => {
  const { E, chamar } = sistema();
  const r = chamar("POST", "/api/hm/v1/requisicoes", { kit: "000002", quantidade: 1, cirurgia: "CIR1" }, { papel: "assistencial" });
  assert.equal(r.status, 201);
  const a = E.auditoria[0];
  assert.equal(a.papel, "assistencial");
  assert.equal(a.filial, "01");
  assert.equal(a.status, 201);
  assert.match(a.resumo, /Requisicao 000002/);
  assert.equal(chamar("GET", "/api/hm/v1/auditoria").corpo.registros.length, E.auditoria.length);
});

test("parametros de rota (:id) chegam decodificados", () => {
  const dom = { id: "t", rotas: [{ rota: "GET /api/t/:cod", fn: ({ params }) => ({ status: 200, corpo: params }) }] };
  const { E } = sistema();
  assert.deepEqual(criarRoteador([dom]).despachar(E, { metodo: "GET", url: "/api/t/A%20B", filial: "01" }).corpo, { cod: "A B" });
});

test("catalogo lista todas as rotas sem repetir metodo+caminho", () => {
  const { catalogo } = sistema();
  const chaves = catalogo().map(r => `${r.metodo} ${r.caminho}`);
  assert.equal(new Set(chaves).size, chaves.length);
  assert.ok(chaves.includes("POST /api/hm/v1/requisicoes"));
});

test("utilitarios: arredondamento, sequencia, dias da query", () => {
  assert.equal(arred(0.1 * 3), 0.3);
  assert.equal(arred(1.005), 1.01);
  const E = { seq: {} };
  assert.equal(proximo(E, "A"), "000001");
  assert.equal(proximo(E, "A"), "000002");
  assert.equal(diasDaQuery({}, 30), 30);
  assert.equal(diasDaQuery({ dias: "7" }, 30), 7);
  assert.equal(diasDaQuery({ dias: "7.5" }, 30), null);
  assert.equal(diasDaQuery({ dias: "400" }, 30), null);
});

test("datas: soma de dias e meses, diferenca, validacao, idade", () => {
  assert.equal(somaDias("2026-12-30", 3), "2027-01-02");
  assert.equal(somaMeses("2026-01-31", 1), "2026-02-28");
  assert.equal(diasEntre("2026-12-03", "2026-12-10"), 7);
  assert.equal(isoValido("2026-02-30"), false);
  assert.equal(isoValido("2026-02-28"), true);
  assert.equal(idade("2000-12-04", "2026-12-03"), 25);
  assert.equal(idade("2000-12-03", "2026-12-03"), 26);
});

test("perfil e unidade so valem se forem do cadastro: constructor, __proto__ e toString nao passam", () => {
  const { chamar } = sistema();
  for (const filial of ["constructor", "__proto__", "toString"])
    assert.equal(chamar("GET", "/api/hm/v1/painel", undefined, { filial }).status, 400, filial);
  for (const papel of ["constructor", "__proto__", "hasOwnProperty"])
    assert.equal(chamar("GET", "/api/hm/v1/painel", undefined, { papel }).status, 403, papel);
});

test("parametro de rota com %XX invalido = 400 (antes estourava URIError fora da transacao)", () => {
  const { E, chamar } = sistema();
  const antes = JSON.stringify(E);
  const g = chamar("GET", "/api/hm/v1/pacientes/%E0%A4%A");
  assert.equal(g.status, 400);
  assert.match(g.corpo.erro, /^[\x20-\x7e]*$/);
  assert.equal(chamar("POST", "/api/hm/v1/internacoes/%ZZ/alta").status, 400);
  assert.equal(JSON.stringify(E), antes);
});

test("403 e codigos digitados errados saem sem acento (antes: \"Assistencial (enfermagem e medicos)\" com acento, \"Produto cao\"...)", () => {
  const { chamar } = sistema();
  const ASCII = /^[\x20-\x7e]*$/;
  const respostas = [
    chamar("GET", "/api/hm/v1/folha", undefined, { papel: "farmacia" }),                    // "Farmácia e almoxarifado"
    chamar("GET", "/api/hm/v1/contabil/dre", undefined, { papel: "assistencial" }),          // "... e médicos"
    chamar("GET", "/api/hm/v1/painel/complexo", undefined, { papel: "academico" }),
    chamar("GET", `/api/hm/v1/saldo?produto=${encodeURIComponent("ação")}`),
    chamar("GET", `/api/hm/v1/pacientes/${encodeURIComponent("joão")}`),
    chamar("GET", `/api/hm/v1/alunos?curso=${encodeURIComponent("química")}`),
    chamar("GET", `/api/hm/v1/projetos/${encodeURIComponent("pesquisação")}`),
    chamar("POST", "/api/hm/v1/notificacoes", { ocorrencia: "2026-12-03", setor: "ção", tipo: "queda", dano: "leve", descricao: "Queda sem lesao no quarto." })
  ];
  for (const r of respostas) {
    assert.ok(r.status >= 400, JSON.stringify(r.corpo));
    assert.match(r.corpo.erro, ASCII);
  }
  assert.equal(respostas[0].status, 403);
});

test("semAcento e chaveBusca moram so no nucleo/util.js (antes: 8 copias com nomes diferentes)", () => {
  assert.equal(semAcento("Cecília Guimarães, Luva nº 7,5"), "Cecilia Guimaraes, Luva no 7,5");
  assert.equal(semAcento(undefined), "");
  assert.equal(chaveBusca("  JOSÉ   da  Conceição "), "jose da conceicao");
  const pasta = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../js/dominios");
  for (const arq of fs.readdirSync(pasta))
    assert.doesNotMatch(fs.readFileSync(path.join(pasta, arq), "utf8"), /\.normalize\(/, `${arq}: use semAcento/chaveBusca do nucleo/util.js`);
});

test("alertas e indicadores mostram a competencia como 12/2026, nunca 2026-12 (antes: Folha de 2026-12 ainda aberta)", () => {
  const { E } = sistema();
  // Força os dois alertas que citam a competência: consumo sem centro de custo hoje (Contabilidade)
  // e, em janeiro/2027, a folha de dezembro ainda aberta (Folha)
  const l = E.sd3.find(x => x.filial === "01" && ehConsumo(x));
  E.sd3.push({ ...l, emissao: "2026-12-03", cc: "" });
  const textos = [];
  for (const hoje of ["2026-12-03", "2027-01-10"])
    for (const filial of ["01", "02", "03", "04"])
      for (const d of DOMINIOS) {
        for (const a of (d.alertas ? d.alertas(E, filial, hoje) : [])) textos.push(a.texto);
        for (const i of (d.indicadores ? d.indicadores(E, filial, hoje) : [])) textos.push(i.rotulo, i.detalhe || "");
      }
  assert.ok(textos.includes("Folha de 12/2026 ainda aberta: feche para gerar as guias e o líquido no financeiro"));
  assert.ok(textos.some(t => /^1 fato\(s\) de 12\/2026 sem contabilizar/.test(t)));
  assert.deepEqual(textos.filter(t => /\d{4}-\d{2}/.test(t)), []);
});
