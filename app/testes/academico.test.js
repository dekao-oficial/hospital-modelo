// Acadêmico: cursos, matrícula, estágios (limite do setor, sobreposição, U_HMVLDCC por hospital, nota),
// mensalidades (bolsa, SE1, 409/422), projetos de pesquisa (consumo = SD3, situação), alertas, perfis e transação.
import { test } from "node:test";
import assert from "node:assert/strict";
import { sistema, HOJE } from "./ajuda.js";
import { consumoProjeto, limiteSetor } from "../js/dominios/academico.js";
import { validaCC } from "../js/dominios/cadastros.js";
import { somaDias, somaMeses } from "../js/nucleo/datas.js";

const API = "/api/hm/v1";
const FAC = { filial: "04", papel: "academico" };
const ACAD = { papel: "academico" };
const sobrepoe = (a, b) => a.inicio <= b.fim && b.inicio <= a.fim;
const porNome = (E, nome) => E.alunos.find(a => a.nome === nome);
// Alunos ativos sem nenhum estágio (livres para agendar)
const livres = E => E.alunos.filter(a => a.situacao === "ativo" && !E.estagios.some(e => e.ra === a.ra));
const novoEstagio = (ra, extra = {}) => ({ ra, filial: "01", setor: "140101", preceptor: "Dra. Teste Exemplo",
                                          inicio: HOJE, fim: somaDias(HOJE, 30), ...extra });

test("semente: cursos, ~40 alunos, estagios dentro das regras e so o mes anterior de mensalidade", () => {
  const { E } = sistema();
  assert.deepEqual([...new Set(E.cursos.map(c => c.tipo))].sort(), ["graduacao", "pos", "residencia"]);
  assert.ok(E.alunos.length >= 35 && E.alunos.length <= 45, `${E.alunos.length} alunos`);
  assert.equal(new Set(E.alunos.map(a => a.ra)).size, E.alunos.length);
  for (const e of E.estagios) {
    assert.ok(["01", "02", "03"].includes(e.filial), e.numero);
    assert.equal(validaCC(E, e.filial, e.setor), "", `${e.numero} ${e.filial}/${e.setor}`);
    assert.ok(!E.estagios.some(x => x !== e && x.ra === e.ra && sobrepoe(x, e)), `aluno com dois estagios: ${e.numero}`);
    const noSetor = E.estagios.filter(x => x.filial === e.filial && x.setor === e.setor && x.inicio <= e.inicio && e.inicio <= x.fim);
    assert.ok(noSetor.length <= limiteSetor(E, e.filial, e.setor), `setor ${e.filial}/${e.setor} acima do limite`);
  }
  assert.ok(E.estagios.some(e => e.status === "andamento" && e.nota === null && e.fim <= somaDias(HOJE, 7)));
  const anterior = somaMeses(HOJE, -1).slice(0, 7);
  assert.ok(E.se1.some(t => t.origem === `MENS ${anterior}` && t.filial === "04"));
  assert.ok(!E.se1.some(t => t.origem === `MENS ${HOJE.slice(0, 7)}`));
  // Determinística: o mesmo dia gera os mesmos dados
  const outro = sistema().E;
  assert.equal(JSON.stringify([outro.alunos, outro.estagios, outro.cursos]), JSON.stringify([E.alunos, E.estagios, E.cursos]));
});

test("estagio: UTI lotada (3 ao mesmo tempo) = 409; vaga abre quando um termina; outros setores aceitam 4", () => {
  const { E, chamar } = sistema();
  const [a1, a2, a3, a4, a5] = livres(E);
  assert.equal(limiteSetor(E, "01", "120101"), 3);
  assert.equal(limiteSetor(E, "02", "220101"), 3);
  assert.equal(limiteSetor(E, "02", "240101"), 4);
  const uti = novoEstagio(a1.ra, { setor: "120101" });
  const cheio = chamar("POST", `${API}/estagios`, uti, ACAD);
  assert.equal(cheio.status, 409, JSON.stringify(cheio.corpo));
  assert.equal(cheio.corpo.limite, 3);
  // Um dos três da UTI termina em 6 dias: a partir do dia 7 cabe mais um
  const depois = chamar("POST", `${API}/estagios`, { ...uti, inicio: somaDias(HOJE, 7) }, ACAD);
  assert.equal(depois.status, 201, JSON.stringify(depois.corpo));
  assert.equal(depois.corpo.estagio.status, "planejado");
  // Alojamento conjunto (02/240101) tem 1 hoje: entram mais 3, o quinto não
  const ac = ra => novoEstagio(ra, { filial: "02", setor: "240101" });
  for (const a of [a2, a3, a4]) assert.equal(chamar("POST", `${API}/estagios`, ac(a.ra), ACAD).status, 201);
  const quinto = chamar("POST", `${API}/estagios`, ac(a5.ra), ACAD);
  assert.equal(quinto.status, 409);
  assert.match(quinto.corpo.erro, /lotado/);
});

test("estagio: o mesmo aluno nao faz dois ao mesmo tempo (409) e o setor tem de existir NAQUELE hospital (422)", () => {
  const { E, chamar } = sistema();
  const ana = porNome(E, "Ana Clara Toledo");
  const choque = chamar("POST", `${API}/estagios`, novoEstagio(ana.ra, { filial: "03", setor: "320101", inicio: somaDias(HOJE, 2) }), ACAD);
  assert.equal(choque.status, 409);
  assert.ok(choque.corpo.estagio);
  const ra = livres(E)[0].ra;
  const tenta = extra => chamar("POST", `${API}/estagios`, novoEstagio(ra, extra), ACAD);
  assert.match(tenta({ filial: "01", setor: "220101" }).corpo.erro, /nao existe/); // UTI neonatal é do 02, não do 01
  assert.equal(tenta({ filial: "01", setor: "220101" }).status, 422);
  assert.equal(tenta({ filial: "01", setor: "110000" }).status, 422); // sintético
  assert.equal(tenta({ filial: "01", setor: "110401" }).status, 422); // bloqueado
  assert.equal(tenta({ filial: "04", setor: "410101" }).status, 422); // faculdade não é hospital
  assert.equal(tenta({ fim: HOJE }).status, 422);                    // fim tem de ser depois do início
  assert.equal(tenta({ inicio: somaDias(HOJE, -40), fim: somaDias(HOJE, -1) }).status, 422); // já terminou
  assert.equal(tenta({ inicio: "2026-02-30" }).status, 400);
  assert.equal(tenta({ preceptor: undefined }).status, 400);
  assert.equal(chamar("POST", `${API}/estagios`, novoEstagio(porNome(E, "Larissa Pimentel Duarte").ra), ACAD).status, 422); // trancada
  assert.equal(chamar("POST", `${API}/estagios`, novoEstagio(porNome(E, "Úrsula Dantas Peixoto").ra), ACAD).status, 422);   // formada
  assert.equal(chamar("POST", `${API}/estagios`, novoEstagio("99999999"), ACAD).status, 422);
  // Sem filial no corpo, vale o hospital de onde se chama
  const r = chamar("POST", `${API}/estagios`, { ...novoEstagio(ra, { setor: "230101" }), filial: undefined }, { papel: "academico", filial: "02" });
  assert.equal(r.status, 201, JSON.stringify(r.corpo));
  assert.equal(r.corpo.estagio.filial, "02");
});

test("GET /estagios: no hospital, so os estagiarios dele; na faculdade, todos; filtro por status", () => {
  const { E, chamar } = sistema();
  const h2 = chamar("GET", `${API}/estagios`, undefined, { papel: "assistencial", filial: "02" });
  assert.equal(h2.status, 200);
  assert.equal(h2.corpo.escopo, "hospital");
  assert.ok(h2.corpo.estagios.length > 0 && h2.corpo.estagios.every(e => e.filial === "02"));
  assert.equal(h2.corpo.estagios.length, E.estagios.filter(e => e.filial === "02").length);
  assert.ok(h2.corpo.ocupacao.every(o => o.filial === "02"));
  const todos = chamar("GET", `${API}/estagios`, undefined, FAC).corpo;
  assert.equal(todos.escopo, "complexo");
  assert.equal(todos.estagios.length, E.estagios.length);
  assert.deepEqual([...new Set(todos.ocupacao.map(o => o.filial))], ["01", "02", "03"]);
  const uti = todos.ocupacao.find(o => o.filial === "01" && o.setor === "120101");
  assert.deepEqual([uti.emCampo, uti.limite], [3, 3]);
  const planejados = chamar("GET", `${API}/estagios?status=planejado`, undefined, FAC).corpo.estagios;
  assert.ok(planejados.length > 0 && planejados.every(e => e.status === "planejado" && e.inicio > HOJE));
  assert.equal(chamar("GET", `${API}/estagios?status=xyz`, undefined, FAC).status, 400);
});

test("avaliacao: so a partir de 7 dias do fim (409 antes), nota de 0 a 10, uma vez so", () => {
  const { E, chamar } = sistema();
  const nota = (e, n) => chamar("POST", `${API}/estagios/${e.numero}/avaliacao`, { nota: n }, ACAD);
  const longe = E.estagios.find(e => e.nota === null && e.inicio <= HOJE && e.fim > somaDias(HOJE, 7));
  assert.equal(nota(longe, 8).status, 409);
  const perto = E.estagios.find(e => e.nota === null && e.inicio <= HOJE && e.fim >= HOJE && e.fim <= somaDias(HOJE, 7));
  assert.equal(nota(perto, 11).status, 422);
  assert.equal(chamar("POST", `${API}/estagios/${perto.numero}/avaliacao`, { nota: "9" }, ACAD).status, 400);
  const r = nota(perto, 9.5);
  assert.equal(r.status, 200, JSON.stringify(r.corpo));
  assert.equal(r.corpo.estagio.status, "concluido");
  assert.equal(E.estagios.find(e => e.numero === perto.numero).nota, 9.5);
  assert.equal(nota(perto, 7).status, 409); // já avaliado
  const planejado = E.estagios.find(e => e.inicio > HOJE);
  assert.equal(nota(planejado, 7).status, 409);
  const terminouSemNota = E.estagios.find(e => e.nota === null && e.fim < HOJE);
  assert.equal(nota(terminouSemNota, 6).status, 200);
  assert.equal(chamar("POST", `${API}/estagios/999999/avaliacao`, { nota: 5 }, ACAD).status, 404);
});

test("mensalidades: valor com bolsa, residente e bolsa integral fora, SE1 criada, 409 na repeticao, 422 fora da 04", () => {
  const { E, chamar } = sistema();
  const comp = HOJE.slice(0, 7);
  assert.equal(chamar("POST", `${API}/mensalidades/gerar`, { competencia: comp }, ACAD).status, 422); // unidade 01
  assert.equal(chamar("POST", `${API}/mensalidades/gerar`, { competencia: "2026-13" }, FAC).status, 400);
  assert.equal(chamar("POST", `${API}/mensalidades/gerar`, { competencia: somaMeses(HOJE, 2).slice(0, 7) }, FAC).status, 422);
  assert.equal(chamar("POST", `${API}/mensalidades/gerar`, { competencia: somaMeses(HOJE, -1).slice(0, 7) }, FAC).status, 409); // semente
  const antes = E.se1.length;
  const r = chamar("POST", `${API}/mensalidades/gerar`, { competencia: comp }, FAC);
  assert.equal(r.status, 201, JSON.stringify(r.corpo));
  const novos = E.se1.filter(t => t.origem === `MENS ${comp}`);
  assert.equal(E.se1.length, antes + r.corpo.quantidade);
  assert.equal(novos.length, r.corpo.quantidade);
  assert.ok(novos.every(t => t.filial === "04" && t.vencimento === `${comp}-10` && t.emissao === HOJE && t.saldo === t.valor));
  assert.equal(r.corpo.total, Math.round(novos.reduce((s, t) => s + t.valor, 0) * 100) / 100);
  // Bolsa de 50% em Medicina = metade da mensalidade
  const med = E.cursos.find(c => c.codigo === "MED");
  const bruno = porNome(E, "Bruno Valadares Paiva");
  assert.equal(bruno.bolsa, 50);
  assert.equal(novos.find(t => t.ra === bruno.ra).valor, med.mensalidade / 2);
  assert.equal(novos.find(t => t.ra === bruno.ra).cliente, bruno.nome);
  // Ninguém de residência, nenhum aluno não ativo e nenhuma bolsa integral (título de valor zero não existe)
  const paga = new Set(novos.map(t => t.ra));
  for (const a of E.alunos) {
    const c = E.cursos.find(x => x.codigo === a.curso);
    const deve = a.situacao === "ativo" && c.tipo !== "residencia" && a.bolsa < 100;
    assert.equal(paga.has(a.ra), deve, `${a.ra} ${a.curso} ${a.situacao} bolsa ${a.bolsa}`);
  }
  assert.ok(r.corpo.isentos.length > 0);
  // De novo = 409 e nada a mais na SE1
  const dup = chamar("POST", `${API}/mensalidades/gerar`, { competencia: comp }, FAC);
  assert.equal(dup.status, 409);
  assert.equal(E.se1.filter(t => t.origem === `MENS ${comp}`).length, novos.length);
  // Leitura pela origem
  const g = chamar("GET", `${API}/mensalidades?competencia=${comp}`, undefined, { filial: "04", papel: "financeiro" }).corpo;
  assert.equal(g.gerada, true);
  assert.equal(g.titulos.length, novos.length);
  assert.equal(chamar("GET", `${API}/mensalidades?competencia=abc`, undefined, FAC).status, 400);
  // O financeiro também pode gerar
  assert.equal(chamar("POST", `${API}/mensalidades/gerar`, { competencia: somaMeses(HOJE, 1).slice(0, 7) }, { filial: "04", papel: "financeiro" }).status, 201);
});

test("matricula: curso existe, tem vaga (409 quando lota), periodo e bolsa conferidos", () => {
  const { E, chamar } = sistema();
  const r = chamar("POST", `${API}/alunos`, { nome: "Teodoro Exemplo Ficticio", curso: "MED", bolsa: 50 }, FAC);
  assert.equal(r.status, 201, JSON.stringify(r.corpo));
  assert.match(r.corpo.ra, /^2026\d{4}$/);
  assert.equal(r.corpo.aluno.mensalidade, E.cursos.find(c => c.codigo === "MED").mensalidade / 2);
  assert.equal(chamar("POST", `${API}/alunos`, { nome: "Teodoro Exemplo Ficticio", curso: "MED" }, FAC).status, 409); // mesmo nome
  assert.equal(chamar("POST", `${API}/alunos`, { nome: "Outro Aluno", curso: "MED" }, ACAD).status, 422); // hospital 01: matricula e da 04
  assert.equal(chamar("POST", `${API}/alunos`, { nome: "Outro Aluno", curso: "XYZ" }, FAC).status, 422);
  assert.equal(chamar("POST", `${API}/alunos`, { nome: "Outro Aluno", curso: "MED", bolsa: 150 }, FAC).status, 422);
  assert.equal(chamar("POST", `${API}/alunos`, { nome: "Outro Aluno", curso: "MED", periodo: 13 }, FAC).status, 422);
  assert.equal(chamar("POST", `${API}/alunos`, { nome: "Outro Aluno", curso: "RCM", bolsa: 10 }, FAC).status, 422);
  assert.equal(chamar("POST", `${API}/alunos`, { nome: "Ana", curso: "MED" }, FAC).status, 422);
  assert.equal(chamar("POST", `${API}/alunos`, { nome: "Outro Aluno", curso: "MED", periodo: "2" }, FAC).status, 400);
  // Residência em GO está lotada na semente
  const rgo = chamar("POST", `${API}/alunos`, { nome: "Outro Aluno", curso: "RGO" }, FAC);
  assert.equal(rgo.status, 409);
  assert.match(rgo.corpo.erro, /sem vagas/);
  // Enche Medicina até a última vaga
  const med = chamar("GET", `${API}/cursos`).corpo.cursos.find(c => c.codigo === "MED");
  for (let i = 0; i < med.livres; i++)
    assert.equal(chamar("POST", `${API}/alunos`, { nome: `Aluno Teste ${i}`, curso: "MED" }, FAC).status, 201);
  assert.equal(chamar("POST", `${API}/alunos`, { nome: "Aluno Sobrando", curso: "MED" }, FAC).status, 409);
  // Busca sem acento e por curso
  const busca = chamar("GET", `${API}/alunos?busca=otavio`, undefined, FAC).corpo.alunos;
  assert.ok(busca.some(a => a.nome === "Otávio Freire Nascimento"));
  assert.ok(chamar("GET", `${API}/alunos?curso=ENF`, undefined, FAC).corpo.alunos.every(a => a.curso === "ENF"));
  assert.equal(chamar("GET", `${API}/alunos?curso=XYZ`, undefined, FAC).status, 404);
});

test("situacao do aluno: quem tem estagio aberto nao tranca; formado so no ultimo periodo e nao volta", () => {
  const { E, chamar } = sistema();
  const situacao = (a, s) => chamar("POST", `${API}/alunos/${a.ra}/situacao`, { situacao: s }, FAC);
  const bruno = porNome(E, "Bruno Valadares Paiva");
  assert.equal(situacao(bruno, "trancado").status, 409);
  const henrique = porNome(E, "Henrique Lobo Carvalhal");
  assert.equal(situacao(henrique, "trancado").status, 200);
  assert.equal(situacao(henrique, "trancado").status, 409);
  assert.equal(situacao(henrique, "formado").status, 409); // trancado: reativa antes
  assert.equal(situacao(henrique, "ativo").status, 200);
  assert.equal(situacao(henrique, "formado").status, 422); // periodo 7 de 12
  assert.equal(situacao(porNome(E, "Úrsula Dantas Peixoto"), "ativo").status, 409);
  const melissa = porNome(E, "Melissa Couto Andrade"); // último período da residência, sem estágio
  assert.equal(situacao(melissa, "formado").status, 200);
  assert.equal(chamar("POST", `${API}/alunos/00000000/situacao`, { situacao: "ativo" }, FAC).status, 404);
  assert.equal(situacao(henrique, "sumido").status, 400);
  assert.equal(chamar("POST", `${API}/alunos/${henrique.ra}/situacao`, { situacao: "trancado" }, ACAD).status, 422); // hospital 01
});

test("projetos: consumo = soma da SD3 do projeto; detalhe por material e movimentos", () => {
  const { E, chamar } = sistema();
  const soma = cod => Math.round(E.sd3.filter(l => l.projeto === cod && !l.estorno && l.tm >= "501" && l.tm <= "998")
    .reduce((s, l) => s + l.custo, 0) * 100) / 100;
  const lista = chamar("GET", `${API}/projetos`, undefined, { papel: "financeiro" });
  assert.equal(lista.status, 200);
  for (const p of lista.corpo.projetos) {
    assert.equal(p.consumo, soma(p.codigo), p.codigo);
    assert.equal(p.usadoPct, Math.round(p.consumo / p.orcamento * 10000) / 100, p.codigo);
  }
  const prj2 = lista.corpo.projetos.find(p => p.codigo === "PRJ002");
  assert.ok(prj2.usadoPct >= 85 && prj2.usadoPct < 100 && prj2.situacaoVerba === "atencao");
  const d = chamar("GET", `${API}/projetos/PRJ001`, undefined, FAC).corpo;
  assert.ok(d.consumo > 0);
  assert.equal(d.consumo, consumoProjeto(E, "PRJ001"));
  assert.equal(Math.round(d.porProduto.reduce((s, x) => s + x.custo, 0) * 100) / 100, d.consumo);
  assert.equal(Math.round(d.movimentos.reduce((s, x) => s + x.custo, 0) * 100) / 100, d.consumo);
  assert.equal(chamar("GET", `${API}/projetos/PRJ999`, undefined, FAC).status, 404);
  // Requisição avulsa com o projeto (estoque) aumenta o consumo
  const av = chamar("POST", `${API}/requisicoes-avulsas`, { centroCusto: "440101", projeto: "PRJ001", itens: [{ produto: "MAT000107", quantidade: 10 }] }, FAC);
  assert.equal(av.status, 201, JSON.stringify(av.corpo));
  assert.equal(consumoProjeto(E, "PRJ001"), Math.round((d.consumo + 10 * E.produtos.MAT000107.custo) * 100) / 100);
});

test("projetos: suspender, reativar, encerrar; encerrado nao volta; estoque so aceita projeto ativo", () => {
  const { chamar } = sistema();
  const sit = (cod, status) => chamar("POST", `${API}/projetos/${cod}/situacao`, { status }, FAC);
  const req = () => chamar("POST", `${API}/requisicoes-avulsas`, { centroCusto: "440101", projeto: "PRJ001", itens: [{ produto: "MAT000107", quantidade: 1 }] }, FAC);
  assert.equal(chamar("POST", `${API}/projetos/PRJ001/situacao`, { status: "suspenso" }, ACAD).status, 422); // hospital 01
  assert.equal(sit("PRJ001", "suspenso").status, 200);
  assert.equal(req().status, 422);
  assert.equal(sit("PRJ001", "suspenso").status, 409);
  assert.equal(sit("PRJ001", "ativo").status, 200);
  assert.equal(req().status, 201);
  assert.equal(sit("PRJ001", "encerrado").status, 200);
  assert.equal(sit("PRJ001", "ativo").status, 409);
  assert.equal(sit("PRJ001", "suspenso").status, 409);
  assert.equal(sit("PRJ003", "ativo").status, 409); // encerrado na semente
  assert.equal(sit("PRJ002", "pausado").status, 400);
  assert.equal(sit("PRJ999", "ativo").status, 404);
});

test("novo projeto: centro de custo valido na unidade 04, codigo em sequencia, sem titulo repetido", () => {
  const { E, chamar } = sistema();
  const corpo = { titulo: "Uso de checklist na passagem de plantão", coordenador: "Profa. Dra. Teste Exemplo", financiador: "Edital interno",
                  centroCusto: "440101", orcamento: 1500, inicio: HOJE, fim: somaMeses(HOJE, 12) };
  const r = chamar("POST", `${API}/projetos`, corpo, FAC);
  assert.equal(r.status, 201, JSON.stringify(r.corpo));
  assert.equal(r.corpo.codigo, "PRJ005");
  assert.equal(E.projetos.find(p => p.codigo === "PRJ005").filial, "04");
  assert.equal(r.corpo.projeto.consumo, 0);
  assert.equal(chamar("POST", `${API}/projetos`, corpo, FAC).status, 409);
  const outro = { ...corpo, titulo: "Outro projeto de pesquisa clinica" };
  assert.equal(chamar("POST", `${API}/projetos`, outro, ACAD).status, 422);                               // chamado do hospital 01
  assert.equal(chamar("POST", `${API}/projetos`, { ...outro, centroCusto: "120101" }, FAC).status, 422); // CC do hospital 01
  assert.equal(chamar("POST", `${API}/projetos`, { ...outro, orcamento: 0 }, FAC).status, 422);
  assert.equal(chamar("POST", `${API}/projetos`, { ...outro, orcamento: "100" }, FAC).status, 400);
  assert.equal(chamar("POST", `${API}/projetos`, { ...outro, fim: HOJE }, FAC).status, 422);
  assert.equal(chamar("POST", `${API}/projetos`, { ...outro, titulo: undefined }, FAC).status, 400);
});

test("alertas e indicadores: verba >= 85% atencao, >= 100% critico; estagiarios por hospital; valores arredondados", () => {
  const { chamar } = sistema();
  const painel = filial => chamar("GET", `${API}/painel`, undefined, { filial }).corpo;
  const doAcad = (p, tipo) => p[tipo].filter(x => x.dominio === "academico");
  let p = painel("04");
  assert.ok(doAcad(p, "alertas").some(a => a.tom === "atencao" && /PRJ002/.test(a.texto)));
  assert.ok(doAcad(p, "alertas").some(a => a.tom === "info" && /Mensalidades/.test(a.texto)));
  assert.ok(doAcad(p, "alertas").some(a => a.tom === "info" && /sem nota/.test(a.texto)));
  const rotulos = doAcad(p, "indicadores").map(i => i.rotulo);
  assert.deepEqual(rotulos, ["Alunos ativos", "Estagiários em campo", "Projetos ativos", "Verba de pesquisa usada"]);
  const verba = doAcad(p, "indicadores").find(i => i.rotulo === "Verba de pesquisa usada");
  assert.equal(verba.formato, "pct");
  assert.equal(verba.destaque, true);
  for (const i of doAcad(p, "indicadores")) assert.equal(i.valor, Math.round(i.valor * 100) / 100, i.rotulo);
  // Leva o PRJ002 acima de 100% com uma requisição avulsa
  const av = chamar("POST", `${API}/requisicoes-avulsas`, { centroCusto: "440101", projeto: "PRJ002", itens: [{ produto: "MAT000101", quantidade: 30 }] }, FAC);
  assert.equal(av.status, 201, JSON.stringify(av.corpo));
  p = painel("04");
  assert.ok(doAcad(p, "alertas").some(a => a.tom === "critico" && /PRJ002/.test(a.texto)));
  // Gerou o mês: o aviso some
  assert.equal(chamar("POST", `${API}/mensalidades/gerar`, { competencia: HOJE.slice(0, 7) }, FAC).status, 201);
  assert.ok(!doAcad(painel("04"), "alertas").some(a => /Mensalidades/.test(a.texto)));
  // Hospital: estagiários de hoje, como destaque
  const h1 = doAcad(painel("01"), "indicadores");
  assert.equal(h1.length, 1);
  assert.equal(h1[0].rotulo, "Estagiários neste hospital");
  assert.equal(h1[0].destaque, true);
  assert.ok(h1[0].valor > 0);
  assert.ok(doAcad(painel("01"), "alertas").every(a => a.tom === "info"));
});

test("perfis: so academico grava ensino e pesquisa; financeiro le projetos e gera mensalidade; 403 para os outros", () => {
  const { E, chamar } = sistema();
  const ra = livres(E)[0].ra;
  assert.equal(chamar("POST", `${API}/alunos`, { nome: "Teste Perfil Errado", curso: "ENF" }, { papel: "assistencial", filial: "04" }).status, 403);
  assert.equal(chamar("POST", `${API}/estagios`, novoEstagio(ra), { papel: "financeiro" }).status, 403);
  assert.equal(chamar("POST", `${API}/estagios/000001/avaliacao`, { nota: 8 }, { papel: "assistencial" }).status, 403);
  assert.equal(chamar("GET", `${API}/projetos`, undefined, { papel: "suprimentos" }).status, 403);
  assert.equal(chamar("GET", `${API}/projetos`, undefined, { papel: "farmacia" }).status, 200); // requisicao avulsa da 04 escolhe o projeto
  assert.equal(chamar("GET", `${API}/projetos`, undefined, { papel: "financeiro" }).status, 200);
  assert.equal(chamar("POST", `${API}/projetos/PRJ001/situacao`, { status: "suspenso" }, { papel: "financeiro" }).status, 403);
  assert.equal(chamar("POST", `${API}/mensalidades/gerar`, { competencia: HOJE.slice(0, 7) }, { papel: "suprimentos", filial: "04" }).status, 403);
  assert.equal(chamar("GET", `${API}/alunos`, undefined, { papel: "farmacia" }).status, 403);
  assert.equal(chamar("GET", `${API}/cursos`, undefined, { papel: "farmacia" }).status, 200);
  assert.equal(chamar("POST", `${API}/estagios`, novoEstagio(ra), { papel: "gestor" }).status, 201);
});

test("transacao: gravacao recusada nao deixa rastro (nem numero); a que passa vai para a auditoria sem acento", () => {
  const { E, chamar } = sistema();
  const antes = JSON.stringify(E);
  const ra = livres(E)[0].ra;
  assert.equal(chamar("POST", `${API}/estagios`, novoEstagio(ra, { setor: "120101" }), ACAD).status, 409);
  assert.equal(chamar("POST", `${API}/alunos`, { nome: "Outro Aluno", curso: "RGO" }, FAC).status, 409);
  assert.equal(chamar("POST", `${API}/mensalidades/gerar`, { competencia: HOJE.slice(0, 7) }, ACAD).status, 422);
  assert.equal(chamar("POST", `${API}/projetos/PRJ003/situacao`, { status: "ativo" }, FAC).status, 409);
  assert.equal(chamar("POST", `${API}/projetos`, { titulo: "x" }, FAC).status, 400);
  assert.equal(JSON.stringify(E), antes);
  const proximo = String(E.seq.EST).padStart(6, "0");
  const r = chamar("POST", `${API}/estagios`, novoEstagio(ra), ACAD);
  assert.equal(r.status, 201);
  assert.equal(r.corpo.numero, proximo);
  assert.match(E.auditoria[0].resumo, new RegExp(`Estagio ${proximo}: RA ${ra}`));
  assert.match(E.auditoria[0].resumo, /^[\x20-\x7e]*$/);
});
