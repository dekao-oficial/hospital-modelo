/*
 * Modo demonstração: o "servidor" roda dentro do navegador. Mesmo roteador e mesmos domínios
 * da API simulada; o estado fica no localStorage deste aparelho.
 * Só é carregado no modo demonstração (no modo API o app não baixa as regras).
 */
import { criarEstado, VERSAO_ESTADO } from "./nucleo/estado.js";
import { criarRoteador } from "./nucleo/roteador.js";
import { DOMINIOS } from "./dominios/registro.js";
import { hojeISO, agoraISO } from "./nucleo/datas.js";

const CHAVE = "hm-demo-v3";

export function criarDemo() {
  const roteador = criarRoteador(DOMINIOS);
  // Chaves da versão anterior (Sprint 7, só estoque): não servem mais, liberam espaço
  for (const velha of ["hm-demo-estoque-v2", "hm-historico"]) { try { localStorage.removeItem(velha); } catch { /* sem armazenamento */ } }
  let E = null;
  try {
    const salvo = JSON.parse(localStorage.getItem(CHAVE));
    // Dados de outro dia em que ninguém gravou nada: gera de novo (agenda, vencimentos e alertas ficam "de hoje")
    const intocado = salvo && salvo.criadoEm !== hojeISO() && !(salvo.auditoria || []).length;
    if (salvo && salvo.versao === VERSAO_ESTADO && !intocado) E = salvo;
  } catch (e) { /* estado corrompido: começa de novo */ }
  if (!E) E = criarEstado(hojeISO());

  const salvar = () => {
    try { localStorage.setItem(CHAVE, JSON.stringify(E)); }
    catch (e) { console.warn("Nao foi possivel salvar o estado da demonstracao:", e); }
  };
  salvar();

  return {
    chamar(metodo, caminho, corpo, { filial, papel }) {
      const r = roteador.despachar(E, { metodo, url: caminho, corpo, filial, papel, hoje: hojeISO(), agora: agoraISO() });
      if (metodo !== "GET" && r.status < 300) salvar();
      return structuredClone(r); // a tela nunca segura uma referência ao estado
    },
    reiniciar() { E = criarEstado(hojeISO()); salvar(); }
  };
}
