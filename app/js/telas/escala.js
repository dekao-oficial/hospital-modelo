/*
 * Escala de plantão (12x36 da enfermagem): por setor, dia a dia, quem está em cada turno, quem faltou e o que
 * falta para o mínimo. Falta gente? "Cobrir" lista quem pode entrar (com o motivo de quem não pode) e grava
 * um plantão extra (vira hora extra na folha). "Trocar" põe outra pessoa no lugar de quem está escalado.
 * No Protheus: SIGAPON (turnos SR6, horário padrão SPJ, marcações SP8). A escala aqui não é gravada dia a dia:
 * sai do padrão 12x36 de cada um, menos férias, afastamentos e inaptos, mais as exceções.
 */
import { esc, br, chip, kpis, tabela, cabecalho, campo, selecao, botao, vazio } from "../ui.js";
import { carregar, mostrarResultado, deuCerto } from "./comum.js";

const DIAS_SEMANA = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const TURNO = { D: "Diurno · 7h às 19h", N: "Noturno · 19h às 7h" };
const TURNO_CURTO = { D: "diurno", N: "noturno" };
const GRUPO = { enfermeiro: ["enfermeiro", "enfermeiros"], tecnico: ["técnico", "técnicos"] };
const ORIGEM = { extra: ["extra", "info"], troca: ["troca", "info"] };
const MOTIVO = { ferias: "férias", afastado: "afastado", desligado: "desligado", "inapto no ASO": "inapto no ASO", "trocou o plantao": "trocou o plantão" };
const somaDias = (iso, n) => { const [a, m, d] = iso.split("-").map(Number); const x = new Date(a, m - 1, d + n); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`; };
const falta = (n, g) => `falta ${n} ${GRUPO[g][n > 1 ? 1 : 0]}`;

export async function render(el, app, sub) {
  let [setorPedido = "", inicioPedido = ""] = (sub || "").split("/");
  el.innerHTML = cabecalho("Escala de plantão",
    `Plantões 12x36 da enfermagem em <b>${esc(app.unidade.nome)}</b>. A escala sai do padrão de cada um: férias, afastamento e ASO inapto abrem o buraco sozinhos. ` +
    `Cubra com <b>plantão extra</b> (vira hora extra na folha) ou faça uma <b>troca</b>.`) +
    `<form class="filtros" id="f-esc">
      ${selecao({ id: "setor", rotulo: "Setor", opcoes: [] })}
      ${campo({ id: "inicio", rotulo: "A partir de", tipo: "date", valor: /^\d{4}-\d{2}-\d{2}$/.test(inicioPedido) ? inicioPedido : app.hoje })}
      ${selecao({ id: "dias", rotulo: "Período", valor: "7", opcoes: [["7", "7 dias"], ["14", "14 dias"]] })}
    </form><div id="r-acao"></div><div id="r-esc"></div>`;
  const f = el.querySelector("#f-esc"), alvo = el.querySelector("#r-esc"), acao = el.querySelector("#r-acao");
  let setoresCarregados = false;

  const consultar = async () => {
    const q = new URLSearchParams({ inicio: f.inicio.value || app.hoje, dias: f.dias.value });
    const setor = f.setor.value || setorPedido;
    if (setor) q.set("setor", setor);
    const d = await carregar(alvo, app, `/api/hm/v1/escala?${q}`, d => {
      if (!d.setores.length) { f.hidden = true; alvo.innerHTML = vazio("Esta unidade não tem escala de plantão 12x36 (é ambulatorial ou administrativa)."); return; }
      if (!setoresCarregados) {
        f.setor.innerHTML = d.setores.map(s => `<option value="${esc(s.setor)}"${s.setor === d.setor ? " selected" : ""}>${esc(s.descricao)}</option>`).join("");
        setoresCarregados = true;
      }
      desenhar(alvo, app, d);
    });
    // Setor do link que não existe nesta unidade (ex.: trocou a unidade estando em #/escala/140101):
    // em vez de ficar presa no erro com o seletor vazio, a tela abre no primeiro setor da unidade.
    if (!d && !setoresCarregados && setorPedido && alvo.querySelector(".card.err")) {
      setorPedido = "";
      history.replaceState(null, "", "#/escala");
      return consultar();
    }
  };

  alvo.addEventListener("click", e => {
    const b = e.target.closest("[data-acao]");
    if (!b) return;
    const { data, turno, grupo, substitui, nome } = b.dataset;
    abrirCandidatos(acao, app, { setor: f.setor.value, data, turno, grupo, substitui, nome }, consultar);
  });
  f.addEventListener("change", () => { acao.innerHTML = ""; consultar(); });
  f.addEventListener("submit", e => e.preventDefault());
  await consultar();
}

function desenhar(alvo, app, d) {
  const limite = somaDias(app.hoje, 60);
  const m = d.minimo;
  const turnos = d.dias.flatMap(x => x.turnos);
  const extras = turnos.reduce((s, t) => s + t.presentes.filter(p => p.origem === "extra").length, 0);
  const ausentes = turnos.reduce((s, t) => s + t.ausentes.length, 0);
  alvo.innerHTML = kpis([
    { rotulo: "Plantões descobertos", valor: d.descobertos, tom: d.descobertos ? "critico" : "ok", detalhe: `em ${d.dias.length} dias` },
    { rotulo: "Mínimo por plantão", valor: `${m.enfermeiro || 0} + ${m.tecnico || 0}`, detalhe: "enfermeiro + técnicos" },
    { rotulo: "Extras no período", valor: extras, detalhe: "viram hora extra" },
    { rotulo: "Ausências", valor: ausentes, detalhe: "férias, afastamento, ASO, troca" }
  ]) + `<div class="dias">${d.dias.map(dia => {
    const podeMexer = dia.data >= app.hoje && dia.data <= limite;
    return `<section class="dia${dia.data === app.hoje ? " hoje" : ""}" aria-label="${esc(`${DIAS_SEMANA[dia.diaSemana]} ${br(dia.data)}`)}">
      <h3><span>${DIAS_SEMANA[dia.diaSemana]} ${br(dia.data)}</span>${dia.data === app.hoje ? chip("hoje", "info") : ""}</h3>
      ${dia.turnos.map(t => turnoHtml(t, podeMexer)).join("")}</section>`;
  }).join("")}</div>
  <p class="mut">Mínimo fictício por plantão (o real sai do dimensionamento da Resolução COFEN e, na UTI, da norma da ANVISA). Entre dois plantões, 11 horas de descanso (CLT art. 66); até 4 extras por pessoa no mês.</p>`;
}

function turnoHtml(t, podeMexer) {
  const status = t.descoberto
    ? Object.entries(t.faltam).filter(([, n]) => n > 0).map(([g, n]) => chip(falta(n, g), "critico")).join(" ")
    : chip("completo", "ok");
  const pessoa = p => `<li><span class="nome">${esc(p.nome)}<small>${esc(GRUPO[p.grupo] ? GRUPO[p.grupo][0] : p.grupo)}</small></span>` +
    `<span>${ORIGEM[p.origem] ? chip(...ORIGEM[p.origem]) : ""}` +
    (podeMexer && p.origem === "escala" ? botao("Trocar", { acao: "trocar", classe: "mini trocar", "data-data": t.data, "data-turno": t.turno, "data-grupo": p.grupo, "data-substitui": p.matricula, "data-nome": p.nome, "aria-label": `Trocar ${p.nome} no plantão ${TURNO_CURTO[t.turno]} de ${br(t.data)}` }) : "") +
    `</span></li>`;
  const ausente = p => `<li class="fora"><span class="nome">${esc(p.nome)}</span><span class="mut">${esc(MOTIVO[p.motivo] || p.motivo)}</span></li>`;
  const cobrir = podeMexer ? Object.entries(t.faltam).filter(([, n]) => n > 0).map(([g]) =>
    botao(`Cobrir ${GRUPO[g][0]}`, { acao: "cobrir", classe: "mini cobrir", "data-data": t.data, "data-turno": t.turno, "data-grupo": g, "aria-label": `Cobrir ${GRUPO[g][0]} no plantão ${TURNO_CURTO[t.turno]} de ${br(t.data)}` })).join("") : "";
  return `<div class="turno${t.descoberto ? " descoberto" : ""}">
    <div class="turno-topo"><span>${esc(TURNO[t.turno])}</span><span>${status}</span></div>
    <ul class="pessoas">${t.presentes.map(pessoa).join("")}${t.ausentes.map(ausente).join("")}</ul>
    ${cobrir ? `<div class="acoes-turno">${cobrir}</div>` : ""}</div>`;
}

// Quem pode cobrir (ou entrar no lugar de alguém): disponíveis com botão; os outros com o motivo (a regra fica visível)
async function abrirCandidatos(res, app, { setor, data, turno, grupo, substitui, nome }, recarregar) {
  const q = new URLSearchParams({ setor, data, turno, grupo });
  if (substitui) q.set("substitui", substitui);
  const titulo = substitui
    ? `Troca: quem entra no lugar de ${nome} (${TURNO_CURTO[turno]} de ${br(data)})`
    : `Cobrir ${GRUPO[grupo][0]} no plantão ${TURNO_CURTO[turno]} de ${br(data)}`;
  res.innerHTML = `<div class="card atencao"><h3 tabindex="-1">${esc(titulo)}</h3><div class="cand"></div>
    <div class="acoes">${botao("Fechar", { acao: "fechar", classe: "sec" })}</div></div><div class="r-plt"></div>`;
  const lista = res.querySelector(".cand"), saida = res.querySelector(".r-plt");
  // O painel abre ACIMA da grade dos dias: o foco vai para o título dele (quem usa teclado ou leitor de tela
  // não fica lá embaixo no botão "Cobrir"); fechar devolve o foco ao botão que abriu, se ele ainda existir.
  const abridor = document.activeElement;
  res.querySelector("[data-acao=fechar]").addEventListener("click", () => {
    res.innerHTML = "";
    if (abridor && abridor.isConnected) abridor.focus();
  });
  res.querySelector("h3").focus({ preventScroll: true });
  res.scrollIntoView({ block: "start", behavior: "smooth" });
  await carregar(lista, app, `/api/hm/v1/escala/candidatos?${q}`, d => {
    const livres = d.candidatos.filter(c => c.disponivel), presos = d.candidatos.filter(c => !c.disponivel);
    lista.innerHTML = (livres.length ? tabela({
      legenda: `${livres.length} pessoa(s) podem ${substitui ? "entrar" : "cobrir"}. Primeiro, quem é do setor.`,
      colunas: [
        { rotulo: "Profissional", f: c => `<b>${esc(c.nome)}</b><span class="mut">${esc(c.descricaoSetor)}${c.mesmoSetor ? " · do setor" : ""}</span>` },
        { rotulo: "", n: true, f: c => botao(substitui ? "Trocar" : "Escalar", { acao: "escalar", classe: "mini", "data-matricula": c.matricula, "data-nome": c.nome, "aria-label": `${substitui ? "Trocar com" : "Escalar"} ${c.nome}` }) }
      ],
      linhas: livres
    }) : vazio("Ninguém disponível: todos estão de plantão perto demais, de férias, afastados, inaptos ou no limite de extras.")) +
      (presos.length ? `<details><summary>Por que os outros não podem (${presos.length})</summary>${tabela({
        colunas: [
          { rotulo: "Profissional", f: c => `${esc(c.nome)}<span class="mut">${esc(c.descricaoSetor)}</span>` },
          { rotulo: "Motivo", f: c => `<span class="mut">${esc(c.motivo)}</span>` }
        ],
        linhas: presos
      })}</details>` : "");
  });
  lista.onclick = async e => {
    const b = e.target.closest("[data-acao=escalar]");
    if (!b) return;
    const corpo = { setor, data, turno, matricula: b.dataset.matricula, ...(substitui ? { substitui } : {}) };
    const pergunta = substitui ? `${b.dataset.nome} entra no lugar de ${nome} em ${br(data)}?` : `Escalar ${b.dataset.nome} em plantão extra em ${br(data)}?\nVira hora extra na folha do mês.`;
    if (!(await app.confirmar(pergunta, { ok: substitui ? "Trocar" : "Escalar" }))) return;
    b.disabled = true;
    const caminho = "/api/hm/v1/escala/plantoes";
    const r = await app.chamar("POST", caminho, corpo);
    if (deuCerto(r)) {
      app.toast(r.corpo.mensagem);
      // Toda gravação mostra o resultado com "Ver chamada da API"; a lista de candidatos sai (já não vale)
      res.innerHTML = `<div class="r-plt"></div>`;
      const ok = res.querySelector(".r-plt");
      mostrarResultado(ok, { metodo: "POST", caminho, corpo, r, titulo: substitui ? "Troca de plantão" : "Plantão extra",
        sucesso: () => `<p>${esc(substitui ? `${b.dataset.nome} no lugar de ${nome}` : `${b.dataset.nome} em plantão extra`)} · ${esc(TURNO_CURTO[turno])} de ${br(data)}</p>` +
          `<div class="acoes">${botao("Fechar", { acao: "fechar", classe: "sec" })}</div>` });
      ok.querySelector("[data-acao=fechar]").addEventListener("click", () => { res.innerHTML = ""; });
      await recarregar();
      // o botão clicado sumiu com a lista: o foco vai para o resultado (senão cai no início da página)
      const card = ok.querySelector(".card");
      if (card) { card.tabIndex = -1; card.focus({ preventScroll: true }); }
    } else {
      b.disabled = false;
      mostrarResultado(saida, { metodo: "POST", caminho, corpo, r, titulo: "Plantão" });
    }
  };
}
