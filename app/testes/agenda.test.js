// Ambulatório: grade, semente, marcação (400/404/422/409), retorno sem cobrança, confirmação, chegada, atendimento
// (particular -> título a receber), falta, cancelamento, integração com o RH (médico ausente), alertas, indicadores e perfis.
import { test } from "node:test";
import assert from "node:assert/strict";
import { sistema, HOJE } from "./ajuda.js";
import { criarEstado } from "../js/nucleo/estado.js";
import { criarRoteador } from "../js/nucleo/roteador.js";
import { DOMINIOS } from "../js/dominios/registro.js";
import { somaDias, diaSemana, diasEntre } from "../js/nucleo/datas.js";
import { arred } from "../js/nucleo/util.js";
import { ausencia, funcionario } from "../js/dominios/rh.js";
import * as ag from "../js/dominios/agenda.js";

const API = "/api/hm/v1/consultas";
const ASCII = /^[\x20-\x7e\n]*$/;
const ATIVAS = ["agendada", "confirmada"];
const util = d => diaSemana(d) >= 1 && diaSemana(d) <= 5;
// n-ésimo dia útil depois de d (HOJE = quinta: +1 = sexta, +2 = segunda)
const proximoUtil = (d, n = 1) => { let x = d; for (let i = 0; i < n; i++) { x = somaDias(x, 1); while (!util(x)) x = somaDias(x, 1); } return x; };
const SABADO = (() => { let x = HOJE; while (diaSemana(x) !== 6) x = somaDias(x, 1); return x; })();

/**
 * Sistema com relógio: a regra de horário usa a hora LOCAL de ctx.agora. O agora é montado a partir da hora local
 * (new Date(a, m, d, h, min)), então o teste passa em qualquer fuso. em(hora) = outro relógio sobre o MESMO estado.
 */
function sistemaAs(hora, hoje = HOJE) {
  const E = criarEstado(hoje), r = criarRoteador(DOMINIOS);
  const em = h => {
    const [a, m, d] = hoje.split("-").map(Number), [hh, mm] = h.split(":").map(Number);
    const agora = new Date(a, m - 1, d, hh, mm).toISOString();
    return (metodo, url, corpo, { filial = "03", papel = "assistencial" } = {}) => r.despachar(E, { metodo, url, corpo, filial, papel, hoje, agora });
  };
  return { E, chamar: em(hora), em, catalogo: r.catalogo };
}

// Primeiro horário livre da grade do médico no dia (depois de "depois")
function livre(E, filial, matricula, data, depois = "") {
  const f = funcionario(E, filial, matricula);
  const ocupados = new Set(E.consultas.filter(c => c.filial === filial && c.medico === matricula && c.data === data && c.status !== "cancelada").map(c => c.hora));
  const h = ag.horarios(E, f, data).find(x => x.hora > depois && !ocupados.has(x.hora));
  assert.ok(h, `horario livre para ${matricula} em ${data}`);
  return h.hora;
}
// Paciente sem nenhuma consulta no dia (nem cirurgia), opcionalmente de um convênio
const pacienteLivre = (E, data, convenio = "", exceto = []) => {
  const p = E.pacientes.find(x => (!convenio || x.convenio === convenio) && !exceto.includes(x.prontuario) &&
    !E.consultas.some(c => c.prontuario === x.prontuario && c.data === data && c.status !== "cancelada"));
  assert.ok(p, `paciente livre ${convenio}`);
  return p;
};
const consulta = (E, numero) => E.consultas.find(c => c.numero === numero);

test("grade: dias uteis, 20 min, ambulatorio de manha e a tarde, demais medicos meio periodo alternado; fim de semana sem horario", () => {
  const { E } = sistemaAs("07:00");
  const m03 = ag.medicosDa(E, "03");
  assert.equal(m03.length, 4);
  const amb = m03.filter(f => f.centroCusto === "320101");
  assert.deepEqual(amb.map(f => f.especialidade).sort(), ["Cardiologia", "Endocrinologia", "Ortopedia"]);
  for (const f of amb) {
    const hs = ag.horarios(E, f, HOJE);
    assert.equal(hs.length, 24); // 2 x (4 h / 20 min)
    assert.deepEqual([hs[0].hora, hs[11].hora, hs[12].hora, hs[23].hora], ["08:00", "11:40", "13:00", "16:40"]);
  }
  assert.deepEqual(ag.gradeDe(E, m03.find(f => f.centroCusto === "340101")), ["manha"]);
  const m01 = ag.medicosDa(E, "01");
  assert.deepEqual(m01.map(f => ag.gradeDe(E, f)), [["manha"], ["tarde"]]);
  assert.equal(ag.horarios(E, m01[1], HOJE)[0].hora, "13:00");
  assert.deepEqual(ag.horarios(E, amb[0], SABADO), []);
  assert.deepEqual(ag.horarios(E, amb[0], somaDias(SABADO, 1)), []);
  assert.equal(ag.medicosDa(E, "04").length, 0, "faculdade: professores nao sao medicos da agenda");
  assert.equal(ag.horaDe(new Date(2026, 11, 3, 9, 5).toISOString()), "09:05");
  assert.equal(ag.horaDe("lixo"), "00:00");
});

test("semente: deterministica, relativa a hoje, na grade, medico presente, sem choque de horario; particular atendida tem titulo", () => {
  const E = sistema().E;
  assert.equal(JSON.stringify(E.consultas), JSON.stringify(sistema().E.consultas));
  assert.ok(E.consultas.length >= 100 && E.consultas.length <= 200, `${E.consultas.length} consultas`);
  const kb = (JSON.stringify(E.consultas).length + JSON.stringify(E.se1.filter(t => /^Consulta /.test(t.origem))).length) / 1024;
  assert.ok(kb < 36, `semente do ambulatorio com ${kb.toFixed(1)} KB`);
  const horario = new Set(), doPaciente = new Set();
  for (const c of E.consultas) {
    assert.ok(c.data >= somaDias(HOJE, -30) && c.data <= somaDias(HOJE, 6) && util(c.data), c.numero);
    const f = funcionario(E, c.filial, c.medico);
    assert.equal(ausencia(E, f, c.data), "", c.numero);
    assert.ok(ag.horarios(E, f, c.data).some(h => h.hora === c.hora), c.numero);
    assert.ok(E.pacientes.some(p => p.prontuario === c.prontuario), c.numero);
    assert.ok(ag.TIPOS.includes(c.tipo) && ag.STATUS.includes(c.status), c.numero);
    if (c.origem) {
      const o = consulta(E, c.origem);
      assert.ok(o.status === "atendida" && o.medico === c.medico && o.prontuario === c.prontuario && o.data < c.data && diasEntre(o.data, c.data) <= 30, c.numero);
      assert.equal(c.valor, 0);
    } else assert.equal(c.valor, ag.VALOR_CONSULTA[c.convenio], c.numero);
    if (c.status === "atendida" && c.convenio === "Particular" && c.valor > 0) {
      const t = E.se1.find(x => x.numero === c.titulo);
      assert.ok(t && t.valor === c.valor && t.prontuario === c.prontuario && t.filial === c.filial && t.emissao === c.data, c.numero);
      assert.ok(t.vencimento >= HOJE || t.saldo === 0, "nada vencido por causa da semente");
    } else assert.ok(!c.titulo, c.numero);
    if (c.status === "cancelada") { assert.ok(c.motivoCancelamento && c.canceladaEm <= HOJE); continue; }
    const k1 = `${c.filial}|${c.medico}|${c.data}|${c.hora}`, k2 = `${c.prontuario}|${c.data}|${c.hora}`;
    assert.ok(!horario.has(k1) && !doPaciente.has(k2), c.numero);
    horario.add(k1);
    doPaciente.add(k2);
    if (c.data > HOJE) assert.ok(ATIVAS.includes(c.status), c.numero);
    if (c.status === "chegou") assert.equal(c.data, HOJE);
  }
  assert.ok(!E.consultas.some(c => c.filial === "04"));
  // Uma consulta de dia anterior sem desfecho (unidade 03); todas as outras passadas: atendida, falta ou cancelada
  const sem = E.consultas.filter(c => c.data < HOJE && ![..."atendida faltou cancelada".split(" ")].includes(c.status));
  assert.deepEqual(sem.map(c => [c.filial, c.status]), [["03", "confirmada"]]);
  for (const f of ["01", "02", "03"]) assert.ok(E.consultas.some(c => c.filial === f && c.data === HOJE && c.status === "chegou"), f);
  assert.ok(E.consultas.some(c => c.origem && c.data >= HOJE), "ha retorno sem cobranca marcado");
  // Outro dia da semana: a mesma cara (faltas por contagem, nao por sorteio)
  const outro = sistema("2027-03-15").E;
  assert.ok(ag.alertas(outro, "01", "2027-03-15").some(a => /Faltas/.test(a.texto)));
  assert.ok(!ag.alertas(outro, "02", "2027-03-15").some(a => /Faltas/.test(a.texto)));
});

test("GET opcoes e agenda: medicos, convenios com valor, horarios livres/encerrados/ocupados; 400, 404 e 403", () => {
  const { E, chamar, em } = sistemaAs("07:00");
  const o = chamar("GET", `${API}/opcoes`, undefined, { papel: "financeiro", filial: "03" });
  assert.equal(o.status, 200);
  assert.deepEqual(o.corpo.medicos.map(m => m.especialidade).sort(), ["Cardiologia", "Endocrinologia", "Nefrologia", "Ortopedia"]);
  assert.ok(o.corpo.medicos.every(m => m.periodos.length && m.ausenteHoje === ""));
  assert.deepEqual(o.corpo.convenios.map(c => [c.nome, c.valor, c.cobranca]),
    [["SUS", 0, "sus"], ["Plano Modelo Saúde", 180, "convenio"], ["Convênio Exemplo", 150, "convenio"], ["Particular", 300, "particular"]]);
  assert.equal(o.corpo.pacientes.length, E.pacientes.length);
  assert.ok(o.corpo.retornos.every(x => consulta(E, x.numero).status === "atendida" && x.limite === somaDias(x.data, 30)));

  const a = chamar("GET", `${API}/agenda`).corpo;
  assert.deepEqual([a.data, a.hora, a.diaUtil, a.ambulatorio], [HOJE, "07:00", true, true]);
  for (const m of a.medicos) {
    assert.equal(m.horarios.length, m.vagas);
    const ocup = m.horarios.filter(h => h.situacao === "ocupado");
    assert.equal(ocup.length, E.consultas.filter(c => c.filial === "03" && c.medico === m.matricula && c.data === HOJE && c.status !== "cancelada").length);
    assert.ok(ocup.every(h => h.consulta.hora === h.hora && h.consulta.nomePaciente && h.consulta.nomeMedico === m.nome));
    assert.ok(m.horarios.filter(h => h.situacao !== "ocupado").every(h => h.situacao === "livre" && h.consulta === null), "as 7h nada passou");
  }
  assert.equal(a.resumo.vagas, 3 * 24 + 12);
  // Quem chegou: o unico botao eh atender (a mesma regra da rota)
  const chegou = a.medicos.flatMap(m => m.horarios).find(h => h.consulta && h.consulta.status === "chegou").consulta;
  assert.deepEqual(chegou.acoes, { confirmar: false, chegada: false, atender: true, falta: false, cancelar: false });
  // As 10h, horario livre de antes das 10h esta encerrado
  const m10 = em("10:00")("GET", `${API}/agenda?medico=${a.medicos[0].matricula}`).corpo.medicos[0];
  assert.ok(m10.horarios.filter(h => h.situacao !== "ocupado").every(h => h.situacao === (h.hora <= "10:00" ? "encerrado" : "livre")));
  // Fim de semana: sem horario
  const s = chamar("GET", `${API}/agenda?data=${SABADO}`).corpo;
  assert.equal(s.diaUtil, false);
  assert.ok(s.medicos.every(m => m.vagas === 0 && m.horarios.length === 0));

  assert.equal(chamar("GET", `${API}/agenda?data=2026-02-30`).status, 400);
  assert.equal(chamar("GET", `${API}/agenda?data=03/12/2026`).status, 400);
  const enfermeira = E.funcionarios.find(f => f.filial === "03" && f.funcao === "0001");
  const de01 = ag.medicosDa(E, "01")[0].matricula;
  for (const m of ["999999", "constructor", "__proto__", enfermeira.matricula, de01]) {
    const r = chamar("GET", `${API}/agenda?medico=${m}`);
    assert.equal(r.status, 404, m);
    assert.match(r.corpo.erro, ASCII);
  }
  for (const rota of ["agenda", "opcoes", "indicadores"]) assert.equal(chamar("GET", `${API}/${rota}`, undefined, { papel: "farmacia" }).status, 403, rota);
  const f04 = chamar("GET", `${API}/agenda`, undefined, { filial: "04" }).corpo;
  assert.deepEqual([f04.ambulatorio, f04.medicos], [false, []]);
});

test("POST /consultas: marca (201, valor da tabela, auditoria sem acento); horario ocupado, mesmo horario em outra unidade e mesmo medico no dia = 409", () => {
  const { E, chamar } = sistemaAs("07:00");
  const data = proximoUtil(HOJE, 2);
  const f = ag.medicosDa(E, "03")[0], m01 = ag.medicosDa(E, "01")[0]; // m01 atende de manha
  const hora = livre(E, "03", f.matricula, data);
  const p = pacienteLivre(E, data, "Particular");
  const r = chamar("POST", API, { medico: f.matricula, prontuario: p.prontuario, data, hora });
  assert.equal(r.status, 201);
  assert.match(r.corpo.numero, /^\d{6}$/);
  const c = r.corpo.consulta;
  assert.deepEqual([c.status, c.tipo, c.convenio, c.valor, c.cobranca, c.especialidade], ["agendada", "primeira", "Particular", 300, "particular", f.especialidade]);
  assert.deepEqual(c.acoes, { confirmar: true, chegada: false, atender: false, falta: false, cancelar: true });
  assert.match(E.auditoria[0].resumo, new RegExp(`^Consulta ${r.corpo.numero} marcada`));
  assert.match(E.auditoria[0].resumo, ASCII);
  assert.match(r.corpo.mensagem, ASCII);

  // Horário ocupado
  const q = pacienteLivre(E, data, "", [p.prontuario]);
  const dup = chamar("POST", API, { medico: f.matricula, prontuario: q.prontuario, data, hora });
  assert.equal(dup.status, 409);
  assert.equal(dup.corpo.numero, r.corpo.numero);
  // Mesmo paciente com o mesmo médico no mesmo dia (outro horário)
  assert.equal(chamar("POST", API, { medico: f.matricula, prontuario: p.prontuario, data, hora: livre(E, "03", f.matricula, data, hora) }).status, 409);
  // Paciente marcado na 01 e depois na 03 no mesmo horário: 409 (o paciente é do complexo)
  const g = ag.medicosDa(E, "03")[1];
  const comum = ag.horarios(E, m01, data).map(x => x.hora).find(x => !E.consultas.some(k => k.data === data && k.hora === x && k.status !== "cancelada" &&
    ((k.filial === "01" && k.medico === m01.matricula) || (k.filial === "03" && k.medico === g.matricula))));
  assert.ok(comum, "horario livre nos dois medicos");
  assert.equal(chamar("POST", API, { medico: m01.matricula, prontuario: q.prontuario, data, hora: comum }, { filial: "01" }).status, 201);
  const cruzado = chamar("POST", API, { medico: g.matricula, prontuario: q.prontuario, data, hora: comum });
  assert.equal(cruzado.status, 409);
  assert.match(cruzado.corpo.erro, /unidade 01/);
});

test("POST /consultas: 400 corpo, 404 medico de fora, 422 regra (data, dia util, grade, horario passado, paciente, convenio, tipo); recusa nao grava nada", () => {
  const { E, chamar } = sistemaAs("10:00");
  const f = ag.medicosDa(E, "03")[0];
  const data = proximoUtil(HOJE);
  const p = pacienteLivre(E, data, "Plano Modelo Saúde");
  const base = { medico: f.matricula, prontuario: p.prontuario, data, hora: livre(E, "03", f.matricula, data) };
  const enfermeira = E.funcionarios.find(x => x.filial === "03" && x.funcao === "0001");
  const passado = ag.horarios(E, f, HOJE).map(h => h.hora).find(h => h < "10:00");
  const antes = { seq: E.seq.AMB, n: E.consultas.length, aud: E.auditoria.length };
  const casos = [
    [undefined, 400], ["texto", 400], [[], 400], [{ ...base, medico: undefined }, 400], [{ ...base, prontuario: " " }, 400],
    [{ ...base, hora: 820 }, 400], [{ ...base, hora: "8:20" }, 400], [{ ...base, data: "04/12/2026" }, 400], [{ ...base, data: "2026-02-30" }, 400],
    [{ ...base, tipo: 1 }, 400], [{ ...base, convenio: 5 }, 400],
    [{ ...base, medico: "999999" }, 404], [{ ...base, medico: "__proto__" }, 404], [{ ...base, medico: "constructor" }, 404],
    [{ ...base, medico: ag.medicosDa(E, "01")[0].matricula }, 404],
    [{ ...base, medico: enfermeira.matricula }, 422], [{ ...base, tipo: "urgencia" }, 422],
    [{ ...base, data: somaDias(HOJE, -1) }, 422], [{ ...base, data: somaDias(HOJE, 61) }, 422], [{ ...base, data: SABADO }, 422],
    [{ ...base, hora: "08:10" }, 422], [{ ...base, hora: "07:40" }, 422], [{ ...base, hora: "12:00" }, 422], [{ ...base, hora: "17:00" }, 422],
    [{ ...base, data: HOJE, hora: passado }, 422],
    [{ ...base, prontuario: "999999" }, 422], [{ ...base, prontuario: "toString" }, 422],
    [{ ...base, convenio: "Convênio Exemplo" }, 422], [{ ...base, convenio: "Plano Inexistente" }, 422]
  ];
  for (const [corpo, st] of casos) {
    const r = chamar("POST", API, corpo);
    assert.equal(r.status, st, JSON.stringify(corpo));
    assert.match(r.corpo.erro, ASCII);
  }
  assert.deepEqual({ seq: E.seq.AMB, n: E.consultas.length, aud: E.auditoria.length }, antes, "recusa nao gasta numero nem grava");
  // Convênio é opcional; quem tem convênio pode optar por particular (sem acento e minúsculo também)
  const r = chamar("POST", API, { ...base, convenio: "particular" });
  assert.equal(r.status, 201);
  assert.deepEqual([r.corpo.consulta.convenio, r.corpo.consulta.valor], ["Particular", 300]);
  const r2 = chamar("POST", API, { ...base, medico: ag.medicosDa(E, "03")[1].matricula, hora: livre(E, "03", ag.medicosDa(E, "03")[1].matricula, data, base.hora), convenio: "plano modelo saude" });
  assert.equal(r2.status, 201);
  assert.deepEqual([r2.corpo.consulta.convenio, r2.corpo.consulta.valor], ["Plano Modelo Saúde", 180]);
});

test("retorno: sem cobranca ate 30 dias da consulta atendida com o mesmo medico (um por consulta); fora disso, cobrado", () => {
  const { E, chamar } = sistemaAs("07:00");
  const [f, g] = ag.medicosDa(E, "03");
  const p = E.pacientes.find(x => x.convenio === "Particular" && !E.consultas.some(c => c.prontuario === x.prontuario && c.data >= somaDias(HOJE, -31)));
  assert.ok(p);
  E.consultas.push({ filial: "03", numero: "990001", data: somaDias(HOJE, -20), hora: "08:00", medico: f.matricula, prontuario: p.prontuario,
                     convenio: "Particular", tipo: "primeira", status: "atendida", valor: 300 });
  const marca = (medico, d, depois = "") => chamar("POST", API, { medico, prontuario: p.prontuario, data: d, hora: livre(E, "03", medico, d, depois), tipo: "retorno" });
  const d1 = proximoUtil(HOJE), d2 = proximoUtil(HOJE, 2), d3 = proximoUtil(HOJE, 3);
  const r1 = marca(f.matricula, d1);
  assert.equal(r1.status, 201);
  assert.deepEqual([r1.corpo.consulta.valor, r1.corpo.consulta.origem, r1.corpo.consulta.retornoGratuito], [0, "990001", true]);
  assert.match(r1.corpo.mensagem, /sem cobranca/);
  // Segundo retorno da mesma consulta: cobrado
  const r2 = marca(f.matricula, d2);
  assert.deepEqual([r2.status, r2.corpo.consulta.valor, r2.corpo.consulta.retornoGratuito], [201, 300, false]);
  assert.match(r2.corpo.mensagem, /cobrado/);
  // Retorno com outro médico: cobrado
  const r3 = marca(g.matricula, d1, r1.corpo.consulta.hora); // outro horário: no mesmo, o paciente já está com f
  assert.deepEqual([r3.status, r3.corpo.consulta.valor], [201, 300]);
  // Cancelar o retorno gratuito devolve o direito
  assert.equal(chamar("POST", `${API}/${r1.corpo.numero}/cancelar`, { motivo: "Paciente pediu para remarcar" }).status, 200);
  assert.equal(marca(f.matricula, d3).corpo.consulta.valor, 0);

  // Limite de 30 dias (regra pura), primeira consulta e retorno gratuito não geram direito
  const q = E.pacientes.find(x => x.prontuario !== p.prontuario && !E.consultas.some(c => c.prontuario === x.prontuario && c.medico === f.matricula));
  E.consultas.push({ filial: "03", numero: "990002", data: somaDias(HOJE, -29), hora: "08:00", medico: f.matricula, prontuario: q.prontuario,
                     convenio: "SUS", tipo: "primeira", status: "atendida", valor: 0 });
  const v = (data, tipo = "retorno", convenio = "Particular") => ag.valorDa(E, { filial: "03", medico: f.matricula, prontuario: q.prontuario, data, tipo, convenio });
  assert.deepEqual(v(somaDias(HOJE, 1)), { valor: 0, origem: "990002" });          // 30 dias
  assert.deepEqual(v(somaDias(HOJE, 2)), { valor: 300, origem: "" });             // 31 dias
  assert.deepEqual(v(somaDias(HOJE, 1), "primeira"), { valor: 300, origem: "" });
  consulta(E, "990002").origem = "990001"; // ela mesma um retorno gratuito
  assert.equal(v(somaDias(HOJE, 1)).valor, 300);
});

test("fluxo particular: confirmar, chegada (so no dia), atender (so depois da chegada) gera titulo a receber (201)", () => {
  const { E, chamar } = sistemaAs("08:00");
  const f = ag.medicosDa(E, "03")[0];
  const hora = livre(E, "03", f.matricula, HOJE, "08:00");
  const p = pacienteLivre(E, HOJE, "Particular");
  const n = chamar("POST", API, { medico: f.matricula, prontuario: p.prontuario, data: HOJE, hora }).corpo.numero;
  const post = (acao, corpo) => chamar("POST", `${API}/${n}/${acao}`, corpo);
  assert.equal(post("atender").status, 409, "antes da chegada");
  assert.equal(post("falta").status, 422, "antes do horario");
  let r = post("confirmar");
  assert.deepEqual([r.status, r.corpo.status], [200, "confirmada"]);
  assert.equal(post("confirmar").status, 409);
  r = post("chegada");
  assert.deepEqual([r.status, r.corpo.status, r.corpo.consulta.chegada], [200, "chegou", "08:00"]);
  assert.deepEqual(r.corpo.consulta.acoes, { confirmar: false, chegada: false, atender: true, falta: false, cancelar: false });
  for (const [acao, corpo] of [["chegada"], ["falta"], ["confirmar"], ["cancelar", { motivo: "Teste" }]]) {
    const x = post(acao, corpo);
    assert.equal(x.status, 409, acao);
    assert.match(x.corpo.erro, ASCII);
  }
  const se1 = E.se1.length;
  r = post("atender");
  assert.equal(r.status, 201);
  assert.equal(r.corpo.cobranca, "particular");
  const t = E.se1.find(x => x.numero === r.corpo.titulo.numero);
  assert.equal(E.se1.length, se1 + 1);
  assert.deepEqual([t.filial, t.cliente, t.prontuario, t.valor, t.saldo, t.emissao, t.vencimento], ["03", p.nome, p.prontuario, 300, 300, HOJE, somaDias(HOJE, 5)]);
  assert.equal(t.origem, `Consulta ${n}`);
  assert.deepEqual([consulta(E, n).status, consulta(E, n).titulo], ["atendida", t.numero]);
  assert.match(E.auditoria[0].resumo, new RegExp(`titulo a receber ${t.numero}`));
  assert.equal(post("atender").status, 409);
  assert.equal(chamar("POST", `${API}/999999/chegada`).status, 404);
  assert.equal(chamar("POST", `${API}/${n}/chegada`, undefined, { filial: "01" }).status, 404, "consulta de outra unidade");
});

test("atender convenio, SUS e retorno gratuito: 200 sem titulo (convenio vai para o faturamento; SUS sem cobranca)", () => {
  const { E, chamar } = sistemaAs("08:00");
  const f = ag.medicosDa(E, "03")[2];
  const se1 = E.se1.length;
  let depois = "08:00";
  for (const [conv, cobranca, valor] of [["Plano Modelo Saúde", "convenio", 180], ["Convênio Exemplo", "convenio", 150], ["SUS", "sus", 0]]) {
    const hora = livre(E, "03", f.matricula, HOJE, depois);
    depois = hora;
    const p = pacienteLivre(E, HOJE, conv);
    const n = chamar("POST", API, { medico: f.matricula, prontuario: p.prontuario, data: HOJE, hora }).corpo.numero;
    assert.equal(chamar("POST", `${API}/${n}/chegada`).status, 200);
    const r = chamar("POST", `${API}/${n}/atender`);
    assert.deepEqual([r.status, r.corpo.cobranca, r.corpo.titulo, r.corpo.consulta.valor], [200, cobranca, null, valor], conv);
    assert.match(r.corpo.mensagem, cobranca === "sus" ? /SUS/ : /faturamento do convenio/);
  }
  // Retorno gratuito de particular: atendido sem título
  const p = E.pacientes.find(x => x.convenio === "Particular" && !E.consultas.some(c => c.prontuario === x.prontuario && c.data === HOJE));
  E.consultas.push({ filial: "03", numero: "990003", data: somaDias(HOJE, -7), hora: "08:00", medico: f.matricula, prontuario: p.prontuario,
                     convenio: "Particular", tipo: "primeira", status: "atendida", valor: 300 });
  const n = chamar("POST", API, { medico: f.matricula, prontuario: p.prontuario, data: HOJE, hora: livre(E, "03", f.matricula, HOJE, depois), tipo: "retorno" }).corpo.numero;
  chamar("POST", `${API}/${n}/chegada`);
  const r = chamar("POST", `${API}/${n}/atender`);
  assert.deepEqual([r.status, r.corpo.titulo, r.corpo.consulta.valor], [200, null, 0]);
  assert.equal(E.se1.length, se1, "nenhum titulo");
});

test("falta so depois do horario e sem chegada; cancelar com motivo e so antes do horario; o horario cancelado fica livre", () => {
  const { E, chamar, em } = sistemaAs("08:00");
  const as10 = em("10:00");
  const f = ag.medicosDa(E, "03")[1];
  const p = pacienteLivre(E, HOJE, "SUS"), q = pacienteLivre(E, HOJE, "", [p.prontuario]);
  const h9 = livre(E, "03", f.matricula, HOJE, "08:20"), h11 = livre(E, "03", f.matricula, HOJE, "10:40");
  assert.ok(h9 < "10:00" && h11 > "10:00");
  const n9 = chamar("POST", API, { medico: f.matricula, prontuario: p.prontuario, data: HOJE, hora: h9 }).corpo.numero;
  const n11 = chamar("POST", API, { medico: f.matricula, prontuario: q.prontuario, data: HOJE, hora: h11 }).corpo.numero;
  // 10h: a das 9h já passou (não cancela; falta sim); a das 11h ainda não (cancela; falta não)
  assert.equal(as10("POST", `${API}/${n9}/cancelar`, { motivo: "Tarde demais" }).status, 422);
  assert.equal(as10("POST", `${API}/${n9}/confirmar`).status, 422);
  assert.equal(as10("POST", `${API}/${n11}/falta`).status, 422);
  const fx = as10("POST", `${API}/${n9}/falta`);
  assert.deepEqual([fx.status, fx.corpo.status], [200, "faltou"]);
  assert.equal(as10("POST", `${API}/${n9}/falta`).status, 409);
  assert.equal(as10("POST", `${API}/${n9}/chegada`).status, 409);
  // Cancelar: 400 sem motivo, 422 motivo longo, 200; depois 409
  assert.equal(as10("POST", `${API}/${n11}/cancelar`, {}).status, 400);
  assert.equal(as10("POST", `${API}/${n11}/cancelar`, { motivo: "   " }).status, 400);
  assert.equal(as10("POST", `${API}/xyz/cancelar`).status, 400, "corpo antes do 404");
  assert.equal(as10("POST", `${API}/${n11}/cancelar`, { motivo: "x".repeat(121) }).status, 422);
  const c = as10("POST", `${API}/${n11}/cancelar`, { motivo: "Paciente pediu para remarcar" });
  assert.deepEqual([c.status, c.corpo.consulta.status, c.corpo.consulta.canceladaEm, c.corpo.consulta.motivoCancelamento],
    [200, "cancelada", HOJE, "Paciente pediu para remarcar"]);
  assert.equal(as10("POST", `${API}/${n11}/cancelar`, { motivo: "De novo" }).status, 409);
  assert.equal(as10("POST", `${API}/${n11}/falta`).status, 409);
  const ag10 = as10("GET", `${API}/agenda?medico=${f.matricula}`).corpo;
  assert.equal(ag10.medicos[0].horarios.find(h => h.hora === h11).situacao, "livre");
  assert.ok(ag10.canceladas.some(x => x.numero === n11));
  assert.equal(as10("POST", API, { medico: f.matricula, prontuario: q.prontuario, data: HOJE, hora: h11 }).status, 201, "horario livre de novo");
  // Consulta de amanhã: chegada e falta ainda não
  const amanha = proximoUtil(HOJE);
  const na = chamar("POST", API, { medico: f.matricula, prontuario: p.prontuario, data: amanha, hora: livre(E, "03", f.matricula, amanha) }).corpo.numero;
  assert.equal(as10("POST", `${API}/${na}/chegada`).status, 422);
  assert.equal(as10("POST", `${API}/${na}/falta`).status, 422);
  // A consulta de dia anterior sem desfecho (semente): chegada e cancelamento não, falta sim
  const sem = E.consultas.find(x => x.data < HOJE && ATIVAS.includes(x.status));
  assert.equal(as10("POST", `${API}/${sem.numero}/chegada`, undefined, { filial: sem.filial }).status, 422);
  assert.equal(as10("POST", `${API}/${sem.numero}/cancelar`, { motivo: "Tarde" }, { filial: sem.filial }).status, 422);
  assert.equal(as10("POST", `${API}/${sem.numero}/falta`, undefined, { filial: sem.filial }).status, 200);
  assert.ok(!ag.alertas(E, "03", HOJE).some(a => /sem desfecho/.test(a.texto)), "alerta de sem desfecho some");
});

test("RH: medico afastado nao tem horario; o que ja estava marcado vira alerta, chegada e falta recusadas, cancelamento a qualquer hora", () => {
  const { E, chamar, em } = sistemaAs("07:00");
  const f = ag.medicosDa(E, "03")[1];
  const dia = proximoUtil(HOJE);
  const p = pacienteLivre(E, dia, "Particular");
  const n = chamar("POST", API, { medico: f.matricula, prontuario: p.prontuario, data: dia, hora: livre(E, "03", f.matricula, dia) }).corpo.numero;
  assert.ok(!ag.alertas(E, "03", HOJE).some(a => /médico ausente/.test(a.texto)));
  const af = chamar("POST", `/api/hm/v1/funcionarios/${f.matricula}/afastamentos`, { tipo: "doenca", inicio: HOJE, dias: diasEntre(HOJE, dia) + 1 }, { papel: "rh" });
  assert.equal(af.status, 201);

  // Agenda do dia: sem horário; as consultas marcadas aparecem fora da grade, para remarcar
  const m = chamar("GET", `${API}/agenda?data=${dia}&medico=${f.matricula}`).corpo.medicos[0];
  assert.deepEqual([m.ausencia, m.vagas, m.livres], ["afastado", 0, 0]);
  assert.ok(m.horarios.length && m.horarios.every(h => h.situacao === "ocupado" && h.foraDaGrade && h.consulta.ausenciaMedico === "afastado"));
  const r = chamar("POST", API, { medico: f.matricula, prontuario: pacienteLivre(E, dia, "", [p.prontuario]).prontuario, data: dia, hora: "08:00" });
  assert.equal(r.status, 422);
  assert.match(r.corpo.erro, /afastado/);
  assert.equal(chamar("POST", `${API}/${n}/confirmar`).status, 422);

  // Alerta: crítico (há consulta dele hoje), com a contagem das consultas a remarcar
  const aRemarcar = E.consultas.filter(c => c.filial === "03" && c.medico === f.matricula && ATIVAS.includes(c.status) && c.data >= HOJE && c.data <= dia);
  const al = ag.alertas(E, "03", HOJE).find(a => /médico ausente/.test(a.texto));
  assert.ok(al && aRemarcar.length >= 2);
  assert.equal(al.tom, "critico");
  assert.match(al.texto, new RegExp(`^${aRemarcar.length} consulta`));
  assert.match(al.texto, new RegExp(f.nome));
  // o painel mostra o alerta a todos os perfis: motivo de saúde não aparece (LGPD)
  assert.match(al.texto, /indisponível/);
  assert.doesNotMatch(al.texto, /afastamento|doen|ASO/);
  assert.equal(chamar("GET", `${API}/indicadores`).corpo.pendentes.medicoAusente, aRemarcar.length);

  // Hoje: chegada recusada; às 17h a falta também (não é do paciente), mas o cancelamento passa
  const deHoje = aRemarcar.find(c => c.data === HOJE);
  assert.equal(chamar("POST", `${API}/${deHoje.numero}/chegada`).status, 422);
  const as17 = em("17:00");
  assert.equal(as17("POST", `${API}/${deHoje.numero}/falta`).status, 422);
  for (const c of aRemarcar) assert.equal(as17("POST", `${API}/${c.numero}/cancelar`, { motivo: "Medico afastado: remarcar" }).status, 200, c.numero);
  assert.ok(!ag.alertas(E, "03", HOJE).some(a => /médico ausente/.test(a.texto)), "alerta some depois de remarcar");
  // Ocupação: o médico ausente não conta vaga
  const oc = ag.ocupacao(E, "03", HOJE, 1);
  assert.equal(oc.vagas, 2 * 24 + 12);
});

test("alertas e indicadores: faltas acima de 20% na 01, numeros conferidos, painel e faculdade vazia", () => {
  const { E, chamar } = sistemaAs("07:00");
  for (const filial of ["01", "02", "03"]) {
    const desde = somaDias(HOJE, -30);
    const ds = E.consultas.filter(c => c.filial === filial && c.data >= desde && c.data <= HOJE && ["atendida", "faltou"].includes(c.status));
    const faltas = ds.filter(c => c.status === "faltou").length, taxa = arred((faltas / ds.length) * 100, 1);
    const ind = Object.fromEntries(ag.indicadores(E, filial, HOJE).map(i => [i.rotulo, i]));
    assert.equal(ind["Faltas em consultas (30 dias)"].valor, taxa, filial);
    assert.equal(ind["Faltas em consultas (30 dias)"].formato, "pct");
    assert.equal(ind["Consultas hoje"].valor, E.consultas.filter(c => c.filial === filial && c.data === HOJE && c.status !== "cancelada").length);
    const oc = ag.ocupacao(E, filial, HOJE);
    const marcadas = E.consultas.filter(c => c.filial === filial && c.data >= HOJE && c.data <= somaDias(HOJE, 6) && c.status !== "cancelada").length;
    assert.equal(oc.marcadas, marcadas, filial);
    assert.equal(ind["Agenda ocupada (7 dias)"].valor, arred((marcadas / oc.vagas) * 100, 1));
    for (const i of Object.values(ind)) assert.equal(i.valor, Math.round(i.valor * 100) / 100, i.rotulo);
    const alto = ds.length >= 10 && taxa >= 20;
    assert.equal(ag.alertas(E, filial, HOJE).some(a => /Faltas em/.test(a.texto)), alto, filial);
    assert.equal(ind["Faltas em consultas (30 dias)"].tom, alto ? "atencao" : "", filial);
  }
  assert.ok(ag.alertas(E, "01", HOJE).some(a => /Faltas em/.test(a.texto)), "a 01 da semente tem faltas altas");
  assert.ok(ag.alertas(E, "03", HOJE).some(a => /sem desfecho/.test(a.texto) && a.link.startsWith("#/agenda/dia/")));
  assert.deepEqual([ag.alertas(E, "04", HOJE), ag.indicadores(E, "04", HOJE)], [[], []]);

  const p = chamar("GET", "/api/hm/v1/painel", undefined, { papel: "gestor", filial: "01" }).corpo;
  assert.ok(p.alertas.some(a => a.dominio === "agenda" && a.modulo === "Ambulatório"));
  assert.ok(p.indicadores.some(i => i.dominio === "agenda" && i.rotulo === "Consultas hoje"));

  const r = chamar("GET", `${API}/indicadores`, undefined, { papel: "financeiro" }).corpo;
  assert.equal(r.porMedico.length, 4);
  assert.equal(r.faltas.taxa, ag.faltas(E, "03", HOJE).taxa);
  assert.equal(r.ocupacao.porDia.length, 7);
  const atendidas = E.consultas.filter(c => c.filial === "03" && c.status === "atendida" && c.data >= somaDias(HOJE, -30));
  assert.equal(r.faturamento.particular, arred(atendidas.filter(c => c.convenio === "Particular").reduce((s, c) => s + c.valor, 0)));
  assert.equal(r.faturamento.porConvenio.reduce((s, x) => s + x.consultas, 0), atendidas.length);
  assert.equal(r.pendentes.semDesfecho, 1);
});

test("perfis e contrato: assistencial grava, financeiro so le, farmacia nada; 9 rotas com descricao ASCII; transacao desfaz", () => {
  const { E, chamar, catalogo } = sistemaAs("08:00");
  const rotas = catalogo().filter(r => r.dominio === "agenda");
  assert.equal(rotas.length, 9);
  for (const r of rotas) {
    assert.match(r.descricao, /^[\x20-\x7e]*$/, r.descricao);
    assert.ok(r.papeis.includes("assistencial"), r.caminho);
    assert.equal(r.metodo === "GET", r.papeis.includes("financeiro"), r.caminho);
  }
  const f = ag.medicosDa(E, "03")[3];
  const data = proximoUtil(HOJE);
  const corpo = { medico: f.matricula, prontuario: pacienteLivre(E, data).prontuario, data, hora: livre(E, "03", f.matricula, data) };
  assert.equal(chamar("POST", API, corpo, { papel: "financeiro" }).status, 403);
  assert.equal(chamar("POST", API, corpo, { papel: "farmacia" }).status, 403);
  const n = chamar("POST", API, corpo, { papel: "gestor" }).corpo.numero;
  assert.ok(n);
  assert.equal(chamar("POST", `${API}/${n}/confirmar`, undefined, { papel: "financeiro" }).status, 403);

  // Transação: o atendimento recusado no meio (paciente sumiu do cadastro) não deixa rastro
  const chegou = E.consultas.find(c => c.filial === "03" && c.status === "chegou");
  const pac = E.pacientes.findIndex(x => x.prontuario === chegou.prontuario);
  const [removido] = E.pacientes.splice(pac, 1);
  const antes = JSON.stringify({ c: E.consultas, se1: E.se1, seq: E.seq });
  const r = chamar("POST", `${API}/${chegou.numero}/atender`);
  assert.equal(r.status, 422);
  assert.equal(JSON.stringify({ c: E.consultas, se1: E.se1, seq: E.seq }), antes);
  E.pacientes.splice(pac, 0, removido);
  assert.ok([200, 201].includes(chamar("POST", `${API}/${chegou.numero}/atender`).status));
});

test("busca global: consultas da unidade por nome do paciente, prontuario ou numero; perfil sem acesso nao ve", () => {
  const { E } = sistemaAs("07:00");
  const c = E.consultas.find(x => x.filial === "03" && x.data === HOJE && x.status !== "cancelada");
  const p = E.pacientes.find(x => x.prontuario === c.prontuario);
  const porNome = ag.buscar(E, "03", p.nome.split(" ")[0].normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase(), "assistencial");
  assert.ok(porNome.some(x => x.link === `#/agenda/dia/${c.data}/${c.medico}`));
  assert.ok(ag.buscar(E, "03", c.numero, "financeiro").length === 1);
  assert.ok(ag.buscar(E, "03", c.prontuario, "gestor").every(x => x.tipo === "Consulta"));
  assert.deepEqual(ag.buscar(E, "03", c.numero, "farmacia"), []);
  assert.deepEqual(ag.buscar(E, "04", c.numero, "gestor"), []);
});

test("busca global: prontuario e numero da consulta sem os zeros (\"53\" = \"000053\"), como na busca de pacientes", () => {
  const { E, chamar } = sistema();
  const c = E.consultas.find(x => x.filial === "01" && x.status !== "cancelada" && Number(x.prontuario) >= 10 && Number(x.numero) >= 10);
  const busca = q => chamar("GET", `/api/hm/v1/busca?q=${q}`, undefined, { papel: "assistencial" }).corpo.resultados.filter(x => x.dominio === "agenda");
  assert.ok(busca(String(Number(c.prontuario))).length > 0, "antes: o paciente aparecia e as consultas dele nao");
  assert.ok(busca(String(Number(c.numero))).some(x => x.detalhe.startsWith(c.numero)));
});
