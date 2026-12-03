// Segurança do paciente (NSP, RDC 36/2013): notificação (inclusive anônima), análise, conclusão, Notivisa em 72 h no óbito,
// pacientes-dia, indicadores e alertas.
import { test } from "node:test";
import assert from "node:assert/strict";
import { sistema, HOJE, AGORA } from "./ajuda.js";
import { somaDias, diasEntre } from "../js/nucleo/datas.js";
import { arred } from "../js/nucleo/util.js";
import { pacientesDia, resumo, alertas, indicadores, TIPOS, DANOS } from "../js/dominios/qualidade.js";

const API = "/api/hm/v1/notificacoes";
const ASCII = /^[\x20-\x7e\n]*$/;
const ONTEM = somaDias(HOJE, -1);
const nova = (extra = {}) => ({ ocorrencia: ONTEM, setor: "140101", tipo: "queda", dano: "leve",
                                descricao: "Queda ao levantar da cama durante a madrugada; escoriação no braço.", ...extra });
// Sempre buscar de novo: uma gravação recusada restaura o estado a partir de uma cópia (transação)
const notif = (E, numero) => E.notificacoes.find(n => n.numero === numero);
const internado = (E, filial = "01") => E.internacoes.find(i => i.filial === filial && i.status === "internado");

test("semente: 6 a 10 notificacoes por hospital, nenhuma na faculdade, dados coerentes e deterministicos", () => {
  const { E } = sistema();
  for (const filial of ["01", "02", "03"]) {
    const ns = E.notificacoes.filter(n => n.filial === filial);
    assert.ok(ns.length >= 6 && ns.length <= 10, `${filial}: ${ns.length}`);
    assert.ok(new Set(ns.map(n => n.status)).size === 3, `${filial}: mistura de status`);
    for (const n of ns) {
      const cc = E.ccs[filial][n.setor];
      assert.ok(cc && cc.classe === "2" && !cc.bloq, `${n.numero}: setor ${n.setor}`);
      assert.ok(n.ocorrencia <= HOJE && diasEntre(n.ocorrencia, HOJE) <= 30, n.numero);
      assert.ok(Object.hasOwn(TIPOS, n.tipo) && Object.hasOwn(DANOS, n.dano), n.numero);
      assert.ok(!n.prontuario || E.pacientes.some(p => p.prontuario === n.prontuario), n.numero);
      if (n.anonima) assert.equal(n.notificante, "", n.numero);
      else assert.ok(n.notificante, n.numero);
      assert.equal(n.status === "aberta", n.analise === null, n.numero);
      assert.equal(n.status === "concluida", !!n.concluidaEm, n.numero);
      // concluída com dano grave ou óbito tem causa raiz e ação
      if (n.status === "concluida" && ["grave", "obito"].includes(n.dano)) assert.ok(n.analise.causa && n.analise.acoes.length, n.numero);
    }
  }
  assert.equal(E.notificacoes.filter(n => n.filial === "04").length, 0);
  // um óbito recente, sem Notivisa, numa unidade: é o alerta crítico da demonstração
  const obitos = E.notificacoes.filter(n => n.dano === "obito" && !n.notivisa);
  assert.equal(obitos.length, 1);
  assert.ok(diasEntre(obitos[0].ocorrencia, HOJE) < 3);
  // número cresce com a data da ocorrência
  const ordem = [...E.notificacoes].sort((a, b) => a.numero.localeCompare(b.numero));
  assert.deepEqual(ordem.map(n => n.ocorrencia), [...ordem.map(n => n.ocorrencia)].sort());
  assert.deepEqual(sistema().E.notificacoes, E.notificacoes);
  assert.ok(JSON.stringify(E.notificacoes).length < 30 * 1024, "semente pequena");
});

test("POST /notificacoes: qualquer perfil notifica (201, numero novo, status aberta, perfil gravado)", () => {
  const { E, chamar } = sistema();
  const numeros = [];
  for (const papel of ["assistencial", "farmacia", "suprimentos", "financeiro", "academico", "rh", "gestor"]) {
    const r = chamar("POST", API, nova(), { papel });
    assert.equal(r.status, 201, `${papel}: ${JSON.stringify(r.corpo)}`);
    assert.match(r.corpo.mensagem, ASCII);
    const n = notif(E, r.corpo.numero);
    assert.equal(n.notificante, papel);
    assert.equal(n.status, "aberta");
    assert.equal(n.registradaEm, AGORA);
    assert.equal(n.analise, null);
    assert.equal(n.notivisa, null);
    numeros.push(Number(r.corpo.numero));
  }
  assert.ok(numeros.every((x, k) => !k || x === numeros[k - 1] + 1), "numeracao seguida");
  assert.match(E.auditoria[0].resumo, /^Notificacao \d{6} \(queda, dano leve\) no setor 140101$/);
});

test("anonima: nao guarda o autor nem devolve o perfil; a auditoria nao guarda o perfil", () => {
  const { E, chamar } = sistema();
  const r = chamar("POST", API, nova({ anonima: true }), { papel: "farmacia" });
  assert.equal(r.status, 201);
  const n = notif(E, r.corpo.numero);
  assert.equal(n.anonima, true);
  assert.equal(n.notificante, "");
  assert.ok(!JSON.stringify(r.corpo).includes("farmacia"));
  assert.ok(!/farmacia/.test(E.auditoria[0].resumo));
  assert.match(E.auditoria[0].resumo, /anonima/);
  assert.equal(E.auditoria[0].papel, "-"); // o roteador também não guarda o perfil (ctx.anonimo)
  const identificada = chamar("POST", API, nova(), { papel: "farmacia" });
  assert.equal(identificada.status, 201);
  assert.equal(E.auditoria[0].papel, "farmacia");
  // o NSP ve a notificacao como anonima
  const lista = chamar("GET", `${API}?status=aberta`, undefined, { papel: "assistencial" }).corpo.notificacoes;
  assert.equal(lista.find(x => x.numero === n.numero).notificante, "");
});

test("POST /notificacoes: tipo e dano sem acento ou com acento, prontuario com zeros; resposta sem nome do paciente", () => {
  const { E, chamar } = sistema();
  const i = internado(E);
  const r = chamar("POST", API, nova({ tipo: "Lesão por Pressão", dano: "Óbito", prontuario: String(Number(i.prontuario)), setor: i.setor }),
                   { papel: "suprimentos" });
  assert.equal(r.status, 201, JSON.stringify(r.corpo));
  const n = notif(E, r.corpo.numero);
  assert.equal(n.tipo, "lesao por pressao");
  assert.equal(n.dano, "obito");
  assert.equal(n.prontuario, i.prontuario);
  assert.equal(r.corpo.prazoNotivisa, somaDias(ONTEM, 3));
  const nome = E.pacientes.find(p => p.prontuario === i.prontuario).nome;
  assert.ok(!JSON.stringify(r.corpo).includes(nome), "quem notifica nao recebe o nome do paciente");
  assert.equal(chamar("POST", API, nova({ tipo: "flebite / Infiltração" })).status, 201);
  assert.equal(chamar("POST", API, nova({ ocorrencia: somaDias(HOJE, -30) })).status, 201); // limite: 30 dias
  assert.equal(chamar("POST", API, nova({ ocorrencia: HOJE, prontuario: "" })).status, 201);
});

test("POST /notificacoes: 400 corpo mal formado e 422 regras, tudo sem acento e sem gravar", () => {
  const { E, chamar } = sistema();
  const antes = JSON.stringify({ n: E.notificacoes, seq: E.seq });
  const casos400 = [undefined, [], "x", nova({ tipo: 3 }), nova({ descricao: "  " }), nova({ setor: undefined }),
                    nova({ anonima: "sim" }), nova({ prontuario: 123 }), nova({ ocorrencia: null })];
  for (const corpo of casos400) {
    const r = chamar("POST", API, corpo);
    assert.equal(r.status, 400, JSON.stringify(corpo));
    assert.match(r.corpo.erro, ASCII);
  }
  const casos422 = [
    nova({ ocorrencia: somaDias(HOJE, 1) }), nova({ ocorrencia: somaDias(HOJE, -31) }), nova({ ocorrencia: "2026-02-30" }),
    nova({ ocorrencia: "03/12/2026" }),
    nova({ setor: "110000" }), nova({ setor: "110401" }), nova({ setor: "210101" }), nova({ setor: "999999" }),
    nova({ setor: "constructor" }), nova({ setor: "__proto__" }), nova({ setor: "Clínica" }),
    nova({ tipo: "constructor" }), nova({ tipo: "__proto__" }), nova({ tipo: "toString" }), nova({ tipo: "infeccao" }),
    nova({ dano: "fatal" }), nova({ dano: "hasOwnProperty" }),
    nova({ descricao: "curta" }), nova({ descricao: "x".repeat(401) }),
    nova({ prontuario: "999999" }), nova({ prontuario: "constructor" }), nova({ prontuario: "1234567" }), nova({ prontuario: "Joao" })
  ];
  for (const corpo of casos422) {
    const r = chamar("POST", API, corpo);
    assert.equal(r.status, 422, JSON.stringify(corpo));
    assert.match(r.corpo.erro, ASCII);
  }
  // faculdade nao tem NSP
  const f = chamar("POST", API, nova({ setor: "410101" }), { filial: "04" });
  assert.equal(f.status, 422);
  assert.match(f.corpo.erro, /hospitais/);
  assert.equal(JSON.stringify({ n: E.notificacoes, seq: E.seq }), antes);
});

test("fluxo: aberta -> em-analise -> concluida (200), status so anda para frente (409), perfis (403) e unidade (404)", () => {
  const { E, chamar } = sistema();
  const { numero } = chamar("POST", API, nova(), { papel: "farmacia" }).corpo;
  const url = acao => `${API}/${numero}/${acao}`;
  const analise = { responsavel: "Coordenação do NSP", causa: "Grade da cama abaixada", acoes: ["Checar grades na ronda", "Checar grades na ronda", " "] };

  for (const papel of ["farmacia", "financeiro", "suprimentos", "academico", "rh"]) {
    assert.equal(chamar("POST", url("analise"), analise, { papel }).status, 403, papel);
    assert.equal(chamar("POST", url("concluir"), {}, { papel }).status, 403, papel);
    assert.equal(chamar("POST", url("notivisa"), {}, { papel }).status, 403, papel);
    assert.equal(chamar("GET", API, undefined, { papel }).status, 403, papel);
  }
  const cedo = chamar("POST", url("concluir"), {}, { papel: "assistencial" });
  assert.equal(cedo.status, 409);
  assert.match(cedo.corpo.erro, /analise/);
  assert.equal(chamar("POST", url("analise"), analise, { filial: "02" }).status, 404); // outra unidade

  const a = chamar("POST", url("analise"), analise, { papel: "assistencial" });
  assert.equal(a.status, 200, JSON.stringify(a.corpo));
  assert.equal(a.corpo.de, "aberta");
  assert.equal(notif(E, numero).status, "em-analise");
  assert.deepEqual(notif(E, numero).analise, { responsavel: "Coordenação do NSP", causa: "Grade da cama abaixada", acoes: ["Checar grades na ronda"], inicio: HOJE });
  assert.match(E.auditoria[0].resumo, /analise iniciada/);
  // atualizar a análise não volta o status
  const b = chamar("POST", url("analise"), { ...analise, acoes: ["Checar grades na ronda", "Alarme de saida do leito"] });
  assert.equal(b.status, 200);
  assert.equal(b.corpo.de, "em-analise");
  assert.equal(notif(E, numero).analise.acoes.length, 2);

  const c = chamar("POST", url("concluir"), {}); // gestor passa
  assert.equal(c.status, 200, JSON.stringify(c.corpo));
  assert.equal(notif(E, numero).status, "concluida");
  assert.equal(notif(E, numero).concluidaEm, HOJE);
  assert.equal(chamar("POST", url("concluir"), {}).status, 409);
  assert.equal(chamar("POST", url("analise"), analise).status, 409);
  for (const x of ["999999", "constructor", "__proto__"]) {
    const r = chamar("POST", `${API}/${x}/concluir`, {});
    assert.equal(r.status, 404, x);
    assert.match(r.corpo.erro, ASCII);
  }
  assert.match(chamar("POST", `${API}/${encodeURIComponent("açúcar")}/concluir`, {}).corpo.erro, ASCII);
});

test("analise: 400 corpo mal formado e 422 tamanhos", () => {
  const { E, chamar } = sistema();
  const n = E.notificacoes.find(x => x.filial === "01" && x.status === "aberta");
  const url = `${API}/${n.numero}/analise`;
  for (const corpo of [undefined, {}, { responsavel: " " }, { responsavel: 1 }, { responsavel: "NSP", causa: 2 },
                       { responsavel: "NSP", acoes: "fazer" }, { responsavel: "NSP", acoes: [1] }])
    assert.equal(chamar("POST", url, corpo).status, 400, JSON.stringify(corpo));
  for (const corpo of [{ responsavel: "x".repeat(61) }, { responsavel: "NSP", causa: "x".repeat(301) },
                       { responsavel: "NSP", acoes: ["a", "b", "c", "d", "e", "f"] }, { responsavel: "NSP", acoes: ["x".repeat(121)] }])
    assert.equal(chamar("POST", url, corpo).status, 422, JSON.stringify(corpo).slice(0, 60));
  assert.equal(notif(E, n.numero).status, "aberta");
});

test("dano grave ou obito: so conclui com causa raiz e ao menos uma acao (422); leve conclui sem", () => {
  const { E, chamar } = sistema();
  const { numero } = chamar("POST", API, nova({ dano: "grave" })).corpo;
  chamar("POST", `${API}/${numero}/analise`, { responsavel: "NSP" });
  let r = chamar("POST", `${API}/${numero}/concluir`, {});
  assert.equal(r.status, 422);
  assert.match(r.corpo.erro, /causa raiz/);
  chamar("POST", `${API}/${numero}/analise`, { responsavel: "NSP", causa: "Cama sem trava" });
  assert.equal(chamar("POST", `${API}/${numero}/concluir`, {}).status, 422, "causa sem acao");
  chamar("POST", `${API}/${numero}/analise`, { responsavel: "NSP", acoes: ["Trocar as travas"] });
  assert.equal(chamar("POST", `${API}/${numero}/concluir`, {}).status, 422, "acao sem causa");
  const ok = chamar("POST", `${API}/${numero}/analise`, { responsavel: "NSP", causa: "Cama sem trava", acoes: ["Trocar as travas"] });
  assert.equal(ok.corpo.podeConcluir, true);
  assert.equal(chamar("POST", `${API}/${numero}/concluir`, {}).status, 200);

  const leve = chamar("POST", API, nova({ dano: "leve" })).corpo.numero;
  chamar("POST", `${API}/${leve}/analise`, { responsavel: "NSP" });
  assert.equal(chamar("POST", `${API}/${leve}/concluir`, {}).status, 200);
  assert.equal(notif(E, leve).status, "concluida");
});

test("transacao: conclusao recusada nao deixa rastro", () => {
  const { E, chamar } = sistema();
  const n = E.notificacoes.find(x => x.dano === "obito");
  const antes = JSON.stringify({ n: E.notificacoes, seq: E.seq, aud: E.auditoria.length });
  const r = chamar("POST", `${API}/${n.numero}/concluir`, {}, { filial: n.filial, papel: "assistencial" });
  assert.equal(r.status, 422);
  assert.equal(JSON.stringify({ n: E.notificacoes, seq: E.seq, aud: E.auditoria.length }), antes);
});

test("obito: Notivisa em 72 h; alerta critico ate registrar o envio; atraso no indicador; nao conclui sem o envio", () => {
  const { E, chamar } = sistema();
  const ocorrencia = somaDias(HOJE, -2);
  const { numero, prazoNotivisa } = chamar("POST", API, nova({ ocorrencia, dano: "obito", tipo: "erro de medicacao", setor: "120101" })).corpo;
  assert.equal(prazoNotivisa, somaDias(ocorrencia, 3));
  const meus = (hoje = HOJE) => alertas(E, "01", hoje).filter(a => a.texto.includes(numero));
  assert.equal(meus().length, 1);
  assert.equal(meus()[0].tom, "critico");
  assert.match(meus()[0].texto, /enviar ao Notivisa at/);
  // passou do prazo: alerta de atraso e indicador
  const depois = somaDias(prazoNotivisa, 1);
  assert.match(meus(depois)[0].texto, /atrasado/);
  assert.ok(indicadores(E, "01", depois).find(i => i.rotulo === "Notivisa em atraso").valor >= 1);
  assert.equal(chamar("GET", `${API}?status=pendentes`).corpo.notificacoes[0].notivisaPendente, true, "pendente de Notivisa vem primeiro");

  chamar("POST", `${API}/${numero}/analise`, { responsavel: "NSP", causa: "Bomba programada em mL/h", acoes: ["Dupla checagem da programação"] });
  const semEnvio = chamar("POST", `${API}/${numero}/concluir`, {});
  assert.equal(semEnvio.status, 422);
  assert.match(semEnvio.corpo.erro, /Notivisa/);

  const nv = `${API}/${numero}/notivisa`;
  assert.equal(chamar("POST", nv, "x").status, 400);
  assert.equal(chamar("POST", nv, { enviadaEm: 20261203 }).status, 400);
  assert.equal(chamar("POST", nv, { protocolo: 1 }).status, 400);
  assert.equal(chamar("POST", nv, { enviadaEm: somaDias(HOJE, 1) }).status, 422);
  assert.equal(chamar("POST", nv, { enviadaEm: somaDias(ocorrencia, -1) }).status, 422);
  assert.equal(chamar("POST", nv, { enviadaEm: "2026-13-01" }).status, 422);
  assert.equal(chamar("POST", nv, { protocolo: "x".repeat(31) }).status, 422);
  const r = chamar("POST", nv, { enviadaEm: HOJE, protocolo: "TESTE-0001" }, { papel: "assistencial" });
  assert.equal(r.status, 200, JSON.stringify(r.corpo));
  assert.equal(r.corpo.noPrazo, true);
  assert.deepEqual(notif(E, numero).notivisa, { enviadaEm: HOJE, protocolo: "TESTE-0001" });
  assert.match(E.auditoria[0].resumo, /no prazo de 72 h/);
  assert.equal(meus().length, 0, "envio registrado: some o alerta");
  assert.equal(chamar("POST", nv, {}).status, 409);
  assert.equal(chamar("POST", `${API}/${numero}/concluir`, {}).status, 200);
});

test("obito enviado fora do prazo fica registrado como fora do prazo; Notivisa sem corpo usa hoje", () => {
  const { E, chamar } = sistema();
  const { numero } = chamar("POST", API, nova({ ocorrencia: somaDias(HOJE, -5), dano: "obito" })).corpo;
  const r = chamar("POST", `${API}/${numero}/notivisa`);
  assert.equal(r.status, 200);
  assert.equal(r.corpo.noPrazo, false);
  assert.equal(notif(E, numero).notivisa.enviadaEm, HOJE);
  const v = chamar("GET", `${API}?status=aberta`).corpo.notificacoes.find(x => x.numero === numero);
  assert.equal(v.notivisaNoPrazo, false);
  assert.equal(v.notivisaPendente, false);
});

test("semente: o obito pendente da demonstracao gera alerta critico hoje e atraso depois do prazo", () => {
  const { E, chamar } = sistema();
  const n = E.notificacoes.find(x => x.dano === "obito" && !x.notivisa);
  const p = chamar("GET", "/api/hm/v1/painel", undefined, { filial: n.filial }).corpo;
  const critico = p.alertas.find(a => a.dominio === "qualidade" && a.tom === "critico");
  assert.ok(critico && critico.link === "#/qualidade/notificacoes" && critico.texto.includes(n.numero), JSON.stringify(p.alertas));
  assert.equal(p.alertas[0].tom, "critico");
  const ind = Object.fromEntries(p.indicadores.filter(i => i.dominio === "qualidade").map(i => [i.rotulo, i]));
  assert.equal(ind["Notivisa em atraso"].valor, 0);
  assert.equal(ind["Notivisa em atraso"].tom, "ok");
  assert.match(ind["Notivisa em atraso"].detalhe, /1 óbito/);
  assert.equal(resumo(E, n.filial, somaDias(n.ocorrencia, 4)).notivisaAtrasadas, 1);
  // aguardando análise há mais de 7 dias: atenção
  assert.ok(alertas(E, "01", HOJE).some(a => a.tom === "atencao" && /mais de 7 dias/.test(a.texto)));
});

test("pacientes-dia: conta o dia da entrada, nao o da alta; mesmo dia conta 1; so o que cai no periodo", () => {
  const de = "2026-11-04", ate = HOJE; // 30 dias
  const E = { internacoes: [
    { filial: "01", prontuario: "A", entrada: "2026-12-01", alta: "", status: "internado" },          // 01, 02, 03 = 3
    { filial: "01", prontuario: "B", entrada: "2026-11-20", alta: "2026-11-25", status: "alta" },     // 20..24 = 5
    { filial: "01", prontuario: "C", entrada: "2026-11-10", alta: "2026-11-10", status: "alta" },     // mesmo dia = 1
    { filial: "01", prontuario: "D", entrada: "2026-10-20", alta: "2026-11-06", status: "alta" },     // 04, 05 = 2
    { filial: "01", prontuario: "E", entrada: "2026-10-01", alta: "2026-10-10", status: "alta" },     // fora = 0
    { filial: "01", prontuario: "A", entrada: "2026-11-05", alta: "2026-11-07", status: "alta" },     // 05, 06 = 2 (mesmo paciente)
    { filial: "02", prontuario: "F", entrada: "2026-11-20", alta: "", status: "internado" }           // outra unidade
  ] };
  assert.deepEqual(pacientesDia(E, "01", de, ate), { pacientesDia: 13, pacientes: 4 });
  assert.deepEqual(pacientesDia(E, "04", de, ate), { pacientesDia: 0, pacientes: 0 });

  // na semente: confere com a contagem dia a dia (censo)
  const { E: S } = sistema();
  for (const filial of ["01", "02", "03"]) {
    let censo = 0;
    for (let d = somaDias(HOJE, -29); d <= HOJE; d = somaDias(d, 1))
      censo += S.internacoes.filter(i => i.filial === filial && i.entrada <= d && (!i.alta || i.alta > d || i.alta === i.entrada && i.alta === d)).length;
    assert.equal(resumo(S, filial, HOJE).pacientesDia, censo, filial);
    assert.ok(censo > 0, filial);
  }
});

test("indicadores: quedas por 1.000 pacientes-dia e incidencia de LPP mudam com nova notificacao; faculdade fica de fora", () => {
  const { E, chamar } = sistema();
  const url = "/api/hm/v1/notificacoes/indicadores";
  const r0 = chamar("GET", url, undefined, { papel: "financeiro" }); // agregado: todos os perfis veem
  assert.equal(r0.status, 200);
  const a = r0.corpo;
  assert.equal(a.aplicavel, true);
  assert.equal(a.periodo.dias, 30);
  assert.equal(a.quedasPorMil, arred((a.quedas / a.pacientesDia) * 1000, 2));
  assert.equal(a.porTipo.reduce((s, t) => s + t.quantidade, 0), a.total);
  assert.equal(a.porDano.reduce((s, t) => s + t.quantidade, 0), a.total);

  const i = internado(E);
  assert.equal(chamar("POST", API, nova({ prontuario: i.prontuario, setor: i.setor })).status, 201);
  assert.equal(chamar("POST", API, nova({ tipo: "lesao por pressao", prontuario: i.prontuario, setor: i.setor })).status, 201);
  assert.equal(chamar("POST", API, nova({ tipo: "lesao por pressao", prontuario: i.prontuario, setor: i.setor })).status, 201); // mesmo paciente
  const b = chamar("GET", url).corpo;
  assert.equal(b.quedas, a.quedas + 1);
  assert.equal(b.quedasPorMil, arred(((a.quedas + 1) / a.pacientesDia) * 1000, 2));
  assert.equal(b.lpp, a.lpp + 1, "incidencia conta pacientes, nao notificacoes");
  assert.equal(b.incidenciaLpp, arred(((a.lpp + 1) / a.pacientes) * 100, 1));
  assert.equal(b.abertas, a.abertas + 3);

  assert.equal(chamar("GET", `${url}?dias=7`).corpo.periodo.de, somaDias(HOJE, -6));
  for (const dias of ["0", "x", "400", "7.5"]) assert.equal(chamar("GET", `${url}?dias=${dias}`).status, 400, dias);

  const fac = chamar("GET", url, undefined, { filial: "04" }).corpo;
  assert.equal(fac.aplicavel, false);
  assert.equal(fac.pacientesDia, 0);
  assert.equal(fac.quedasPorMil, 0);
  assert.deepEqual(indicadores(E, "04", HOJE), []);
  assert.deepEqual(alertas(E, "04", HOJE), []);
  assert.equal(chamar("GET", API, undefined, { filial: "04" }).corpo.aplicavel, false);

  // painel: os 4 indicadores em cada hospital, quedas como destaque na visao do complexo
  for (const filial of ["01", "02", "03"]) {
    const ind = chamar("GET", "/api/hm/v1/painel", undefined, { filial }).corpo.indicadores.filter(x => x.dominio === "qualidade");
    assert.deepEqual(ind.map(x => x.rotulo), ["Quedas por 1.000 pacientes-dia", "Incidência de lesão por pressão", "Notificações em aberto", "Notivisa em atraso"]);
    assert.equal(ind[0].destaque, true);
  }
});

test("GET /notificacoes: filtros, ordem, visao com setor e paciente, 400 com parametro invalido", () => {
  const { E, chamar } = sistema();
  const r = chamar("GET", API, undefined, { papel: "assistencial" });
  assert.equal(r.status, 200);
  const todas = r.corpo.notificacoes;
  assert.equal(todas.length, E.notificacoes.filter(n => n.filial === "01").length);
  assert.ok(todas.every(n => n.filial === "01" && n.descricaoSetor));
  assert.ok(todas.filter(n => n.prontuario).every(n => n.paciente));
  assert.deepEqual(r.corpo.contagem, { aberta: 3, "em-analise": 2, concluida: 4 });
  const pend = chamar("GET", `${API}?status=pendentes`).corpo.notificacoes;
  assert.ok(pend.length && pend.every(n => n.status !== "concluida"));
  assert.ok(chamar("GET", `${API}?status=em-analise`).corpo.notificacoes.every(n => n.status === "em-analise"));
  const quedas = chamar("GET", `${API}?tipo=${encodeURIComponent("Queda")}`).corpo.notificacoes;
  assert.ok(quedas.length && quedas.every(n => n.tipo === "queda"));
  assert.ok(chamar("GET", `${API}?tipo=${encodeURIComponent("lesão por pressão")}`).corpo.notificacoes.every(n => n.tipo === "lesao por pressao"));
  for (const q of ["status=fechada", "tipo=constructor", "tipo=__proto__", "tipo=infeccao"]) {
    const x = chamar("GET", `${API}?${q}`);
    assert.equal(x.status, 400, q);
    assert.match(x.corpo.erro, ASCII);
  }
  // a visão é cópia: mexer nela não muda o estado
  const v = todas.find(n => n.analise && n.analise.acoes.length);
  const acoes = notif(E, v.numero).analise.acoes.length;
  v.analise.acoes.push("x");
  v.status = "aberta";
  assert.equal(notif(E, v.numero).analise.acoes.length, acoes);
  assert.notEqual(notif(E, v.numero).status, "aberta");
});

test("estado antigo sem a colecao: painel e listas nao quebram; a primeira notificacao cria a colecao", () => {
  const { E, chamar } = sistema();
  delete E.notificacoes;
  assert.equal(chamar("GET", "/api/hm/v1/painel").status, 200);
  assert.equal(chamar("GET", API).corpo.notificacoes.length, 0);
  assert.equal(chamar("POST", API, nova()).status, 201);
  assert.equal(E.notificacoes.length, 1);
});
