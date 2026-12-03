// Gera o catálogo de rotas (tabela Markdown) a partir do próprio roteador e grava em docs/07-sistema-app.md,
// entre os marcadores ROTAS:INICIO e ROTAS:FIM. Assim a documentação nunca fica diferente do código.
// Uso: npm run rotas          | Conferir sem gravar: node ferramentas/catalogo-rotas.js --conferir
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { criarRoteador } from "../js/nucleo/roteador.js";
import { DOMINIOS } from "../js/dominios/registro.js";

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const DOC = path.join(RAIZ, "..", "docs", "07-sistema-app.md");
const INICIO = "<!-- ROTAS:INICIO (gerado por npm run rotas; nao editar a mao) -->\n";
const FIM = "<!-- ROTAS:FIM -->";

export function gerarCatalogo() {
  const rotas = criarRoteador(DOMINIOS).catalogo();
  const porDominio = new Map();
  for (const r of rotas) {
    if (!porDominio.has(r.dominio)) porDominio.set(r.dominio, []);
    porDominio.get(r.dominio).push(r);
  }
  const linhas = [`${rotas.length} rotas em ${porDominio.size} domínios. Prefixo: \`/api/hm/v1\`.`, ""];
  for (const [dominio, lista] of porDominio) {
    linhas.push(`**${dominio}** (${lista.length})`, "", "| Método | Caminho | Perfis | O que faz |", "|---|---|---|---|");
    for (const r of lista) {
      const perfis = r.papeis.join(", ");
      linhas.push(`| ${r.metodo} | \`${r.caminho}\` | ${perfis} | ${String(r.descricao).replace(/\|/g, "\\|")} |`);
    }
    linhas.push("");
  }
  return INICIO + linhas.join("\n") + FIM;
}

export function blocoAtual(texto) {
  const i = texto.indexOf("<!-- ROTAS:INICIO");
  const f = texto.indexOf(FIM);
  return i < 0 || f < 0 ? null : texto.slice(i, f + FIM.length);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const texto = fs.readFileSync(DOC, "utf8");
  const atual = blocoAtual(texto);
  if (atual === null) { console.error("docs/07-sistema-app.md sem os marcadores ROTAS:INICIO / ROTAS:FIM"); process.exit(1); }
  const novo = gerarCatalogo();
  if (process.argv.includes("--conferir")) {
    if (atual !== novo) { console.error("O catalogo de rotas do docs/07 esta desatualizado. Rode: npm run rotas"); process.exit(1); }
    console.log("Catalogo de rotas em dia.");
  } else {
    fs.writeFileSync(DOC, texto.replace(atual, novo));
    console.log("Catalogo de rotas atualizado em docs/07-sistema-app.md.");
  }
}
