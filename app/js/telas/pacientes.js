/*
 * Pacientes: cadastro único do complexo (o mesmo prontuário vale nos três hospitais).
 * Abas: busca (nome ou prontuário), ficha (#/pacientes/ficha/<prontuário>) e cadastro.
 * A ficha junta o que os outros módulos gravam para o paciente: internações, materiais e
 * medicamentos (SD3 com o prontuário) e cirurgias.
 */
import { esc, br, num, moeda, chip, kpis, tabela, cartao, campo, selecao, botao, lerFormulario, vazio } from "../ui.js";
import { montarAbas, carregar, mostrarResultado, comBotao, deuCerto } from "./comum.js";

const ABAS = [
  { id: "busca", rotulo: "Buscar" },
  { id: "ficha", rotulo: "Ficha" },
  { id: "novo", rotulo: "Cadastrar", papeis: ["assistencial"] }
];
const SEXO = { F: "Feminino", M: "Masculino" };
const TM = { "501": "Requisição", "502": "Dispensação" };

// Recém-nascido aparece em dias (a API manda idadeDias quando a idade é 0 ano)
export const textoIdade = p => (p.idade > 0 ? `${p.idade} ano${p.idade > 1 ? "s" : ""}` : `${num(p.idadeDias || 0)} dia(s)`);
const decodificar = s => { try { return decodeURIComponent(s); } catch { return s; } };
const linkFicha = pront => `#/pacientes/ficha/${encodeURIComponent(pront)}`;
const alergiasChips = lista => (lista && lista.length ? lista.map(a => chip(`alergia: ${a}`, "atencao")).join(" ") : "");

export async function render(el, app, sub) {
  const { ativa, corpo } = montarAbas(el, app, {
    id: "pacientes", titulo: "Pacientes", sub, abas: ABAS,
    lead: "Cadastro único do <b>complexo</b>: o mesmo prontuário vale nos três hospitais. A ficha mostra internações, materiais, medicamentos e cirurgias."
  });
  const resto = (sub || "").split("/").slice(1).map(decodificar);
  await ({ busca, ficha, novo })[ativa](corpo, app, resto);
}

// ---------- Busca ----------
async function busca(el, app) {
  el.innerHTML = `<form class="filtros" id="f-bp" role="search">
    ${campo({ id: "busca", rotulo: "Nome ou prontuário", placeholder: "Ex.: Almeida ou 12", autocomplete: "off", maxlength: "60" })}
    ${botao("Buscar", { tipo: "submit", classe: "sec" })}</form><div id="r-bp"></div>`;
  const f = el.querySelector("#f-bp"), alvo = el.querySelector("#r-bp");
  const consultar = () => {
    const q = f.busca.value.trim();
    return carregar(alvo, app, `/api/hm/v1/pacientes${q ? "?busca=" + encodeURIComponent(q) : ""}`, d => {
      const internados = d.pacientes.filter(p => p.internacao).length;
      alvo.innerHTML = tabela({
        vazio: q ? `Nenhum paciente encontrado para "${q}".` : "Nenhum paciente cadastrado.",
        legenda: `${d.total} paciente(s)${d.total > d.pacientes.length ? ` (mostrando ${d.pacientes.length})` : ""} · ${internados} internado(s) agora`,
        colunas: [
          { rotulo: "Paciente", f: p => `<a href="${linkFicha(p.prontuario)}"><b>${esc(p.nome)}</b></a><span class="mut">pront. ${esc(p.prontuario)}</span>${p.alergias.length ? alergiasChips(p.alergias) : ""}` },
          { rotulo: "Idade", f: p => `${textoIdade(p)}<span class="mut">${esc(SEXO[p.sexo] || p.sexo)}</span>` },
          { rotulo: "Convênio", f: p => esc(p.convenio) },
          { rotulo: "Situação", f: p => p.internacao
              ? `${chip(`internado · ${p.internacao.sigla} ${p.internacao.leito}`, "info")}<span class="mut">${num(p.internacao.dias)} dia(s), desde ${br(p.internacao.entrada)}</span>`
              : `<span class="mut">sem internação</span>` }
        ],
        linhas: d.pacientes
      });
    });
  };
  f.addEventListener("submit", e => { e.preventDefault(); consultar(); });
  await consultar();
}

// ---------- Ficha ----------
async function ficha(el, app, [pront = ""]) {
  el.innerHTML = `<form class="filtros" id="f-fi">
    ${campo({ id: "pront", rotulo: "Prontuário", valor: pront, placeholder: "000001", inputmode: "numeric", maxlength: "6", autocomplete: "off" })}
    ${botao("Abrir ficha", { tipo: "submit", classe: "sec" })}</form><div id="r-fi"></div>`;
  const f = el.querySelector("#f-fi"), alvo = el.querySelector("#r-fi");
  f.addEventListener("submit", e => {
    e.preventDefault();
    const v = f.pront.value.trim();
    if (v) app.navegar(linkFicha(/^\d+$/.test(v) ? v.padStart(6, "0") : v));
  });
  if (!pront) { alvo.innerHTML = vazio("Digite o prontuário ou escolha o paciente na aba Buscar."); return; }

  await carregar(alvo, app, `/api/hm/v1/pacientes/${encodeURIComponent(pront)}`, d => {
    const p = d.paciente;
    const atual = p.internacao;
    const escreve = app.pode(["assistencial"]);
    const acoes = [];
    // Leitos é das telas de Assistencial e Financeiro (registro.js): a Farmácia cairia em "não acessa esta tela"
    if (atual && atual.filial === app.filial && app.pode(["assistencial", "financeiro"]))
      acoes.push(`<a class="go" href="#/leitos/internados">${escreve ? "Ver internação (transferir ou dar alta)" : "Ver internação"}</a>`);
    if (!atual && escreve && app.unidade.tipo === "hospital") acoes.push(`<a class="go" href="#/leitos/internar/paciente/${encodeURIComponent(p.prontuario)}">Internar nesta unidade</a>`);

    const dados = cartao(
      `<p class="mut">Prontuário <b>${esc(p.prontuario)}</b> · ${esc(SEXO[p.sexo] || p.sexo)} · nascimento ${br(p.nascimento)} (${textoIdade(p)})</p>` +
      `<p>Convênio: <b>${esc(p.convenio)}</b></p>` +
      `<p>${p.alergias.length ? alergiasChips(p.alergias) : chip("sem alergia registrada", "ok")}</p>` +
      (atual ? `<p>${chip(`internado em ${atual.sigla}`, "info")} leito <b>${esc(atual.leito)}</b> ${esc(atual.tipo)} · internação ${esc(atual.numero)} · ${num(atual.dias)} dia(s), desde ${br(atual.entrada)}</p>`
             : `<p class="mut">Não está internado agora.</p>`) +
      (acoes.length ? `<div class="acoes">${acoes.join("")}</div>` : ""),
      { titulo: p.nome });

    const diasTotal = d.internacoes.reduce((s, i) => s + (i.status === "alta" && i.conta ? i.conta.dias : i.dias), 0);
    const numeros = kpis([
      { rotulo: "Internações no complexo", valor: d.internacoes.length },
      { rotulo: "Dias internado", valor: diasTotal },
      { rotulo: "Materiais e medicamentos", valor: d.valorConsumo, formato: "moeda", detalhe: "custo, todas as unidades" },
      { rotulo: "Cirurgias", valor: d.cirurgias.length }
    ]);

    const internacoes = cartao(tabela({
      vazio: "Nenhuma internação registrada.",
      colunas: [
        { rotulo: "Internação", f: i => `<b>${esc(i.numero)}</b><span class="mut">${esc(i.sigla)} · ${esc(i.tipoLeito)} ${esc(i.leito)}</span>` },
        { rotulo: "Período", f: i => `${br(i.entrada)} a ${i.alta ? br(i.alta) : "hoje"}<span class="mut">${esc(i.motivo)} · ${esc(i.medico)}</span>` },
        { rotulo: "Situação", f: i => i.status === "internado" ? chip(`internado · ${i.dias} dia(s)`, "info") : chip(`alta em ${br(i.alta)}`, "ok") },
        { rotulo: "Conta", n: true, f: i => i.status === "internado"
            ? `${moeda(i.contaParcial)}<span class="mut">parcial</span>`
            : `${moeda(i.conta ? i.conta.total : 0)}<span class="mut">título ${esc(i.titulo)}</span>` }
      ],
      linhas: d.internacoes
    }), { titulo: "Internações" });

    const consumo = cartao(tabela({
      vazio: "Nenhum material ou medicamento lançado para este paciente.",
      legenda: d.consumo.length ? `${d.consumo.length} linha(s) da SD3 com o prontuário` : "",
      colunas: [
        { rotulo: "Data", f: c => `${br(c.emissao)}<span class="mut">${esc(c.sigla)} · doc. ${esc(c.doc)}</span>` },
        { rotulo: "Material", f: c => `${esc(c.descricao)}<span class="mut">${esc(c.produto)}${c.lote ? " · lote " + esc(c.lote) : ""}</span>` },
        { rotulo: "Origem", f: c => `${esc(TM[c.tm] || "TM " + c.tm)}${c.estorno ? " " + chip("estornado", "atencao") : ""}<span class="mut">${esc(c.origem)}${c.descricaoCC ? " · " + esc(c.descricaoCC) : ""}</span>` },
        { rotulo: "Qtd.", n: true, f: c => `${num(c.quantidade)} ${esc(c.unidade)}` },
        { rotulo: "Custo", n: true, f: c => moeda(c.custo) }
      ],
      linhas: d.consumo
    }), { titulo: "Materiais e medicamentos" });

    // Cirurgias são do módulo centro cirúrgico: mostra o que vier, sem supor todos os campos
    const campoDe = (c, ...nomes) => { for (const n of nomes) if (c[n] !== undefined && c[n] !== "") return c[n]; return ""; };
    const cirurgias = cartao(tabela({
      vazio: "Nenhuma cirurgia registrada para este paciente.",
      colunas: [
        { rotulo: "Cirurgia", f: c => `<b>${esc(campoDe(c, "numero", "codigo", "id"))}</b><span class="mut">${esc(campoDe(c, "procedimento", "descricao", "tipo"))}</span>` +
            (campoDe(c, "cirurgiao", "medico") ? `<span class="mut">${esc(campoDe(c, "cirurgiao", "medico"))}</span>` : "") },
        { rotulo: "Data", f: c => `${br(campoDe(c, "data", "dataPrevista", "agendada"))}${c.filial && app.cad.filiais[c.filial] ? `<span class="mut">${esc(app.cad.filiais[c.filial].sigla)}</span>` : ""}` },
        { rotulo: "Situação", f: c => esc(campoDe(c, "status", "situacao")) }
      ],
      linhas: d.cirurgias
    }), { titulo: "Cirurgias" });

    alvo.innerHTML = dados + numeros + `<div class="grade" style="margin-top:14px">${internacoes}${cirurgias}</div>` + consumo;
  }, "Não foi possível abrir a ficha");
}

// ---------- Cadastro ----------
async function novo(el, app) {
  // Sem a lista de convênios o cadastro não tem como ser preenchido: mostra o erro em vez de um select vazio
  const dc = await carregar(el, app, "/api/hm/v1/convenios", () => {}, "Não foi possível carregar os convênios");
  if (!dc) return;
  const convenios = dc.convenios.map(c => [c.nome, `${c.nome} (conta vence em ${c.prazoDias} dias)`]);
  el.innerHTML = `<form class="card" id="f-pac" novalidate>
    <p class="mut">Um prontuário para o complexo inteiro. A API recusa o mesmo nome com a mesma data de nascimento (paciente já cadastrado).</p>
    ${campo({ id: "nome", rotulo: "Nome completo", maxlength: "60", autocomplete: "off", placeholder: "Nome e sobrenome" })}
    <div class="linha">
      ${campo({ id: "nascimento", rotulo: "Data de nascimento", tipo: "date", max: app.hoje })}
      ${selecao({ id: "sexo", rotulo: "Sexo", opcoes: Object.entries(SEXO), vazio: "Escolha…" })}
    </div>
    ${selecao({ id: "convenio", rotulo: "Convênio", opcoes: convenios, vazio: "Escolha…" })}
    ${campo({ id: "alergias", rotulo: "Alergias", placeholder: "Ex.: Dipirona, Látex", ajuda: "Separe por vírgula. Deixe em branco se não houver." })}
    <div class="acoes">${botao("Cadastrar paciente", { tipo: "submit" })}</div></form><div id="r-pac"></div>`;
  const f = el.querySelector("#f-pac"), alvo = el.querySelector("#r-pac");
  f.addEventListener("submit", e => {
    e.preventDefault();
    comBotao(f.querySelector("[type=submit]"), async () => {
      const v = lerFormulario(f);
      const corpo = { nome: v.nome, nascimento: v.nascimento, sexo: v.sexo, convenio: v.convenio,
                      alergias: v.alergias.split(",").map(a => a.trim()).filter(Boolean) };
      const caminho = "/api/hm/v1/pacientes";
      const r = await app.chamar("POST", caminho, corpo);
      mostrarResultado(alvo, { metodo: "POST", caminho, corpo, r, titulo: `Prontuário ${r.corpo.prontuario || ""}`,
        sucesso: c => `<p><b>${esc(c.paciente.nome)}</b> · ${textoIdade(c.paciente)} · ${esc(c.paciente.convenio)}</p>` +
          `<div class="acoes"><a class="go" href="${linkFicha(c.prontuario)}">Abrir ficha</a>` +
          (app.unidade.tipo === "hospital" ? `<a href="#/leitos/internar/paciente/${encodeURIComponent(c.prontuario)}">Internar agora</a>` : "") + `</div>` });
      if (deuCerto(r)) { app.toast(`Paciente cadastrado: prontuário ${r.corpo.prontuario}`); f.reset(); }
      if (r.status === 409 && r.corpo.prontuario)
        alvo.querySelector(".card").insertAdjacentHTML("beforeend", `<div class="acoes"><a class="go" href="${linkFicha(r.corpo.prontuario)}">Abrir a ficha do prontuário ${esc(r.corpo.prontuario)}</a></div>`);
    });
  });
}
