// Gera os ícones PNG do app (192 e 512 px) sem dependências: fundo esmeralda e uma cruz branca
// de cantos arredondados. Ícone "maskable": o desenho fica no centro, longe das bordas.
// Uso: node ferramentas/gera-icones.js
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const VERDE = [0x00, 0xa8, 0x6b], BRANCO = [0xff, 0xff, 0xff];

const tabelaCRC = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = buf => { let c = 0xffffffff; for (const b of buf) c = tabelaCRC[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };

function bloco(tipo, dados) {
  const t = Buffer.from(tipo, "ascii"), tam = Buffer.alloc(4), crc = Buffer.alloc(4);
  tam.writeUInt32BE(dados.length);
  crc.writeUInt32BE(crc32(Buffer.concat([t, dados])));
  return Buffer.concat([tam, t, dados, crc]);
}

// A cruz: dois retângulos com cantos arredondados, cobrindo ~46% do lado
function dentroDaCruz(x, y, n) {
  const c = n / 2, braco = n * 0.23, espessura = n * 0.08, raio = n * 0.035;
  const ret = (meiaL, meiaA) => {
    const dx = Math.abs(x - c) - (meiaL - raio), dy = Math.abs(y - c) - (meiaA - raio);
    if (dx <= 0 && dy <= 0) return true;
    return Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) <= raio;
  };
  return ret(braco, espessura) || ret(espessura, braco);
}

function png(n) {
  const linhas = [];
  for (let y = 0; y < n; y++) {
    const linha = Buffer.alloc(1 + n * 3); // filtro 0 + RGB
    for (let x = 0; x < n; x++) {
      const cor = dentroDaCruz(x + 0.5, y + 0.5, n) ? BRANCO : VERDE;
      linha.set(cor, 1 + x * 3);
    }
    linhas.push(linha);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(n, 0); ihdr.writeUInt32BE(n, 4);
  ihdr[8] = 8; ihdr[9] = 2; // 8 bits, RGB
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    bloco("IHDR", ihdr),
    bloco("IDAT", zlib.deflateSync(Buffer.concat(linhas), { level: 9 })),
    bloco("IEND", Buffer.alloc(0))
  ]);
}

const pasta = path.join(__dirname, "..", "icons");
fs.mkdirSync(pasta, { recursive: true });
for (const n of [192, 512]) fs.writeFileSync(path.join(pasta, `icon-${n}.png`), png(n));
fs.writeFileSync(path.join(pasta, "icon.svg"),
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" fill="#00a86b"/>` +
  `<rect x="138" y="215" width="236" height="82" rx="18" fill="#fff"/><rect x="215" y="138" width="82" height="236" rx="18" fill="#fff"/></svg>\n`);
console.log("Icones gerados em", pasta);
