/*
 * Estado inicial do sistema (as "tabelas"). Cada domínio planta os seus dados com semente(E, hoje),
 * na ordem do registro (cadastros primeiro, porque os outros dependem deles).
 * As coleções que mais de um domínio grava já nascem aqui, vazias.
 */
import { DOMINIOS } from "../dominios/registro.js";

export const VERSAO_ESTADO = 4; // 4: RH, ambulatório, segurança do paciente e contabilidade (Sprint 9)

export function criarEstado(hoje) {
  const E = {
    versao: VERSAO_ESTADO, criadoEm: hoje, seq: {}, auditoria: [],
    sd3: [], se1: [], se2: [], projetos: []
  };
  for (const d of DOMINIOS) if (d.semente) d.semente(E, hoje);
  return E;
}
