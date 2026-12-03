/*
 * API simulada do Hospital Modelo: o MESMO contrato da API TLPP (src/api/HMESTAPI.tlpp),
 * com as mesmas regras (../regras.js), para o app rodar de verdade chamando HTTP.
 * Não substitui o Protheus: os dados ficam em memória e voltam ao início quando o servidor reinicia.
 *
 *   GET  /api/hm/v1/saldo?produto=MAT000101&local=01
 *   POST /api/hm/v1/requisicoes   {"kit":"000001","quantidade":1,"centroCusto":"110301","cirurgia":"CIR..."}
 *   GET  /api/hm/v1/alertas?dias=30
 *   POST /demo/reiniciar          (só da simulação: volta o estoque ao início)
 *
 * Também serve os arquivos do app, então basta abrir http://localhost:8080.
 * Uso: node api-simulada/server.js   (porta: variável PORT, padrão 8080)
 */
"use strict";
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const R = require("../regras.js");

const RAIZ = path.resolve(__dirname, "..");
const LIMITE_CORPO = 10 * 1024; // 10 KB é muito mais que um pedido precisa
const TIPOS = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml"
};
// Só estes arquivos são servidos: nada de server.js, testes ou package.json
const PUBLICOS = new Set(["index.html", "regras.js", "manifest.webmanifest", "sw.js",
  "icons/icon.svg", "icons/icon-192.png", "icons/icon-512.png"]);

function criarServidor({ hoje = R.hojeISO, log = console.log } = {}) {
  let E = R.estoqueInicial(hoje());

  const json = (res, status, corpo) => {
    const texto = JSON.stringify(corpo);
    res.writeHead(status, {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "Content-Length": Buffer.byteLength(texto)
    });
    res.end(texto);
  };

  function lerCorpo(req) {
    return new Promise((resolve, reject) => {
      let tamanho = 0;
      const partes = [];
      req.on("data", p => {
        tamanho += p.length;
        // Passou do limite: para de guardar (descarta o resto) e responde 413 no fim
        if (tamanho <= LIMITE_CORPO) partes.push(p);
      });
      req.on("end", () => tamanho > LIMITE_CORPO
        ? reject(Object.assign(new Error("corpo grande demais"), { status: 413 }))
        : resolve(Buffer.concat(partes).toString("utf8")));
      req.on("error", reject);
    });
  }

  function servirArquivo(res, caminho) {
    const rel = caminho === "/" ? "index.html" : decodeURIComponent(caminho).replace(/^\/+/, "");
    if (!PUBLICOS.has(rel)) return json(res, 404, { erro: "Arquivo nao encontrado." });
    const arquivo = path.join(RAIZ, rel);
    fs.readFile(arquivo, (erro, dados) => {
      if (erro) return json(res, 404, { erro: "Arquivo nao encontrado." });
      res.writeHead(200, { "Content-Type": TIPOS[path.extname(arquivo)] || "application/octet-stream", "Cache-Control": "no-cache" });
      res.end(dados);
    });
  }

  async function tratar(req, res) {
    const url = new URL(req.url, "http://localhost");
    const rota = `${req.method} ${url.pathname}`;
    const tenant = req.headers.tenantid || "01,01"; // no Protheus, o header tenantId escolhe empresa,filial

    if (url.pathname === "/config.json") return json(res, 200, { modo: "api", base: "", tenantId: "01,01" });

    if (rota === "GET /api/hm/v1/saldo")
      return responder(res, R.consultarSaldo(E, Object.fromEntries(url.searchParams), hoje()), tenant);

    if (rota === "GET /api/hm/v1/alertas") {
      const dias = url.searchParams.has("dias") ? Number(url.searchParams.get("dias")) : R.DIAS_AVISO;
      if (!Number.isInteger(dias) || dias < 0 || dias > 365) return json(res, 400, { erro: "Parametro dias deve ser inteiro entre 0 e 365." });
      return responder(res, R.alertas(E, hoje(), dias), tenant);
    }

    if (rota === "POST /api/hm/v1/requisicoes") {
      let corpo;
      try { corpo = JSON.parse(await lerCorpo(req)); }
      catch (e) { return json(res, e.status || 400, { erro: e.status === 413 ? "Corpo grande demais." : "Corpo da requisicao nao eh um JSON valido." }); }
      return responder(res, R.requisitar(E, corpo, hoje()), tenant);
    }

    if (rota === "POST /demo/reiniciar") { E = R.estoqueInicial(hoje()); return json(res, 200, { mensagem: "Estoque de demonstracao reiniciado." }); }

    if (url.pathname.startsWith("/api/")) {
      const conhecidas = ["/api/hm/v1/saldo", "/api/hm/v1/alertas", "/api/hm/v1/requisicoes"];
      return conhecidas.includes(url.pathname)
        ? json(res, 405, { erro: `Metodo ${req.method} nao permitido nesta rota.` })
        : json(res, 404, { erro: "Rota nao encontrada." });
    }

    if (req.method === "GET") return servirArquivo(res, url.pathname);
    return json(res, 405, { erro: "Metodo nao permitido." });
  }

  function responder(res, r, tenant) {
    res.setHeader("X-HM-Tenant", tenant);
    json(res, r.status, r.corpo);
  }

  return http.createServer((req, res) => {
    const inicio = Date.now();
    res.on("finish", () => log(`${new Date().toISOString()} ${req.method} ${req.url} ${res.statusCode} ${Date.now() - inicio}ms`));
    tratar(req, res).catch(erro => {
      log(`ERRO ${erro && erro.stack}`);
      if (!res.headersSent) json(res, 500, { erro: "Erro interno da simulacao." });
    });
  });
}

module.exports = { criarServidor };

if (require.main === module) {
  const porta = Number(process.env.PORT) || 8080;
  criarServidor().listen(porta, () => console.log(`Hospital Modelo (API simulada) em http://localhost:${porta}`));
}
