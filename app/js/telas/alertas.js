// Alertas: a lista completa da unidade, de todos os módulos, filtrável por módulo.
import { esc, cabecalho, segmentos, cartao } from "../ui.js";
import { carregar } from "./comum.js";
import { listaAlertas } from "./painel.js";

export async function render(el, app, sub) {
  el.innerHTML = cabecalho("Alertas", `Tudo que pede ação em <b>${esc(app.unidade.nome)}</b>, do mais grave para o menos grave.`) + `<div id="r-al"></div>`;
  const alvo = el.querySelector("#r-al");
  await carregar(alvo, app, "/api/hm/v1/painel", p => {
    const modulos = [...new Set(p.alertas.map(a => a.modulo || a.dominio))];
    let pedido = sub || "";
    try { pedido = decodeURIComponent(pedido); } catch { /* hash mal formado: mostra todos */ }
    const ativo = modulos.includes(pedido) ? pedido : "todos";
    const lista = ativo === "todos" ? p.alertas : p.alertas.filter(a => (a.modulo || a.dominio) === ativo);
    alvo.innerHTML = (modulos.length > 1 ? segmentos([{ id: "todos", rotulo: "Todos", badge: p.alertas.length }, ...modulos.map(m => ({ id: m, rotulo: m }))], ativo, "Módulos") : "") +
      cartao(listaAlertas(lista, app));
    const seg = alvo.querySelector(".segmentos");
    if (seg) seg.addEventListener("click", e => { const b = e.target.closest("[data-seg]"); if (b) app.navegar(`#/alertas/${encodeURIComponent(b.dataset.seg)}`); });
  });
}
