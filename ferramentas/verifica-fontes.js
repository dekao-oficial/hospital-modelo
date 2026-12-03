#!/usr/bin/env node
/*
 * Verificador dos fontes ADVPL/TLPP do projeto (roda no CI, sem Protheus).
 *
 * Não compila nada: confere as boas práticas que dá para conferir só lendo o texto,
 * as mesmas que eu conferiria numa revisão de código:
 *   - só ASCII (o compilador aceita CP1252; ASCII evita acento quebrado entre ambientes);
 *   - EndSql na coluna 1 (exigência do pré-processador do Embedded SQL);
 *   - em cada BeginSql: um %notDel% e um %xfilial% para cada %table%;
 *   - RecLock x MsUnlock, Begin x End Transaction, LockByName x UnLockByName em mesmo número;
 *   - GetSXENum sempre com ConfirmSX8 e RollBackSX8;
 *   - alias de GetNextAlias fechado com DbCloseArea (exceto TReport com BeginQuery, que fecha sozinho);
 *   - nome de User Function em .prw com até 8 caracteres e Static Function com até 10;
 *   - sem ConOut (o projeto usa FWLogMsg);
 *   - sem CRLF em .tlpp (lá ele não vem definido).
 *
 * Uso: node ferramentas/verifica-fontes.js [pasta]   (padrão: src)
 * Sai com código 1 se achar problema.
 */
"use strict";
const fs = require("node:fs");
const path = require("node:path");

const pasta = path.resolve(process.argv[2] || path.join(__dirname, "..", "src"));
const problemas = [];
const avisar = (arq, linha, msg) => problemas.push(`${path.relative(process.cwd(), arq)}:${linha}: ${msg}`);

function listar(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return listar(p);
    return /\.(prw|tlpp|prx|ch|th)$/i.test(e.name) ? [p] : [];
  });
}

// Troca comentários e textos entre aspas por espaços (mantém as quebras de linha,
// para o número da linha continuar certo). Assim "CRLF" num comentário não conta.
function semComentarios(txt) {
  let out = "", i = 0;
  const branco = s => s.replace(/[^\n]/g, " ");
  while (i < txt.length) {
    const dois = txt.slice(i, i + 2);
    if (dois === "/*") {
      const fim = txt.indexOf("*/", i + 2);
      const ate = fim < 0 ? txt.length : fim + 2;
      out += branco(txt.slice(i, ate)); i = ate;
    } else if (dois === "//") {
      const fim = txt.indexOf("\n", i);
      const ate = fim < 0 ? txt.length : fim;
      out += branco(txt.slice(i, ate)); i = ate;
    } else if (txt[i] === '"' || txt[i] === "'") {
      const fim = txt.indexOf(txt[i], i + 1);
      const ate = fim < 0 ? txt.length : fim + 1;
      out += txt[i] + branco(txt.slice(i + 1, ate - 1)) + txt[i]; i = ate;
    } else {
      out += txt[i]; i++;
    }
  }
  return out;
}

const linhaDe = (txt, pos) => txt.slice(0, pos).split("\n").length;
const contar = (txt, re) => (txt.match(re) || []).length;

function verificar(arq) {
  const bruto = fs.readFileSync(arq);
  const txt = bruto.toString("latin1").replace(/\r\n/g, "\n");
  const ext = path.extname(arq).toLowerCase();

  // ASCII
  txt.split("\n").forEach((l, n) => {
    const i = l.search(/[^\x00-\x7f]/);
    if (i >= 0) avisar(arq, n + 1, `caractere fora do ASCII na coluna ${i + 1}`);
  });

  const codigo = semComentarios(txt);

  // EndSql na coluna 1
  codigo.split("\n").forEach((l, n) => {
    if (/^\s+EndSql\b/i.test(l)) avisar(arq, n + 1, "EndSql precisa estar na coluna 1");
  });

  // Blocos BeginSql ... EndSql (no texto ORIGINAL: os %...% ficam dentro do SQL, não em aspas)
  const reBloco = /BeginSql\b[\s\S]*?^EndSql\b/gim;
  let m;
  while ((m = reBloco.exec(txt))) {
    const bloco = m[0], linha = linhaDe(txt, m.index);
    const tabelas = contar(bloco, /%table:/gi), notDel = contar(bloco, /%notDel%/gi), xfil = contar(bloco, /%xfilial:/gi);
    const antes = txt.slice(Math.max(0, m.index - 300), m.index);
    if (notDel !== tabelas) avisar(arq, linha, `BeginSql com ${tabelas} %table% e ${notDel} %notDel%`);
    if (xfil !== tabelas && !/SEM filtro de filial/i.test(antes)) avisar(arq, linha, `BeginSql com ${tabelas} %table% e ${xfil} %xfilial%`);
  }

  // Pares que precisam fechar
  const pares = [
    [/\bRecLock\s*\(/gi, /\bMsUnlock\s*\(/gi, "RecLock", "MsUnlock"],
    [/\bBegin\s+Transaction\b/gi, /\bEnd\s+Transaction\b/gi, "Begin Transaction", "End Transaction"],
    [/(?<!Un)LockByName\s*\(/gi, /\bUnLockByName\s*\(/gi, "LockByName", "UnLockByName"]
  ];
  for (const [abre, fecha, a, f] of pares) {
    const na = contar(codigo, abre), nf = contar(codigo, fecha);
    if (na !== nf) avisar(arq, 1, `${na} ${a} para ${nf} ${f}`);
  }
  // Em MVC (MPFormModel) quem confirma ou devolve o numero eh o proprio framework, no commit ou no cancelamento
  if (/\bGetSXENum\s*\(/i.test(codigo) && !/\bMPFormModel\b/i.test(codigo) &&
      !(/\bConfirmSX8\s*\(/i.test(codigo) && /\bRollBackSX8\s*\(/i.test(codigo)))
    avisar(arq, 1, "GetSXENum sem ConfirmSX8 e RollBackSX8");

  const nAlias = contar(codigo, /\bGetNextAlias\s*\(/gi);
  if (nAlias && !/\bBeginQuery\s*\(/i.test(codigo) && contar(codigo, /\bDbCloseArea\s*\(/gi) < nAlias)
    avisar(arq, 1, `${nAlias} GetNextAlias e menos DbCloseArea`);

  // Nomes de função (em .prw o nome conta só até 10 caracteres, contando o U_ da User Function)
  if (ext === ".prw") {
    const reFunc = /^\s*(User|Static)\s+Function\s+(\w+)/gim;
    while ((m = reFunc.exec(codigo))) {
      const limite = m[1].toLowerCase() === "user" ? 8 : 10;
      if (m[2].length > limite) avisar(arq, linhaDe(codigo, m.index), `${m[1]} Function ${m[2]} passa de ${limite} caracteres`);
    }
  }

  // Proibidos
  codigo.split("\n").forEach((l, n) => {
    if (/\bConOut\s*\(/i.test(l)) avisar(arq, n + 1, "ConOut: use FWLogMsg");
    if (ext === ".tlpp" && /\bCRLF\b/.test(l)) avisar(arq, n + 1, "CRLF nao existe em TLPP: use Chr(13) + Chr(10)");
  });
}

const arquivos = listar(pasta);
arquivos.forEach(verificar);
if (problemas.length) {
  console.error(problemas.join("\n"));
  console.error(`\n${problemas.length} problema(s) em ${arquivos.length} fonte(s).`);
  process.exit(1);
}
console.log(`OK: ${arquivos.length} fontes verificados, nenhum problema.`);
