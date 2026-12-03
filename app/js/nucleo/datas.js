// Datas no formato AAAA-MM-DD (texto), no fuso local. Texto compara e ordena certo: "2026-12-03" < "2026-12-10".
const dois = n => String(n).padStart(2, "0");
export const isoDe = d => `${d.getFullYear()}-${dois(d.getMonth() + 1)}-${dois(d.getDate())}`;
export const hojeISO = () => isoDe(new Date());
export const agoraISO = () => new Date().toISOString();

export function somaDias(iso, n) {
  const [a, m, d] = iso.split("-").map(Number);
  return isoDe(new Date(a, m - 1, d + n));
}

export function somaMeses(iso, n) {
  const [a, m, d] = iso.split("-").map(Number);
  const alvo = new Date(a, m - 1 + n, 1);
  const ultimo = new Date(alvo.getFullYear(), alvo.getMonth() + 1, 0).getDate();
  return isoDe(new Date(alvo.getFullYear(), alvo.getMonth(), Math.min(d, ultimo)));
}

export const diasEntre = (de, ate) => {
  const [a1, m1, d1] = de.split("-").map(Number), [a2, m2, d2] = ate.split("-").map(Number);
  return Math.round((Date.UTC(a2, m2 - 1, d2) - Date.UTC(a1, m1 - 1, d1)) / 864e5);
};

export const inicioMes = iso => iso.slice(0, 8) + "01";
/** Competência "2026-11" (ou data "2026-11-30") -> "11/2026": como aparece em texto de tela. */
export const mesAno = c => `${c.slice(5, 7)}/${c.slice(0, 4)}`;

// Data ISO válida de verdade (não aceita 2026-02-30)
export function isoValido(s) {
  if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [a, m, d] = s.split("-").map(Number);
  const dt = new Date(a, m - 1, d);
  return dt.getFullYear() === a && dt.getMonth() === m - 1 && dt.getDate() === d;
}

export const idade = (nascimento, hoje) => {
  const [a1, m1, d1] = nascimento.split("-").map(Number), [a2, m2, d2] = hoje.split("-").map(Number);
  return a2 - a1 - (m2 < m1 || (m2 === m1 && d2 < d1) ? 1 : 0);
};

// Último dia do mês da data ("2026-02-10" -> "2026-02-28")
export const fimMes = iso => {
  const [a, m] = iso.split("-").map(Number);
  return isoDe(new Date(a, m, 0));
};

// Dia da semana (0 = domingo ... 6 = sábado)
export const diaSemana = iso => {
  const [a, m, d] = iso.split("-").map(Number);
  return new Date(a, m - 1, d).getDay();
};
