// Utilitários puros (sem tela): usados pelos domínios no navegador e na API simulada.

// Arredonda nas casas pedidas. Mesmo motivo do Round() no ADVPL: 0.1 * 3 = 0.30000000000000004.
export const arred = (n, casas = 2) => {
  const f = 10 ** casas;
  return Math.round((Number(n) + Number.EPSILON) * f) / f;
};

// Próximo número de uma sequência (como o GetSXENum: reserva e devolve com zeros à esquerda).
// E.seq[chave] guarda o PRÓXIMO número a usar.
export function proximo(E, chave, tamanho = 6) {
  if (!E.seq[chave]) E.seq[chave] = 1;
  return String(E.seq[chave]++).padStart(tamanho, "0");
}

export const ok = (corpo, status = 200) => ({ status, corpo });
export const erro = (status, mensagem, extra = {}) => ({ status, corpo: { erro: mensagem, ...extra } });

// Leitura defensiva do corpo JSON
export const texto = v => (typeof v === "string" ? v.trim() : "");
export const ehObjeto = v => !!v && typeof v === "object" && !Array.isArray(v);
export const inteiro = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;
export const numeroPositivo = v => typeof v === "number" && Number.isFinite(v) && v > 0;

// Parâmetro "dias" da URL: inteiro de 0 a 365, ou o padrão
export function diasDaQuery(query, padrao) {
  if (query.dias === undefined || query.dias === "") return padrao;
  const n = Number(query.dias);
  return Number.isInteger(n) && n >= 0 && n <= 365 && String(n) === String(query.dias).trim() ? n : null;
}

export const somar = (lista, f) => lista.reduce((s, x) => s + f(x), 0);

export function agrupar(lista, chave) {
  const m = new Map();
  for (const x of lista) {
    const k = chave(x);
    if (!m.has(k)) m.set(k, []);
    m.get(k).push(x);
  }
  return m;
}

// Limita o tamanho de uma lista de histórico (auditoria, log): mais recente primeiro
export function registrar(lista, item, limite) {
  lista.unshift(item);
  if (lista.length > limite) lista.length = limite;
}
