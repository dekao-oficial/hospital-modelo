// Ajuda dos testes: um "sistema" novo em memória e um atalho para chamar rotas.
import { criarEstado } from "../js/nucleo/estado.js";
import { criarRoteador } from "../js/nucleo/roteador.js";
import { DOMINIOS } from "../js/dominios/registro.js";

export const HOJE = "2026-12-03";
export const AGORA = "2026-12-03T10:00:00.000Z";

export function sistema(hoje = HOJE) {
  const E = criarEstado(hoje);
  const r = criarRoteador(DOMINIOS);
  const chamar = (metodo, url, corpo, { filial = "01", papel = "gestor" } = {}) =>
    r.despachar(E, { metodo, url, corpo, filial, papel, hoje, agora: AGORA });
  return { E, chamar, catalogo: r.catalogo };
}
