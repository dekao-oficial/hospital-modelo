/*
 * Leitos e internação da unidade: mapa de leitos por setor, internar, internados (transferir e dar alta)
 * e histórico de altas. A alta fecha a conta (diárias + materiais e medicamentos do paciente) e gera
 * o título a receber no financeiro: é o fluxo "Alta → financeiro" do complexo.
 * A faculdade (unidade 04) não tem leitos: a tela explica e não chama a API.
 */
import { esc, br, num, moeda, chip, kpis, tabela, empilhadas, cartao, cabecalho, campo, selecao, botao, lerFormulario, vazio, erroCaixa, carregando } from "../ui.js";
import { montarAbas, carregar, mostrarResultado, comBotao, deuCerto } from "./comum.js";

const ESCREVE = ["assistencial"];
const ABAS = [
  { id: "mapa", rotulo: "Mapa de leitos" },
  { id: "internar", rotulo: "Internar", papeis: ESCREVE },
  { id: "internados", rotulo: "Internados" },
  { id: "altas", rotulo: "Altas" }
];
const SITUACAO = { ocupado: "Ocupado", livre: "Livre", higienizacao: "Higienização", bloqueado: "Bloqueado" };
const TOM = { ocupado: "info", livre: "ok", higienizacao: "atencao", bloqueado: "critico" };
const ICONE = { ocupado: "●", livre: "✓", higienizacao: "⟳", bloqueado: "⛔" };
// Ordem fixa das séries (= ordem fixa das cores do gráfico)
const SERIES = [
  { id: "ocupado", rotulo: "Ocupado" }, { id: "livre", rotulo: "Livre" },
  { id: "higienizacao", rotulo: "Higienização" }, { id: "bloqueado", rotulo: "Bloqueado" }
];
const PERMANENCIA_LONGA = 10;

// Rola até o elemento deixando espaço para o cabeçalho fixo do app
const levarAte = el => window.scrollTo({ top: Math.max(0, el.getBoundingClientRect().top + window.scrollY - 76), behavior: "smooth" });
const decodificar = s => { try { return decodeURIComponent(s); } catch { return s; } };
const linkFicha = pront => `#/pacientes/ficha/${encodeURIComponent(pront)}`;
const textoIdade = p => (p.idade > 0 ? `${p.idade} ano${p.idade > 1 ? "s" : ""}` : `${num(p.idadeDias || 0)} dia(s)`);
const opcaoLeito = l => [l.codigo, `${l.codigo} · ${l.tipo} · ${moeda(l.diaria)}/dia`];

export async function render(el, app, sub) {
  if (app.unidade.tipo === "faculdade") {
    el.innerHTML = cabecalho("Leitos e internação") + cartao(
      `<p>A <b>${esc(app.unidade.nome)}</b> é a faculdade do complexo: não tem leitos nem internação.</p>` +
      `<p class="mut">Os alunos fazem estágio nos leitos dos três hospitais. Troque a unidade no alto da tela (HGM, HMI ou HEM) para ver o mapa de leitos, internar, transferir e dar alta.</p>`,
      { titulo: "Unidade sem leitos" });
    return;
  }
  const { ativa, corpo } = montarAbas(el, app, {
    id: "leitos", titulo: "Leitos e internação", sub, abas: ABAS,
    lead: `Leitos de <b>${esc(app.unidade.nome)}</b>. Leito só fica ocupado por internação; alta e transferência mandam o leito para higienização.`
  });
  // #/leitos/internar/paciente/000044/leito/UTI-04: pares nome/valor depois da aba
  const resto = (sub || "").split("/").slice(1).map(decodificar);
  const pre = {};
  for (let k = 0; k + 1 < resto.length; k += 2) pre[resto[k]] = resto[k + 1];
  await ({ mapa, internar, internados, altas })[ativa](corpo, app, pre);
}

// ---------- Mapa de leitos ----------
function quadroLeito(l, escreve) {
  const extra = l.situacao === "ocupado"
    ? `<br>${esc(l.paciente)}<br><small>${num(l.dias)} dia(s)</small>` : "";
  const rotulo = `Leito ${l.codigo}: ${SITUACAO[l.situacao]}${l.paciente ? `, ${l.paciente}, ${l.dias} dia(s)` : ""}`;
  const corpo = `<b>${esc(l.codigo)}</b>${ICONE[l.situacao]} ${SITUACAO[l.situacao]}${extra}`;
  return escreve
    ? `<button type="button" class="q ${esc(l.situacao)}" data-leito="${esc(l.codigo)}" aria-label="${esc(rotulo)}">${corpo}</button>`
    : `<div class="q ${esc(l.situacao)}" role="img" aria-label="${esc(rotulo)}">${corpo}</div>`;
}

async function mapa(el, app) {
  const escreve = app.pode(ESCREVE);
  el.innerHTML = `<div id="r-acao"></div><div id="r-mapa"></div>`;
  const acao = el.querySelector("#r-acao"), alvo = el.querySelector("#r-mapa");
  let leitos = [];
  const consultar = () => carregar(alvo, app, "/api/hm/v1/leitos", d => {
    leitos = d.leitos;
    const r = d.resumo;
    const tomOcup = r.ocupacao >= 95 ? "critico" : r.ocupacao >= 85 ? "atencao" : "ok";
    alvo.innerHTML = kpis([
      { rotulo: "Ocupação", valor: r.ocupacao, formato: "pct", tom: tomOcup, detalhe: `${r.ocupado} de ${r.operacionais} em operação` },
      { rotulo: "Livres", valor: r.livre, tom: r.livre ? "" : "critico" },
      { rotulo: "Em higienização", valor: r.higienizacao, tom: r.higienizacao ? "atencao" : "" },
      { rotulo: "Bloqueados", valor: r.bloqueado, detalhe: "fora da conta de ocupação" }
    ]) +
      cartao(empilhadas({ titulo: "Leitos por setor e situação", series: SERIES,
        categorias: d.setores.map(s => ({ rotulo: s.tipo, valores: { ocupado: s.ocupado, livre: s.livre, higienizacao: s.higienizacao, bloqueado: s.bloqueado } })) })) +
      `<div class="grade" style="margin-top:14px">` + d.setores.map(s => cartao(
        `<p class="mut">CC ${esc(s.setor)} ${esc(s.descricao)} · diária ${moeda(s.diaria)} · ocupação ${num(s.ocupacao, 1)}%</p>` +
        `<div class="quadro">${d.leitos.filter(l => l.setor === s.setor).map(l => quadroLeito(l, escreve)).join("")}</div>`,
        { titulo: `${s.tipo}: ${s.livre} livre(s) de ${s.total}`, tom: s.livre ? "" : "atencao" })).join("") + `</div>` +
      (escreve ? `<p class="mut" style="margin-top:10px">Toque num leito para ver o que dá para fazer com ele.</p>` : "");
  });
  if (escreve) alvo.addEventListener("click", e => {
    const b = e.target.closest("button[data-leito]");
    if (b) acoesLeito(acao, app, leitos.find(l => l.codigo === b.dataset.leito), consultar);
  });
  await consultar();
}

// Painel de ações de um leito (só para quem grava)
function acoesLeito(alvo, app, l, recarregar) {
  if (!l) return;
  const opcoes = {
    livre: [["internar", "Internar neste leito"], ["bloqueado", "Bloquear"], ["higienizacao", "Mandar para higienização"]],
    higienizacao: [["livre", "Higienizado: liberar"], ["bloqueado", "Bloquear"]],
    bloqueado: [["livre", "Desbloquear (livre)"], ["higienizacao", "Desbloquear para higienização"]],
    ocupado: [["internados", "Transferir ou dar alta"], ["ficha", "Ficha do paciente"]]
  }[l.situacao] || [];
  alvo.innerHTML = cartao(
    `<p>${chip(SITUACAO[l.situacao], TOM[l.situacao])} ${esc(l.tipo)} · CC ${esc(l.setor)} ${esc(l.descricaoSetor)} · diária ${moeda(l.diaria)}</p>` +
    (l.situacao === "ocupado" ? `<p><b>${esc(l.paciente)}</b> <span class="mut">prontuário ${esc(l.prontuario)} · internação ${esc(l.internacao)} · ${num(l.dias)} dia(s), desde ${br(l.entrada)}</span></p>` : "") +
    `<div class="acoes">${opcoes.map(([a, t], k) => botao(t, { acao: a, classe: k ? "sec" : "go" })).join("")}${botao("Fechar", { acao: "fechar", classe: "sec" })}</div>`,
    { titulo: `Leito ${l.codigo}` });
  levarAte(alvo);
  alvo.querySelector(".acoes").addEventListener("click", async e => {
    const b = e.target.closest("[data-acao]");
    if (!b) return;
    const a = b.dataset.acao;
    if (a === "fechar") { alvo.innerHTML = ""; return; }
    if (a === "internar") { app.navegar(`#/leitos/internar/leito/${encodeURIComponent(l.codigo)}`); return; }
    if (a === "internados") { app.navegar("#/leitos/internados"); return; }
    if (a === "ficha") { app.navegar(linkFicha(l.prontuario)); return; }
    if (a === "bloqueado" && !(await app.confirmar(`Bloquear o leito ${l.codigo}?\nEle sai da conta de leitos em operação até ser desbloqueado.`, { ok: "Bloquear" }))) return;
    await comBotao(b, async () => {
      const caminho = `/api/hm/v1/leitos/${encodeURIComponent(l.codigo)}/situacao`, corpo = { situacao: a };
      const r = await app.chamar("POST", caminho, corpo);
      mostrarResultado(alvo, { metodo: "POST", caminho, corpo, r, titulo: `Leito ${l.codigo}: ${SITUACAO[a] || a}` });
      if (deuCerto(r)) { app.toast(`Leito ${l.codigo}: ${(SITUACAO[a] || a).toLowerCase()}`); await recarregar(); }
      levarAte(alvo);
    });
  });
}

// ---------- Internar ----------
async function internar(el, app, pre) {
  el.innerHTML = carregando();
  const [rp, rl] = await Promise.all([app.chamar("GET", "/api/hm/v1/pacientes"), app.chamar("GET", "/api/hm/v1/leitos")]);
  if (rp.status !== 200 || rl.status !== 200) {
    el.innerHTML = erroCaixa(`Não foi possível carregar (HTTP ${rp.status !== 200 ? rp.status : rl.status})`, rp.status !== 200 ? rp : rl);
    return;
  }
  const pacientes = rp.corpo.pacientes.filter(p => !p.internacao);
  const livres = rl.corpo.leitos.filter(l => l.situacao === "livre");
  const jaInternado = pre.paciente && rp.corpo.pacientes.find(p => p.prontuario === pre.paciente && p.internacao);
  el.innerHTML = (jaInternado
      ? cartao(`<p>⚠ ${esc(jaInternado.nome)} já está internado (${esc(jaInternado.internacao.sigla)}, leito ${esc(jaInternado.internacao.leito)}). Um paciente só ocupa um leito do complexo por vez.</p>`, { tom: "atencao" }) : "") +
    (livres.length ? "" : cartao(`<p>⚠ Nenhum leito livre nesta unidade agora.</p><p class="mut">Libere um leito que já foi higienizado no <a href="#/leitos/mapa">mapa de leitos</a>.</p>`, { tom: "atencao" })) +
    `<form class="card" id="f-int" novalidate>
      <p class="mut">O paciente precisa estar cadastrado (<a href="#/pacientes/novo">cadastrar</a>) e não pode estar internado em outro leito do complexo. Só aparecem os leitos livres desta unidade.</p>
      ${selecao({ id: "prontuario", rotulo: "Paciente", vazio: "Escolha o paciente…", valor: pre.paciente || "",
        opcoes: pacientes.map(p => [p.prontuario, `${p.nome} · pront. ${p.prontuario} · ${textoIdade(p)} · ${p.convenio}`]) })}
      ${selecao({ id: "leito", rotulo: "Leito", vazio: "Escolha o leito livre…", valor: pre.leito || "", opcoes: livres.map(opcaoLeito) })}
      ${campo({ id: "motivo", rotulo: "Motivo da internação", maxlength: "80", placeholder: "Ex.: Pneumonia" })}
      ${campo({ id: "medico", rotulo: "Médico responsável", maxlength: "60", placeholder: "Ex.: Dra. Helena Prado" })}
      <div class="acoes">${botao("Internar", { tipo: "submit" })}</div></form><div id="r-int"></div>`;
  const f = el.querySelector("#f-int"), alvo = el.querySelector("#r-int");
  f.addEventListener("submit", e => {
    e.preventDefault();
    comBotao(f.querySelector("[type=submit]"), async () => {
      const v = lerFormulario(f);
      const corpo = { prontuario: v.prontuario, leito: v.leito, motivo: v.motivo, medico: v.medico };
      const caminho = "/api/hm/v1/internacoes";
      const r = await app.chamar("POST", caminho, corpo);
      mostrarResultado(alvo, { metodo: "POST", caminho, corpo, r, titulo: `Internação ${r.corpo.numero || ""}`,
        sucesso: c => `<p>Leito <b>${esc(c.leito)}</b> agora está ocupado. Entrada em ${br(c.entrada)}.</p>` +
          `<div class="acoes"><a class="go" href="#/leitos/internados">Ver internados</a><a href="#/leitos/mapa">Ver mapa</a></div>` });
      if (deuCerto(r)) {
        app.toast(`Internação ${r.corpo.numero} gravada no leito ${r.corpo.leito}`);
        // O paciente e o leito saem das listas; o resto do formulário fica limpo para a próxima
        f.prontuario.querySelector(`option[value="${CSS.escape(corpo.prontuario)}"]`)?.remove();
        f.leito.querySelector(`option[value="${CSS.escape(corpo.leito)}"]`)?.remove();
        f.reset();
      }
    });
  });
}

// ---------- Internados ----------
function contaHTML(c) {
  const conta = c.conta;
  return `<p>Título a receber <b>${esc(c.titulo)}</b> de <b>${moeda(c.valor)}</b> para <b>${esc(c.cliente)}</b>, vencimento ${br(c.vencimento)}.</p>` +
    tabela({ legenda: "Resumo da conta", colunas: [{ rotulo: "Item", f: x => x[0] }, { rotulo: "Valor", n: true, f: x => x[1] }], linhas: [
      [`Diárias <span class="mut">${num(conta.dias)} dia(s)</span>`, moeda(conta.valorDiarias)],
      [`Materiais e medicamentos <span class="mut">${num(conta.materiais.length)} item(ns)</span>`, moeda(conta.valorMateriais)],
      ["<b>Total da conta</b>", `<b>${moeda(conta.total)}</b>`]] }) +
    // 3 colunas (dias × diária embaixo do período) para caber num celular de 375 px sem rolar de lado
    tabela({ legenda: "Diárias (um período por leito)", colunas: [
      { rotulo: "Leito", f: d => `${esc(d.leito)}<span class="mut">${esc(d.tipo)}</span>` },
      { rotulo: "Período", f: d => `${br(d.de)} a ${br(d.ate)}<span class="mut">${num(d.dias)} dia(s) × ${moeda(d.diaria)}</span>` },
      { rotulo: "Valor", n: true, f: d => moeda(d.valor) }], linhas: conta.diarias }) +
    (conta.materiais.length ? tabela({ legenda: "Materiais e medicamentos do paciente nesta unidade (SD3)", colunas: [
      { rotulo: "Material", f: m => `${esc(m.descricao)}<span class="mut">${esc(m.produto)}</span>` },
      { rotulo: "Qtd.", n: true, f: m => `${num(m.quantidade)} ${esc(m.unidade)}` },
      { rotulo: "Valor", n: true, f: m => moeda(m.valor) }], linhas: conta.materiais })
      : `<p class="mut" style="margin-top:8px">Nenhum material ou medicamento lançado para o paciente nesta internação.</p>`);
}

function cartaoInternado(i, escreve) {
  const longa = i.dias > PERMANENCIA_LONGA;
  return cartao(
    `<p><a href="${linkFicha(i.prontuario)}"><b>${esc(i.paciente)}</b></a> <span class="mut">pront. ${esc(i.prontuario)} · ${textoIdade(i)} · ${esc(i.convenio)}</span></p>` +
    (i.alergias.length ? `<p>${i.alergias.map(a => chip(`alergia: ${a}`, "atencao")).join(" ")}</p>` : "") +
    `<p>${chip(`${i.dias} dia(s)`, longa ? "atencao" : "info")} desde ${br(i.entrada)}${longa ? ` <span class="mut">(mais de ${PERMANENCIA_LONGA} dias)</span>` : ""}</p>` +
    `<p class="mut">${esc(i.motivo)} · ${esc(i.medico)}${i.transferencias.length ? ` · ${i.transferencias.length} transferência(s)` : ""}</p>` +
    `<p>Conta parcial: <b>${moeda(i.contaParcial)}</b></p>` +
    (escreve ? `<div class="acoes">${botao("Transferir", { acao: "transferir", classe: "mini", "data-numero": i.numero })}` +
               `${botao("Dar alta", { acao: "alta", classe: "mini", "data-numero": i.numero })}</div>` : ""),
    { titulo: `${i.leito} · ${i.tipoLeito}`, tom: longa ? "atencao" : "" });
}

async function internados(el, app) {
  const escreve = app.pode(ESCREVE);
  el.innerHTML = `<div id="r-acao"></div><div id="r-int"></div>`;
  const acao = el.querySelector("#r-acao"), alvo = el.querySelector("#r-int");
  let lista = [];
  const consultar = () => carregar(alvo, app, "/api/hm/v1/internacoes?status=internado", d => {
    lista = d.internacoes;
    const media = lista.length ? lista.reduce((s, i) => s + i.dias, 0) / lista.length : 0;
    const longas = lista.filter(i => i.dias > PERMANENCIA_LONGA).length;
    alvo.innerHTML = kpis([
      { rotulo: "Pacientes internados", valor: lista.length },
      { rotulo: "Permanência média", valor: Math.round(media * 10) / 10, detalhe: "dias" },
      { rotulo: `Mais de ${PERMANENCIA_LONGA} dias`, valor: longas, tom: longas ? "atencao" : "ok" }
    ]) + `<p class="mut">Contas em aberto (parcial até hoje): <b>${moeda(lista.reduce((s, i) => s + i.contaParcial, 0))}</b></p>` + (lista.length ? `<div class="grade" style="margin-top:14px">${lista.map(i => cartaoInternado(i, escreve)).join("")}</div>`
                       : vazio("Nenhum paciente internado nesta unidade."));
  });
  if (escreve) alvo.addEventListener("click", e => {
    const b = e.target.closest("button[data-acao]");
    if (!b) return;
    const i = lista.find(x => x.numero === b.dataset.numero);
    if (!i) return;
    if (b.dataset.acao === "transferir") transferir(acao, app, i, consultar);
    else darAlta(b, acao, app, i, consultar);
  });
  await consultar();
}

async function transferir(alvo, app, i, recarregar) {
  alvo.innerHTML = carregando();
  levarAte(alvo);
  const rl = await app.chamar("GET", "/api/hm/v1/leitos");
  if (rl.status !== 200) { alvo.innerHTML = erroCaixa(`Não foi possível carregar os leitos (HTTP ${rl.status})`, rl); return; }
  const livres = rl.corpo.leitos.filter(l => l.situacao === "livre");
  alvo.innerHTML = `<form class="card" id="f-tr" novalidate><h3>Transferir ${esc(i.paciente)}</h3>
    <p class="mut">Hoje no leito <b>${esc(i.leito)}</b> (${esc(i.tipoLeito)}). Só leitos livres desta unidade; o leito atual vai para higienização. A diária muda a partir de hoje.</p>
    ${livres.length ? selecao({ id: "leito", rotulo: "Leito de destino", vazio: "Escolha…", opcoes: livres.map(opcaoLeito) })
                    : `<p>⚠ Nenhum leito livre nesta unidade agora.</p>`}
    <div class="acoes">${livres.length ? botao("Transferir", { tipo: "submit" }) : ""}${botao("Cancelar", { acao: "cancelar", classe: "sec" })}</div></form>`;
  const f = alvo.querySelector("#f-tr");
  f.querySelector("[data-acao=cancelar]").addEventListener("click", () => { alvo.innerHTML = ""; });
  f.addEventListener("submit", e => {
    e.preventDefault();
    comBotao(f.querySelector("[type=submit]"), async () => {
      const corpo = { leito: f.leito.value };
      const caminho = `/api/hm/v1/internacoes/${encodeURIComponent(i.numero)}/transferencia`;
      const r = await app.chamar("POST", caminho, corpo);
      mostrarResultado(alvo, { metodo: "POST", caminho, corpo, r, titulo: `Transferência · internação ${i.numero}`,
        sucesso: c => `<p>${esc(i.paciente)}: leito <b>${esc(c.de)}</b> → <b>${esc(c.para)}</b>.</p>` });
      if (deuCerto(r)) { app.toast(`${i.paciente} transferido para ${r.corpo.para}`); await recarregar(); }
      levarAte(alvo);
    });
  });
}

async function darAlta(botaoAlta, alvo, app, i, recarregar) {
  const quem = i.convenio === "Particular" ? "o próprio paciente (particular)" : i.convenio;
  const sim = await app.confirmar(
    `Dar alta a ${i.paciente}?\nInternação ${i.numero}, leito ${i.leito}, ${i.dias} dia(s).\n\n` +
    `A conta será fechada agora (parcial: ${moeda(i.contaParcial)}) e vira título a receber para ${quem}. O leito vai para higienização.`,
    { ok: "Dar alta e fechar a conta", perigo: true });
  if (!sim) return;
  await comBotao(botaoAlta, async () => {
    const caminho = `/api/hm/v1/internacoes/${encodeURIComponent(i.numero)}/alta`;
    const r = await app.chamar("POST", caminho);
    mostrarResultado(alvo, { metodo: "POST", caminho, r, titulo: `Alta · ${i.paciente}`, sucesso: contaHTML });
    if (deuCerto(r)) { app.toast(`Alta registrada: título ${r.corpo.titulo}`); await recarregar(); }
    levarAte(alvo);
  });
}

// ---------- Altas (histórico) ----------
async function altas(el, app) {
  el.innerHTML = `<div id="r-alt"></div>`;
  const alvo = el.querySelector("#r-alt");
  await carregar(alvo, app, "/api/hm/v1/internacoes?status=alta", d => {
    const total = d.internacoes.reduce((s, i) => s + (i.conta ? i.conta.total : 0), 0);
    const abertos = d.internacoes.filter(i => i.tituloReceber && i.tituloReceber.saldo > 0).length;
    alvo.innerHTML = kpis([
      { rotulo: "Altas registradas", valor: d.internacoes.length },
      { rotulo: "Títulos em aberto", valor: abertos, tom: abertos ? "atencao" : "", link: app.pode(["financeiro"]) ? "#/financeiro" : undefined }
    ]) + `<p class="mut">Total das contas fechadas: <b>${moeda(total)}</b></p>` + cartao(tabela({
      vazio: "Nenhuma alta registrada nesta unidade ainda. As altas dadas na aba Internados aparecem aqui.",
      colunas: [
        { rotulo: "Paciente", f: i => `<a href="${linkFicha(i.prontuario)}">${esc(i.paciente)}</a><span class="mut">internação ${esc(i.numero)} · ${esc(i.leito)}</span>` },
        { rotulo: "Período", f: i => `${br(i.entrada)} a ${br(i.alta)}<span class="mut">${num(i.conta ? i.conta.dias : i.dias)} diária(s)</span>` },
        { rotulo: "Título", f: i => i.tituloReceber
            ? `${esc(i.tituloReceber.numero)}<span class="mut">${esc(i.tituloReceber.cliente)} · vence ${br(i.tituloReceber.vencimento)}</span>` +
              (i.tituloReceber.saldo > 0 ? chip("em aberto", "atencao") : chip("recebido", "ok"))
            : esc(i.titulo) },
        { rotulo: "Conta", n: true, f: i => moeda(i.conta ? i.conta.total : 0) }
      ],
      linhas: d.internacoes
    }), { titulo: "Altas e contas fechadas" });
  });
}
