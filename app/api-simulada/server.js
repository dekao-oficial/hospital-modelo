/*
 * API simulada do Complexo Hospital Modelo: o MESMO roteador e os MESMOS domínios que o app usa
 * no modo demonstração (../js), agora atendendo por HTTP. O contrato segue o da API TLPP do projeto
 * (src/api/HMESTAPI.tlpp): JSON, header tenantId = "empresa,filial", erros {erro: "..."} com status HTTP.
 * Não substitui o Protheus: os dados ficam em memória e voltam ao início quando o servidor reinicia.
 *
 *   GET  /api/hm/v1/rotas          catálogo de todas as rotas (quem pode chamar e o que fazem)
 *   GET  /api/hm/v1/painel         alertas e indicadores da unidade
 *   POST /api/hm/v1/requisicoes    {"kit":"000001","quantidade":1,"cirurgia":"CIR2026004501"}
 *   POST /demo/reiniciar           (só da simulação: volta os dados ao início)
 *
 * Headers: tenantId "01,02" escolhe a unidade 02. X-HM-Papel simula o perfil do usuário
 * (no Protheus o usuário vem do token de login, nunca de um header escolhido pelo app).
 *
 * Também serve os arquivos do app: basta abrir http://localhost:8080.
 * Uso: npm start   (porta: variável PORT, padrão 8080)
 */
import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { criarEstado } from "../js/nucleo/estado.js";
import { criarRoteador } from "../js/nucleo/roteador.js";
import { DOMINIOS } from "../js/dominios/registro.js";
import { hojeISO, agoraISO } from "../js/nucleo/datas.js";

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const LIMITE_CORPO = 10 * 1024; // 10 KB é muito mais do que um pedido precisa
const EMPRESA = "01";
const TIPOS = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml"
};
// Só o que o app precisa é servido: nada de server.js, testes, package.json ou "../"
const PUBLICO = /^(index\.html|manifest\.webmanifest|sw\.js|css\/[\w-]+\.css|js\/(?:[\w-]+\/)*[\w-]+\.js|icons\/[\w-]+\.(?:png|svg))$/;

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, tenantId, X-HM-Papel",
  "Access-Control-Max-Age": "600"
};

export function criarServidor({ hoje = hojeISO, agora = agoraISO, log = console.log } = {}) {
  const roteador = criarRoteador(DOMINIOS);
  let E = criarEstado(hoje());

  const json = (res, status, corpo, extra = {}) => {
    const texto = JSON.stringify(corpo);
    res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store",
                            "Content-Length": Buffer.byteLength(texto), ...CORS, ...extra });
    res.end(texto);
  };

  function lerCorpo(req) {
    return new Promise((resolve, reject) => {
      let tamanho = 0;
      const partes = [];
      req.on("data", p => {
        tamanho += p.length;
        if (tamanho <= LIMITE_CORPO) partes.push(p); // passou do limite: descarta o resto e responde 413 no fim
      });
      req.on("end", () => (tamanho > LIMITE_CORPO
        ? reject(Object.assign(new Error("corpo grande demais"), { status: 413 }))
        : resolve(Buffer.concat(partes).toString("utf8"))));
      req.on("error", reject);
    });
  }

  async function servirArquivo(res, caminho) {
    let rel;
    try { rel = caminho === "/" ? "index.html" : decodeURIComponent(caminho).replace(/^\/+/, ""); }
    catch { return json(res, 400, { erro: "Caminho invalido." }); }
    if (!PUBLICO.test(rel)) return json(res, 404, { erro: "Arquivo nao encontrado." });
    try {
      const dados = await fs.readFile(path.join(RAIZ, rel));
      res.writeHead(200, { "Content-Type": TIPOS[path.extname(rel)] || "application/octet-stream", "Cache-Control": "no-cache",
                           "X-Content-Type-Options": "nosniff" });
      res.end(dados);
    } catch {
      json(res, 404, { erro: "Arquivo nao encontrado." });
    }
  }

  async function tratar(req, res) {
    let url;
    try { url = new URL(req.url, "http://localhost"); }
    catch { return json(res, 400, { erro: "Caminho invalido." }); } // ex.: "GET //[": pedido mal formado, nao erro interno
    if (req.method === "OPTIONS") { res.writeHead(204, CORS); return res.end(); }
    if (url.pathname === "/config.json") return json(res, 200, { modo: "api", base: "", tenantId: `${EMPRESA},01` });
    if (req.method === "POST" && url.pathname === "/demo/reiniciar") {
      E = criarEstado(hoje());
      return json(res, 200, { mensagem: "Dados de demonstracao reiniciados." });
    }

    if (url.pathname.startsWith("/api/")) {
      // tenantId "empresa,filial", como no REST do Protheus
      const [empresa, filial = "01"] = String(req.headers.tenantid || `${EMPRESA},01`).split(",").map(s => s.trim());
      if (empresa !== EMPRESA) return json(res, 400, { erro: `Empresa ${empresa} nao existe.` });
      let corpo;
      if (req.method !== "GET" && req.method !== "HEAD") {
        let bruto;
        try { bruto = await lerCorpo(req); }
        catch (e) { return json(res, e.status || 400, { erro: e.status === 413 ? "Corpo grande demais (limite 10 KB)." : "Nao foi possivel ler o corpo." }); }
        if (bruto.trim()) {
          try { corpo = JSON.parse(bruto); }
          catch { return json(res, 400, { erro: "Corpo da requisicao nao eh um JSON valido." }); }
        }
      }
      const r = roteador.despachar(E, { metodo: req.method, url: url.pathname + url.search, corpo,
        papel: String(req.headers["x-hm-papel"] || "gestor"), filial, hoje: hoje(), agora: agora() });
      return json(res, r.status, r.corpo, { "X-HM-Tenant": `${empresa},${filial}` });
    }

    if (req.method === "GET" || req.method === "HEAD") return servirArquivo(res, url.pathname);
    return json(res, 405, { erro: "Metodo nao permitido." });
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

// Rodando direto (npm start), sobe o servidor
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const porta = Number(process.env.PORT) || 8080;
  criarServidor().listen(porta, () => console.log(`Complexo Hospital Modelo (API simulada) em http://localhost:${porta}`));
}
