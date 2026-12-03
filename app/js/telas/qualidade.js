/*
 * Segurança do paciente (NSP, RDC ANVISA 36/2013): qualquer perfil notifica um incidente, inclusive sem se identificar;
 * o NSP (perfil assistencial) analisa, conclui e registra o envio ao Notivisa; os indicadores são de todos.
 * Feita primeiro para o celular: formulário em uma coluna e a lista em cartões (sem tabela larga).
 */
import { esc, br, num, chip, kpis, cartao, campo, area, selecao, botao, lerFormulario, vazio, barras, iconeTom } from "../ui.js";
import { montarAbas, carregar, mostrarResultado, comBotao, opcoesCC, deuCerto } from "./comum.js";
import { somaDias } from "../nucleo/datas.js";

const NSP = ["assistencial"];          // analisa, conclui, registra o Notivisa e lê a lista (a API confere de novo)
const ABAS = [
  { id: "notificar", rotulo: "Notificar" },
  { id: "notificacoes", rotulo: "Notificações", papeis: NSP },
  { id: "indicadores", rotulo: "Indicadores" }
];
// Listas fechadas (a API confere; aqui só para o formulário e os rótulos)
// [código, rótulo, rótulo curto do gráfico (no celular a coluna do rótulo é estreita; o nome inteiro vai na dica)]
const TIPOS = [["queda", "Queda", "Queda"], ["lesao por pressao", "Lesão por pressão", "LPP"], ["erro de medicacao", "Erro de medicação", "Medicação"],
  ["flebite/infiltracao", "Flebite / infiltração", "Flebite"], ["identificacao do paciente", "Identificação do paciente", "Identificação"],
  ["falha de equipamento", "Falha de equipamento", "Equipamento"], ["outro", "Outro", "Outro"]];
// Grau de dano: escala da OMS usada pela ANVISA
const DANOS = [
  ["nenhum", "Nenhum", "o incidente não causou dano (ou nem chegou ao paciente)", ""],
  ["leve", "Leve", "sintomas leves, de curta duração, sem intervenção ou com intervenção mínima", ""],
  ["moderado", "Moderado", "precisou de intervenção, prolongou a internação ou deixou perda de função", "atencao"],
  ["grave", "Grave", "precisou de intervenção para salvar a vida ou deixou dano permanente importante", "critico"],
  ["obito", "Óbito", "o incidente causou ou antecipou a morte do paciente", "critico"]
];
const STATUS = { aberta: ["aguardando análise", "atencao"], "em-analise": ["em análise", "info"], concluida: ["concluída", "ok"] };
const NAO_SE_APLICA = "A faculdade não atende pacientes: as notificações de segurança do paciente são feitas nos hospitais do complexo.";

const rotuloTipo = t => (TIPOS.find(([c]) => c === t) || [t, t])[1];
const dano = d => DANOS.find(([c]) => c === d) || [d, d, "", ""];
const dataBR = iso => (iso ? String(iso).slice(0, 10).split("-").reverse().join("/") : ""); // texto puro (chip() já escapa)
const hospital = app => app.unidade && app.unidade.tipo === "hospital";

export async function render(el, app, sub) {
  const { ativa, corpo } = montarAbas(el, app, {
    id: "qualidade", titulo: "Segurança do paciente", sub, abas: ABAS,
    lead: `Notificação de incidentes de <b>${esc(app.unidade.nome)}</b> para o Núcleo de Segurança do Paciente (NSP). ` +
      `Qualquer pessoa pode notificar, inclusive sem se identificar: é para aprender e prevenir, não para punir.`
  });
  await ({ notificar, notificacoes, indicadores })[ativa](corpo, app);
}

// ---------- Notificar ----------
async function notificar(el, app) {
  if (!hospital(app)) { el.innerHTML = cartao(vazio(NAO_SE_APLICA)); return; }
  el.innerHTML = `<form class="card" id="f-nt" novalidate>
    <p class="mut">Conte o que aconteceu, mesmo que não tenha chegado a causar dano (quase-erro também ensina).</p>
    <div class="linha">${campo({ id: "ocorrencia", rotulo: "Quando aconteceu", tipo: "date", valor: app.hoje, min: somaDias(app.hoje, -30), max: app.hoje, ajuda: "Até 30 dias atrás." })}
    ${selecao({ id: "setor", rotulo: "Setor", opcoes: opcoesCC(app.cad, app.filial), vazio: "Escolha o setor…" })}</div>
    <div class="linha">${selecao({ id: "tipo", rotulo: "Tipo de incidente", opcoes: TIPOS, vazio: "Escolha…" })}
    ${selecao({ id: "dano", rotulo: "Dano ao paciente", opcoes: DANOS.map(([c, r]) => [c, r]), vazio: "Escolha…", "aria-describedby": "dica-dano" })}</div>
    <p class="mut" id="dica-dano" aria-live="polite"></p>
    ${campo({ id: "prontuario", rotulo: "Prontuário do paciente (opcional)", inputmode: "numeric", maxlength: "6", autocomplete: "off",
              ajuda: "Deixe vazio se o incidente não envolveu um paciente identificado." })}
    ${area({ id: "descricao", rotulo: "O que aconteceu", maxlength: "400", placeholder: "Onde, o que aconteceu e o que já foi feito. Não cite nomes de colegas." })}
    <label class="check"><input type="checkbox" id="anonima" name="anonima"> Notificar sem me identificar (anônima)</label>
    <p class="mut">Na notificação anônima o seu perfil não fica gravado na notificação.</p>
    <div class="acoes">${botao("Enviar notificação", { tipo: "submit" })}</div></form><div id="r-nt"></div>`;
  const f = el.querySelector("#f-nt"), res = el.querySelector("#r-nt"), dica = el.querySelector("#dica-dano");
  const explicar = () => {
    const d = DANOS.find(([c]) => c === f.dano.value);
    dica.innerHTML = !d ? "" : `<b>${esc(d[1])}:</b> ${esc(d[2])}.` +
      (d[0] === "obito" ? ` ${iconeTom("critico")} O NSP tem <b>72 horas</b> para notificar a Anvisa (Notivisa).` : "");
  };
  f.dano.addEventListener("change", explicar);
  f.addEventListener("submit", e => {
    e.preventDefault();
    comBotao(f.querySelector("[type=submit]"), async () => {
      const v = lerFormulario(f);
      const corpo = { ocorrencia: v.ocorrencia, setor: v.setor, tipo: v.tipo, dano: v.dano, descricao: v.descricao, anonima: v.anonima };
      if (v.prontuario) corpo.prontuario = v.prontuario;
      const caminho = "/api/hm/v1/notificacoes";
      const r = await app.chamar("POST", caminho, corpo);
      mostrarResultado(res, { metodo: "POST", caminho, corpo, r, titulo: r.corpo && r.corpo.numero ? `Notificação ${r.corpo.numero}` : "Notificação",
        sucesso: c => (c.prazoNotivisa ? `<p>${iconeTom("critico")} Óbito: o NSP precisa notificar o Notivisa até <b>${br(c.prazoNotivisa)}</b> (72 horas).</p>` : "") +
          `<p class="mut">${esc(rotuloTipo(c.tipo))} · dano ${esc(dano(c.dano)[1].toLowerCase())} · ${esc(c.descricaoSetor)}${c.anonima ? " · anônima" : ""}. ` +
          `Guarde o número para falar com o NSP.</p>` +
          (app.pode(NSP) ? `<p><a href="#/qualidade/notificacoes">Ver as notificações da unidade</a></p>` : "") });
      if (deuCerto(r)) { app.toast(`Notificação ${r.corpo.numero} enviada`); f.reset(); explicar(); }
    });
  });
}

// ---------- Notificações (NSP) ----------
async function notificacoes(el, app) {
  el.innerHTML = `<div class="filtros">
      ${selecao({ id: "status", rotulo: "Situação", valor: "pendentes", opcoes: [["pendentes", "Em aberto"], ["aberta", "Aguardando análise"],
        ["em-analise", "Em análise"], ["concluida", "Concluídas"], ["todas", "Todas"]] })}
      ${selecao({ id: "tipo", rotulo: "Tipo", opcoes: TIPOS, vazio: "Todos" })}
    </div><div id="r-ls"></div><div id="r-acao"></div>`;
  const alvo = el.querySelector("#r-ls"), res = el.querySelector("#r-acao");
  const status = el.querySelector("#status"), tipo = el.querySelector("#tipo");
  const age = app.pode(NSP);
  let lista = [];

  const consultar = () => {
    const q = new URLSearchParams({ status: status.value });
    if (tipo.value) q.set("tipo", tipo.value);
    return carregar(alvo, app, `/api/hm/v1/notificacoes?${q}`, d => {
      if (!d.aplicavel) { alvo.innerHTML = cartao(vazio(NAO_SE_APLICA)); return; }
      lista = d.notificacoes;
      const c = d.contagem;
      alvo.innerHTML = `<p class="mut">${num(c.aberta)} aguardando análise · ${num(c["em-analise"])} em análise · ${num(c.concluida)} concluída(s) na unidade.</p>` +
        cartao(lista.length ? `<ul class="lista">${lista.map(n => item(n, app, age)).join("")}</ul>` : vazio("Nenhuma notificação com esse filtro."),
          { titulo: d.total > lista.length ? `Notificações (${lista.length} de ${d.total})` : "Notificações" });
    });
  };

  alvo.addEventListener("click", e => {
    const b = e.target.closest("[data-acao]");
    const n = b && lista.find(x => x.numero === b.dataset.numero);
    if (!n) return;
    if (b.dataset.acao === "analisar") formularioAnalise(res, app, n, consultar);
    if (b.dataset.acao === "concluir") concluir(res, app, n, consultar);
    if (b.dataset.acao === "notivisa") formularioNotivisa(res, app, n, consultar);
  });
  for (const s of [status, tipo]) s.addEventListener("change", () => { res.innerHTML = ""; consultar(); });
  await consultar();
}

// Um cartão por notificação: no celular lê de cima para baixo, sem rolar para o lado
function item(n, app, age) {
  const [txtStatus, tomStatus] = STATUS[n.status] || [n.status, ""];
  const tom = n.notivisaPendente ? "critico" : tomStatus;
  const [, rotDano, , tomDano] = dano(n.dano);
  const notivisa = n.notivisa ? chip(`Notivisa ${dataBR(n.notivisa.enviadaEm)}${n.notivisaNoPrazo === false ? " (fora do prazo)" : ""}`, n.notivisaNoPrazo === false ? "atencao" : "ok")
    : n.notivisaPendente ? chip(n.notivisaAtrasada ? `Notivisa atrasado (venceu ${dataBR(n.prazoNotivisa)})` : `Notivisa até ${dataBR(n.prazoNotivisa)}`, "critico") : "";
  const quem = n.anonima ? "anônima" : `por ${(app.cad.papeis && app.cad.papeis[n.notificante]) || n.notificante}`;
  const a = n.analise;
  const analise = !a ? "" : `<small><b>Análise</b> (${esc(a.responsavel)}): ${a.causa ? esc(a.causa) : "causa ainda não registrada"}` +
    (a.acoes.length ? `<br>Ações: ${a.acoes.map(esc).join(" · ")}` : " · nenhuma ação ainda") + `</small>`;
  const falta = n.status === "em-analise" && !n.podeConcluir
    ? `<small>${iconeTom("atencao")} Para concluir: ${[n.exigeCausaRaiz && !(a && a.causa && a.acoes.length) ? "causa raiz e ao menos uma ação" : "",
        n.notivisaPendente ? "registrar o envio ao Notivisa" : ""].filter(Boolean).join(" e ")}</small>` : "";
  const botoes = !age ? "" : [
    n.status !== "concluida" ? botao(n.status === "aberta" ? "Analisar" : "Editar análise", { acao: "analisar", classe: "mini", "data-numero": n.numero, "aria-label": `Análise da notificação ${n.numero}` }) : "",
    n.status === "em-analise" ? botao("Concluir", { acao: "concluir", classe: "mini", "data-numero": n.numero, "aria-label": `Concluir a notificação ${n.numero}` }) : "",
    !n.notivisa && n.dano !== "nenhum" ? botao("Registrar Notivisa", { acao: "notivisa", classe: "mini", "data-numero": n.numero, "aria-label": `Registrar o envio da notificação ${n.numero} ao Notivisa` }) : ""
  ].filter(Boolean).join("");
  return `<li><span class="ic ${tom}" aria-hidden="true">${iconeTom(tom)}</span><span class="txt">` +
    `<b>${esc(n.numero)} · ${esc(rotuloTipo(n.tipo))}</b>` +
    `<span style="display:flex;flex-wrap:wrap;gap:4px;margin:4px 0">${chip(txtStatus, tomStatus)}${chip(`dano ${rotDano.toLowerCase()}`, tomDano)}${notivisa}</span>` +
    `${esc(n.descricao)}` +
    `<small>${br(n.ocorrencia)} · ${esc(n.descricaoSetor || n.setor)}${n.prontuario ? ` · ${esc(n.paciente || "paciente")} (pront. ${esc(n.prontuario)})` : ""} · ${esc(quem)}</small>` +
    analise + falta +
    (botoes ? `<span style="display:flex;flex-wrap:wrap;gap:6px;margin-top:8px">${botoes}</span>` : "") + `</span></li>`;
}

function formularioAnalise(res, app, n, recarregar) {
  const caminho = `/api/hm/v1/notificacoes/${encodeURIComponent(n.numero)}/analise`;
  const a = n.analise || { responsavel: "", causa: "", acoes: [] };
  res.innerHTML = `<form class="card${n.exigeCausaRaiz ? " atencao" : ""}" id="f-an" novalidate>
    <h3>Análise da notificação ${esc(n.numero)}</h3>
    <p><b>${esc(rotuloTipo(n.tipo))}</b> · dano ${esc(dano(n.dano)[1].toLowerCase())}<span class="mut" style="display:block">${esc(n.descricao)}</span></p>
    ${n.exigeCausaRaiz ? `<p>${iconeTom("atencao")} Dano ${esc(dano(n.dano)[1].toLowerCase())}: para concluir, a análise de causa raiz precisa da causa e de pelo menos uma ação.</p>` : ""}
    ${campo({ id: "responsavel", rotulo: "Responsável pela análise", valor: a.responsavel, maxlength: "60", placeholder: "Ex.: Coordenação do NSP" })}
    ${area({ id: "causa", rotulo: "Causa raiz (por que aconteceu)", valor: a.causa, maxlength: "300" })}
    ${area({ id: "acoes", rotulo: "Ações de melhoria (uma por linha, até 5)", valor: a.acoes.join("\n") })}
    <div class="acoes">${botao("Gravar análise", { tipo: "submit" })}${botao("Cancelar", { acao: "cancelar", classe: "sec" })}</div></form>`;
  const f = res.querySelector("#f-an");
  f.querySelector("[data-acao=cancelar]").addEventListener("click", () => { res.innerHTML = ""; });
  f.addEventListener("submit", e => {
    e.preventDefault();
    comBotao(f.querySelector("[type=submit]"), async () => {
      const v = lerFormulario(f);
      const corpo = { responsavel: v.responsavel, causa: v.causa, acoes: v.acoes.split("\n").map(s => s.trim()).filter(Boolean) };
      const r = await app.chamar("POST", caminho, corpo);
      mostrarResultado(res, { metodo: "POST", caminho, corpo, r, titulo: `Notificação ${n.numero}`,
        sucesso: c => `<p class="mut">${c.podeConcluir ? "Pronta para concluir." : "Ainda não pode ser concluída: veja o que falta na lista."}</p>` });
      if (deuCerto(r)) { app.toast(`Análise da notificação ${n.numero} gravada`); await recarregar(); }
    });
  });
  f.responsavel.focus();
  res.scrollIntoView({ block: "nearest", behavior: "smooth" });
}

async function concluir(res, app, n, recarregar) {
  if (!(await app.confirmar(`Concluir a notificação ${n.numero} (${rotuloTipo(n.tipo)})?\nDepois de concluída, a análise não muda mais.`, { ok: "Concluir" }))) return;
  const caminho = `/api/hm/v1/notificacoes/${encodeURIComponent(n.numero)}/concluir`;
  const r = await app.chamar("POST", caminho, {});
  mostrarResultado(res, { metodo: "POST", caminho, corpo: {}, r, titulo: `Notificação ${n.numero}`, tituloErro: "Não concluiu" });
  if (deuCerto(r)) { app.toast(`Notificação ${n.numero} concluída`); await recarregar(); }
}

function formularioNotivisa(res, app, n, recarregar) {
  const caminho = `/api/hm/v1/notificacoes/${encodeURIComponent(n.numero)}/notivisa`;
  res.innerHTML = `<form class="card${n.notivisaPendente ? " critico" : ""}" id="f-nv" novalidate>
    <h3>Envio ao Notivisa · notificação ${esc(n.numero)}</h3>
    <p class="mut">O envio é feito no Notivisa, o sistema da Anvisa. Aqui fica o registro de que foi feito: a data e o protocolo.</p>
    ${n.prazoNotivisa
      ? `<p>${iconeTom("critico")} Óbito: prazo de 72 horas, até <b>${br(n.prazoNotivisa)}</b> (RDC 36/2013, art. 10, parágrafo único).</p>`
      : `<p class="mut">Eventos adversos sem óbito: o NSP envia todo mês, até o 15º dia útil do mês seguinte (RDC 36/2013, art. 10).</p>`}
    <div class="linha">${campo({ id: "enviadaEm", rotulo: "Data do envio", tipo: "date", valor: app.hoje, min: n.ocorrencia, max: app.hoje })}
    ${campo({ id: "protocolo", rotulo: "Protocolo (opcional)", maxlength: "30", autocomplete: "off" })}</div>
    <div class="acoes">${botao("Registrar envio", { tipo: "submit" })}${botao("Cancelar", { acao: "cancelar", classe: "sec" })}</div></form>`;
  const f = res.querySelector("#f-nv");
  f.querySelector("[data-acao=cancelar]").addEventListener("click", () => { res.innerHTML = ""; });
  f.addEventListener("submit", e => {
    e.preventDefault();
    comBotao(f.querySelector("[type=submit]"), async () => {
      const v = lerFormulario(f);
      const corpo = { enviadaEm: v.enviadaEm };
      if (v.protocolo) corpo.protocolo = v.protocolo;
      const r = await app.chamar("POST", caminho, corpo);
      mostrarResultado(res, { metodo: "POST", caminho, corpo, r, titulo: `Notificação ${n.numero}`,
        sucesso: c => (c.prazoNotivisa ? `<p class="mut">Prazo de 72 h: ${br(c.prazoNotivisa)} · ${c.noPrazo ? "enviado no prazo" : "enviado fora do prazo"}.</p>` : "") });
      if (deuCerto(r)) { app.toast(`Envio ao Notivisa registrado (${n.numero})`); await recarregar(); }
    });
  });
  res.scrollIntoView({ block: "nearest", behavior: "smooth" });
}

// ---------- Indicadores (todos os perfis: números agregados, sem paciente) ----------
async function indicadores(el, app) {
  el.innerHTML = `<div id="r-in"></div>`;
  const alvo = el.querySelector("#r-in");
  await carregar(alvo, app, "/api/hm/v1/notificacoes/indicadores", d => {
    if (!d.aplicavel) { alvo.innerHTML = cartao(vazio(`${NAO_SE_APLICA} Sem internação, os indicadores não se aplicam.`)); return; }
    const p = d.periodo, lista = app.pode(NSP) ? "#/qualidade/notificacoes" : undefined;
    alvo.innerHTML = `<p class="mut">Últimos ${num(p.dias)} dias: de ${br(p.de)} a ${br(p.ate)} · ${num(d.total)} notificação(ões) no período.</p>` +
      kpis([
        { rotulo: "Quedas por 1.000 pacientes-dia", valor: d.quedasPorMil, detalhe: `${num(d.quedas)} queda(s) em ${num(d.pacientesDia)} pacientes-dia` },
        { rotulo: "Incidência de lesão por pressão", valor: d.incidenciaLpp, formato: "pct", detalhe: `${num(d.lpp)} caso(s) em ${num(d.pacientes)} paciente(s) internado(s)` },
        { rotulo: "Notificações em aberto", valor: d.abertas, link: lista, detalhe: `${num(d.aguardando)} aguardando análise · ${num(d.emAnalise)} em análise` },
        { rotulo: "Notivisa em atraso", valor: d.notivisaAtrasadas, link: lista, tom: d.notivisaAtrasadas ? "critico" : d.notivisaPendentes ? "atencao" : "ok",
          detalhe: d.notivisaPendentes ? `${num(d.notivisaPendentes)} óbito(s) aguardando envio (prazo de 72 h)` : "nenhum óbito aguardando envio" }
      ]) +
      `<div class="grade">` +
      cartao(barras({ titulo: "Notificações por tipo", rotuloItem: "Tipo", vazio: "Nenhuma notificação no período.",
        dados: d.porTipo.map(t => {
          const curto = (TIPOS.find(([c]) => c === t.tipo) || [])[2] || t.rotulo;
          return { rotulo: curto, valor: t.quantidade, detalhe: curto !== t.rotulo ? t.rotulo : "" };
        }) })) +
      cartao(barras({ titulo: "Notificações por grau de dano", rotuloItem: "Dano", vazio: "Nenhuma notificação no período.",
        dados: d.total ? d.porDano.map(x => ({ rotulo: x.rotulo, valor: x.quantidade })) : [] })) + `</div>` +
      cartao(`<ul class="mut" style="margin:0;padding-left:18px">
        <li><b>Pacientes-dia</b>: soma, dia a dia, dos pacientes internados na unidade (conta o dia da entrada e não o da alta; entrada e alta no mesmo dia contam 1).</li>
        <li><b>Quedas por 1.000 pacientes-dia</b> = quedas notificadas ÷ pacientes-dia × 1.000.</li>
        <li><b>Incidência de lesão por pressão</b> = pacientes com lesão por pressão notificada ÷ pacientes internados no período × 100.</li>
        <li>Com poucos pacientes-dia, uma notificação a mais muda muito a taxa: compare a tendência, não um mês isolado.</li></ul>`,
        { titulo: "Como os números são calculados" });
  });
}
