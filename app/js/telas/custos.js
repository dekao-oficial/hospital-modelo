/*
 * Custos: o consumo de materiais e medicamentos (SD3, TM 501 a 998, sem estorno) por centro de custo,
 * por material, entre as unidades do complexo (MC x ME) e a verba de materiais dos projetos de pesquisa.
 * No setor entram também a depreciação do mês dos bens do patrimônio e, para Financeiro e Gestão, o custo de pessoal
 * da folha do mês passado (custo da empresa: bruto + FGTS + INSS patronal).
 */
import { esc, br, num, pct, moeda, chip, kpis, tabela, barras, empilhadas, medidor, cartao, selecao, vazio, carregando, erroCaixa } from "../ui.js";
import { montarAbas, carregar } from "./comum.js";

const ABAS = [
  { id: "setor", rotulo: "Por setor" },
  { id: "material", rotulo: "Por material" },
  { id: "complexo", rotulo: "Complexo", papeis: ["financeiro"] },
  { id: "projetos", rotulo: "Projetos de pesquisa" }
];
const PERIODOS = [["7", "Últimos 7 dias"], ["30", "Últimos 30 dias"], ["90", "Últimos 90 dias"]];
const SERIES_TIPO = [{ id: "MC", rotulo: "Material de consumo" }, { id: "ME", rotulo: "Medicamento" }];

export async function render(el, app, sub) {
  const { ativa, corpo } = montarAbas(el, app, {
    id: "custos", titulo: "Custos", sub, abas: ABAS,
    lead: `Quanto <b>${esc(app.unidade.nome)}</b> consumiu de materiais e medicamentos (requisições e dispensações; transferência não é consumo).`
  });
  await ({ setor, material, complexo, projetos })[ativa](corpo, app);
}

// Filtro de período + área de resultado; chama desenhar(dias) agora e a cada troca
async function comPeriodo(el, desenhar) {
  el.innerHTML = `<div class="filtros">${selecao({ id: "dias", rotulo: "Período", opcoes: PERIODOS, valor: "30" })}</div><div class="r-custos"></div>`;
  const dias = el.querySelector("#dias"), alvo = el.querySelector(".r-custos");
  dias.addEventListener("change", () => desenhar(alvo, dias.value));
  await desenhar(alvo, dias.value);
}

// ---------- Por setor (centro de custo) + depreciação ----------
async function setor(el, app) {
  await comPeriodo(el, (alvo, dias) => carregar(alvo, app, `/api/hm/v1/custos?dias=${dias}&agrupar=cc`, c => {
    const dep = new Map(c.depreciacaoMensal.porCC.map(d => [d.chave, d]));
    const pes = new Map(c.pessoalMensal ? c.pessoalMensal.porCC.map(d => [d.chave, d]) : []);
    const ccs = [...new Set([...c.grupos.map(g => g.chave), ...dep.keys(), ...pes.keys()])];
    const linhas = ccs.map(cc => {
      const g = c.grupos.find(x => x.chave === cc), d = dep.get(cc), p = pes.get(cc);
      return { cc, descricao: (g && g.descricao) || (d && d.descricao) || (p && p.descricao) || cc, consumo: g ? g.valor : 0,
               depreciacao: d ? d.valor : 0, pessoal: p ? p.valor : 0, pessoas: p ? p.funcionarios : 0 };
    }).sort((a, b) => (b.pessoal + b.depreciacao) - (a.pessoal + a.depreciacao) || b.consumo - a.consumo);
    const maior = c.grupos[0];
    const pm = c.pessoalMensal;
    const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
    const mesPessoal = pm ? `${MESES[Number(pm.competencia.slice(5)) - 1]}/${pm.competencia.slice(0, 4)}` : "";
    alvo.innerHTML = kpis([
      { rotulo: `Consumo em ${c.dias} dias`, valor: c.total, formato: "moeda", detalhe: `${br(c.de)} a ${br(c.ate)}` },
      { rotulo: "Setor que mais consumiu", valor: maior ? maior.descricao : "–", detalhe: maior ? moeda(maior.valor) : "" },
      { rotulo: "Depreciação do mês", valor: c.depreciacaoMensal.total, formato: "moeda", detalhe: "bens do patrimônio", link: "#/patrimonio/bens" },
      ...(pm ? [{ rotulo: `Pessoal (${mesPessoal})`, valor: pm.total, formato: "moeda", link: "#/folha",
                  detalhe: pm.status === "fechada" ? "folha fechada" : "prévia: folha ainda aberta" }] : [])
    ]) + `<div class="grade" style="margin-top:14px">` +
      cartao(barras({ titulo: `Consumo por centro de custo (${c.dias} dias)`, formato: "moeda", vazio: "Nenhum consumo no período.",
        dados: c.grupos.map(g => ({ rotulo: g.descricao, valor: g.valor, detalhe: `CC ${g.chave} · ${num(g.linhas)} linha(s) da SD3` })) })) +
      cartao(tabela({
        vazio: "Nenhum consumo nem bem depreciando nesta unidade.",
        legenda: pm ? `Materiais do período; depreciação e pessoal (${mesPessoal}) de um mês. Períodos diferentes: não somar a primeira coluna com as outras.`
                    : "Materiais do período e depreciação de um mês, lado a lado (períodos diferentes: não somar)",
        colunas: [
          { rotulo: "Centro de custo", f: l => `${esc(l.descricao)}<span class="mut">${esc(l.cc)}</span>` },
          { rotulo: `Materiais (${c.dias} dias)`, n: true, f: l => moeda(l.consumo) },
          { rotulo: "Depreciação/mês", n: true, f: l => moeda(l.depreciacao) },
          ...(pm ? [{ rotulo: "Pessoal/mês", n: true, f: l => `${moeda(l.pessoal)}${l.pessoas ? `<span class="mut">${num(l.pessoas)} pessoa(s)</span>` : ""}` }] : [])
        ], linhas }), { titulo: "Custo do setor" }) + `</div>`;
  }));
}

// ---------- Por material (os 10 maiores) e por tipo ----------
let seqMaterial = 0;
async function material(el, app) {
  await comPeriodo(el, async (alvo, dias) => {
    const minha = ++seqMaterial;
    alvo.innerHTML = carregando();
    const [rp, rt] = await Promise.all([
      app.chamar("GET", `/api/hm/v1/custos?dias=${dias}&agrupar=produto`),
      app.chamar("GET", `/api/hm/v1/custos?dias=${dias}&agrupar=tipo`)
    ]);
    // trocou o período antes de chegar a resposta: a mais nova é que vale (como carregar() faz)
    if (minha !== seqMaterial) return;
    const falha = [rp, rt].find(r => r.status !== 200);
    if (falha) { alvo.innerHTML = erroCaixa(`Não foi possível carregar (HTTP ${falha.status || "sem resposta"})`, falha); return; }
    {
      const c = rp.corpo, tipos = rt.corpo.grupos, total = c.total;
      const top = c.grupos.slice(0, 10);
      alvo.innerHTML = kpis([
        { rotulo: `Consumo em ${c.dias} dias`, valor: total, formato: "moeda", detalhe: `${c.grupos.length} material(is) diferentes` },
        ...SERIES_TIPO.map(s => {
          const g = tipos.find(x => x.chave === s.id);
          const v = g ? g.valor : 0;
          return { rotulo: s.rotulo, valor: v, formato: "moeda", detalhe: total ? `${pct((v / total) * 100)} do total` : "" };
        })
      ]) + `<div class="grade" style="margin-top:14px">` +
        cartao(barras({ titulo: `Os ${top.length} materiais de maior custo (${c.dias} dias)`, formato: "moeda", vazio: "Nenhum consumo no período.",
          dados: top.map(g => ({ rotulo: g.descricao, valor: g.valor, detalhe: `${num(g.quantidade)} ${g.unidade} · ${g.tipo === "ME" ? "medicamento" : "material de consumo"}` })) })) +
        cartao(tabela({ vazio: "Nenhum consumo no período.", colunas: [
          { rotulo: "Material", f: g => `${esc(g.descricao)}<span class="mut">${esc(g.chave)} · ${g.tipo === "ME" ? "medicamento" : "material de consumo"}</span>` },
          { rotulo: "Qtd.", n: true, f: g => `${num(g.quantidade)} ${esc(g.unidade)}` },
          { rotulo: "Custo", n: true, f: g => moeda(g.valor) }], linhas: c.grupos }), { titulo: "Todos os materiais consumidos" }) + `</div>`;
    }
  });
}

// ---------- Complexo: cada unidade, MC x ME (2 séries = barras empilhadas) ----------
async function complexo(el, app) {
  await comPeriodo(el, (alvo, dias) => carregar(alvo, app, `/api/hm/v1/custos/complexo?dias=${dias}`, c => {
    const maior = [...c.unidades].sort((a, b) => b.total - a.total)[0];
    alvo.innerHTML = kpis([
      { rotulo: `Consumo do complexo (${c.dias} dias)`, valor: c.total, formato: "moeda" },
      { rotulo: "Unidade que mais consumiu", valor: maior ? maior.sigla : "–", detalhe: maior ? `${maior.nome} · ${moeda(maior.total)}` : "" }
    ]) + cartao(empilhadas({
      titulo: `Consumo por unidade: material de consumo e medicamento (${c.dias} dias)`, series: SERIES_TIPO, formato: "moeda",
      categorias: c.unidades.map(u => ({ rotulo: u.sigla, valores: { MC: u.MC, ME: u.ME } }))
    }) + `<p class="mut">${c.unidades.map(u => `${esc(u.sigla)} = ${esc(u.nome)}`).join(" · ")}</p>`);
  }));
}

// ---------- Projetos de pesquisa: verba de materiais x consumo ----------
const TOM_STATUS = { ativo: "ok", suspenso: "atencao", encerrado: "" };

async function projetos(el, app) {
  el.innerHTML = `<div id="r-prj"></div>`;
  const alvo = el.querySelector("#r-prj");
  await carregar(alvo, app, "/api/hm/v1/custos/projetos", d => {
    if (!d.projetos.length) {
      alvo.innerHTML = vazio("Esta unidade não tem projetos de pesquisa. Os projetos ficam na faculdade (FMCS, unidade 04).");
      return;
    }
    alvo.innerHTML = kpis([
      { rotulo: "Verba de materiais", valor: d.totais.orcamento, formato: "moeda", detalhe: `${d.projetos.length} projeto(s)` },
      { rotulo: "Consumido", valor: d.totais.consumo, formato: "moeda",
        detalhe: d.totais.orcamento ? `${pct((d.totais.consumo / d.totais.orcamento) * 100)} da verba` : "" }
    ]) + `<div class="grade" style="margin-top:14px">` + d.projetos.map(p => cartao(
      `<p class="mut">${esc(p.coordenador)} · ${esc(p.financiador)}<br>${br(p.inicio)} a ${br(p.fim)} · CC ${esc(p.centroCusto)} ${chip(p.status, TOM_STATUS[p.status] || "")}</p>` +
      medidor({ rotulo: "Verba de materiais usada", valor: p.consumo, total: p.orcamento }) +
      `<p class="mut">Saldo da verba: <b>${moeda(p.saldo)}</b></p>`,
      { titulo: `${p.codigo} · ${p.titulo}`, tom: p.pctUsado >= 100 ? "critico" : p.pctUsado >= 85 ? "atencao" : "" })).join("") + `</div>`;
  });
}
