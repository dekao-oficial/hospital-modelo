/*
 * Painel: o que precisa de atenção AGORA na unidade (alertas de todos os módulos) e os números
 * principais de cada área. Gestão e Financeiro veem também o complexo inteiro, unidade ao lado de unidade.
 */
import { esc, kpis, cartao, tabela, barras, chip, iconeTom, vazio, num, formatar } from "../ui.js";
import { carregar, podeAbrir } from "./comum.js";

const NOME_DOMINIO = { estoque: "Estoque", assistencial: "Assistencial", cirurgia: "Centro cirúrgico e farmácia", suprimentos: "Suprimentos",
  financeiro: "Financeiro e custos", patrimonio: "Patrimônio", academico: "Ensino e pesquisa", rh: "Pessoas", agenda: "Ambulatório",
  qualidade: "Segurança do paciente", contabil: "Contabilidade" };
// Atalhos do dia a dia de cada perfil (o link some se o perfil não abre a tela)
const ATALHOS = {
  gestor: [["Resultado do mês", "#/contabil/dre"], ["Mapa de leitos", "#/leitos/mapa"], ["Escala de plantão", "#/escala"], ["Segurança do paciente", "#/qualidade/indicadores"]],
  assistencial: [["Internar", "#/leitos/internar"], ["Agendar cirurgia", "#/cirurgias/agendar"], ["Marcar consulta", "#/agenda/marcar"], ["Escala de plantão", "#/escala"], ["Notificar incidente", "#/qualidade/notificar"]],
  farmacia: [["Prescrições a dispensar", "#/farmacia/pendentes"], ["Lançar nota", "#/recebimento/lancar"], ["Notificar incidente", "#/qualidade/notificar"]],
  suprimentos: [["Solicitações", "#/compras/solicitacoes"], ["Aprovar", "#/compras/aprovar"], ["Pedidos", "#/compras/pedidos"], ["Notificar incidente", "#/qualidade/notificar"]],
  financeiro: [["Contas a pagar", "#/financeiro/pagar"], ["Contas a receber", "#/financeiro/receber"], ["Resultado do mês", "#/contabil/dre"], ["Folha do mês", "#/folha"]],
  academico: [["Alunos", "#/ensino/alunos"], ["Estágios", "#/ensino/estagios"], ["Projetos", "#/pesquisa"], ["Notificar incidente", "#/qualidade/notificar"]],
  rh: [["Férias", "#/rh/ferias"], ["Cobrir plantões", "#/escala"], ["Folha do mês", "#/folha"], ["Admitir", "#/rh/admitir"], ["Notificar incidente", "#/qualidade/notificar"]]
};
// Telas que só existem num hospital: na faculdade (sem leitos, ambulatório, escala nem NSP) o atalho levaria
// a um "não há nesta unidade". Some, como o link de tela que o perfil não abre.
const SO_HOSPITAL = ["leitos", "cirurgias", "farmacia", "agenda", "escala", "qualidade"];
const atalhos = app => {
  const hospital = app.unidade && app.unidade.tipo === "hospital";
  const lista = (ATALHOS[app.papel] || ATALHOS.gestor)
    .filter(([, link]) => podeAbrir(app, link) && (hospital || !SO_HOSPITAL.includes(link.split("/")[1])));
  return `<nav class="atalhos" aria-label="Atalhos do perfil">${lista.map(([t, link]) => `<a href="${esc(link)}">${esc(t)}</a>`).join("")}` +
    `<button type="button" class="busca-atalho" data-buscar>Buscar <kbd>/</kbd></button></nav>`;
};
const TOM_TEXTO = { critico: "crítico", atencao: "atenção", info: "informação" };

// Alertas de todos os módulos aparecem para todos; o link só quando o perfil abre a tela de destino
export const listaAlertas = (alertas, app, limite = Infinity) => alertas.length
  ? `<ul class="lista">${alertas.slice(0, limite).map(a => `<li><span class="ic ${esc(a.tom)}" aria-hidden="true">${iconeTom(a.tom)}</span>` +
      `<span class="txt">${a.link && podeAbrir(app, a.link) ? `<a href="${esc(a.link)}">${esc(a.texto)}</a>` : esc(a.texto)}<small>${esc(a.modulo || NOME_DOMINIO[a.dominio] || a.dominio)} · ${esc(TOM_TEXTO[a.tom] || a.tom)}</small></span></li>`).join("")}</ul>`
  : `<p class="vazio">✓ Nada pendente nesta unidade.</p>`;

export async function render(el, app) {
  const u = app.unidade;
  el.innerHTML = `<h2>${esc(u.nome)}</h2><p class="lead">${u.tipo === "faculdade" ? "Faculdade do complexo" : "Hospital do complexo"} · ${esc(u.sigla)} · unidade ${esc(app.filial)}. ` +
    `Tudo que precisa de atenção, de todos os módulos, num lugar só.</p>${atalhos(app)}<div id="p-un"></div><div id="p-cx"></div>`;
  const b = el.querySelector("[data-buscar]");
  if (b) b.addEventListener("click", () => app.buscar());
  const alvo = el.querySelector("#p-un");
  await carregar(alvo, app, "/api/hm/v1/painel", p => {
    const criticos = p.alertas.filter(a => a.tom === "critico").length;
    const porDominio = new Map();
    for (const i of p.indicadores) {
      if (!porDominio.has(i.dominio)) porDominio.set(i.dominio, []);
      porDominio.get(i.dominio).push(podeAbrir(app, i.link) ? i : { ...i, link: undefined });
    }
    alvo.innerHTML = `<div class="grade">` +
      cartao(listaAlertas(p.alertas, app, 8) + (p.alertas.length > 8 ? `<p><a href="#/alertas">Ver todos os ${p.alertas.length} alertas</a></p>` : ""),
        { titulo: `Atenção agora${p.alertas.length ? ` (${p.alertas.length})` : ""}`, tom: criticos ? "critico" : p.alertas.length ? "atencao" : "ok" }) +
      [...porDominio].map(([d, lista]) => cartao(kpis(lista), { titulo: NOME_DOMINIO[d] || d })).join("") + `</div>`;
  });
  if (app.pode(["financeiro"])) await complexo(el.querySelector("#p-cx"), app);
}

async function complexo(alvo, app) {
  await carregar(alvo, app, "/api/hm/v1/painel/complexo", c => {
    // Indicadores marcados "destaque" pelos domínios viram colunas da comparação entre unidades
    const rotulos = [];
    for (const u of c.unidades) for (const i of u.indicadores) if (i.destaque && !rotulos.some(r => r.rotulo === i.rotulo)) rotulos.push(i);
    const valor = (u, rotulo) => { const i = u.indicadores.find(x => x.rotulo === rotulo); return i ? formatar(i.valor, i.formato) : "–"; };
    const consumo = c.unidades.map(u => ({ rotulo: u.sigla, valor: (u.indicadores.find(i => i.rotulo === "Consumo no mês") || {}).valor || 0, detalhe: u.nome }));
    alvo.innerHTML = `<h3 style="margin-top:22px">Visão do complexo</h3><p class="mut">As quatro unidades lado a lado (perfil Gestão ou Financeiro).</p>` +
      `<div class="grade">` +
      cartao(tabela({ colunas: [
        { rotulo: "Unidade", f: u => `<b>${esc(u.sigla)}</b><span class="mut">${esc(u.nome)}</span>` },
        { rotulo: "Alertas", f: u => u.criticos ? chip(`${u.criticos} crítico(s)`, "critico") + ` <span class="mut">${num(u.alertas)} no total</span>` : u.alertas ? chip(`${u.alertas} alerta(s)`, "atencao") : chip("nada pendente", "ok") },
        ...rotulos.map(r => ({ rotulo: r.rotulo, n: true, f: u => valor(u, r.rotulo) }))], linhas: c.unidades })) +
      cartao(barras({ titulo: "Consumo de materiais no mês, por unidade", dados: consumo, formato: "moeda" })) + `</div>`;
  });
}
