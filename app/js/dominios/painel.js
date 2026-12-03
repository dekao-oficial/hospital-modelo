/*
 * Painel: junta os indicadores e alertas que cada domínio oferece (funções indicadores e alertas)
 * e a auditoria gravada pelo roteador. Não tem dado próprio.
 */
import { ok, erro, texto } from "../nucleo/util.js";

export const id = "painel";

const ORDEM_TOM = { critico: 0, atencao: 1, info: 2 };

function coletar(dominios, E, filial, hoje) {
  const indicadores = [], alertas = [];
  for (const d of dominios) {
    if (d.id === id) continue;
    for (const i of (d.indicadores ? d.indicadores(E, filial, hoje) : [])) indicadores.push({ dominio: d.id, ...i });
    for (const a of (d.alertas ? d.alertas(E, filial, hoje) : [])) alertas.push({ dominio: d.id, ...a });
  }
  alertas.sort((a, b) => (ORDEM_TOM[a.tom] ?? 9) - (ORDEM_TOM[b.tom] ?? 9));
  return { indicadores, alertas };
}

export const rotas = [
  {
    rota: "GET /api/hm/v1/painel",
    descricao: "Indicadores e alertas da unidade, de todos os modulos",
    fn: ({ E, filial, hoje, dominios }) => ok({ unidade: filial, nome: E.filiais[filial].nome, ...coletar(dominios, E, filial, hoje) })
  },
  {
    rota: "GET /api/hm/v1/painel/complexo",
    papeis: ["financeiro"],
    descricao: "Visao do complexo: resumo de cada unidade lado a lado",
    fn: ({ E, hoje, dominios }) => ok({
      unidades: Object.entries(E.filiais).map(([filial, f]) => {
        const c = coletar(dominios, E, filial, hoje);
        return { filial, nome: f.nome, sigla: f.sigla, tipo: f.tipo, indicadores: c.indicadores,
                 criticos: c.alertas.filter(a => a.tom === "critico").length, alertas: c.alertas.length };
      })
    })
  },
  {
    rota: "GET /api/hm/v1/auditoria",
    descricao: "Quem fez o que: todas as gravacoes que deram certo, da mais recente para a mais antiga",
    fn: ({ E, filial, query }) => {
      const escopo = texto(query.escopo) || "unidade"; // unidade | complexo
      if (!["unidade", "complexo"].includes(escopo)) return erro(400, "Parametro escopo deve ser unidade ou complexo.");
      return ok({ registros: E.auditoria.filter(a => escopo === "complexo" || a.filial === filial) });
    }
  }
];
