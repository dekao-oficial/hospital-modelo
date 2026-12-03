// Atualiza a lista CASCA do sw.js com todos os arquivos do app (HTML, CSS, JS, ícones).
// Uso: npm run casca          | Conferir sem gravar: node ferramentas/lista-casca.js --conferir
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function listar(pasta, filtro) {
  const abs = path.join(RAIZ, pasta);
  if (!fs.existsSync(abs)) return [];
  return fs.readdirSync(abs, { withFileTypes: true }).flatMap(e => {
    const rel = `${pasta}/${e.name}`;
    return e.isDirectory() ? listar(rel, filtro) : filtro.test(e.name) ? [rel] : [];
  });
}

export function casca() {
  return ["./", "index.html", "manifest.webmanifest",
    ...listar("css", /\.css$/), ...listar("icons", /\.(png|svg)$/), ...listar("js", /\.js$/).sort()];
}

export function cascaDoSW() {
  const sw = fs.readFileSync(path.join(RAIZ, "sw.js"), "utf8");
  const m = sw.match(/\/\/ CASCA:INICIO\n([\s\S]*?)\/\/ CASCA:FIM/);
  return { sw, bloco: m ? m[1] : null };
}

const gerarBloco = lista => `const CASCA = [\n${lista.map(a => `  "${a}"`).join(",\n")}\n];\n`;

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const lista = casca();
  const { sw, bloco } = cascaDoSW();
  if (bloco === null) { console.error("sw.js sem os marcadores CASCA:INICIO / CASCA:FIM"); process.exit(1); }
  const novo = gerarBloco(lista);
  if (process.argv.includes("--conferir")) {
    if (bloco !== novo) { console.error("A lista CASCA do sw.js esta desatualizada. Rode: npm run casca"); process.exit(1); }
    console.log(`CASCA em dia (${lista.length} arquivos).`);
  } else {
    fs.writeFileSync(path.join(RAIZ, "sw.js"), sw.replace(bloco, novo));
    console.log(`CASCA atualizada: ${lista.length} arquivos.`);
  }
}

export { gerarBloco };
