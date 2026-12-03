// RH: escala 12x36, férias, afastamento, desligamento, folha e as integrações com o financeiro.
import { test } from "node:test";
import assert from "node:assert/strict";
import { sistema, HOJE } from "./ajuda.js";
import { calcInss, calcIrrf, tabelaDoAno, quintoDiaUtil, dia20, plantao, ausencia, turnosDe, periodos } from "../js/dominios/rh.js";
import { somaDias, diaSemana, idade } from "../js/nucleo/datas.js";

const RH = { papel: "rh" };
const ASCII = /^[\x20-\x7e\n]*$/;
const post = (chamar, url, corpo, ctx = RH) => chamar("POST", url, corpo, ctx);
// Primeira segunda-feira a partir de uma data (férias de quem faz 44h não começam na sexta nem no sábado)
const segunda = d => { while (diaSemana(d) !== 1) d = somaDias(d, 1); return d; };

test("tabelas 2026: INSS progressivo, IRRF com o redutor da Lei 15.270 e vencimentos", () => {
  const t = tabelaDoAno(2026);
  assert.equal(calcInss(3000, t), 248.6);                       // 121,58 + 115,37 + 11,66
  assert.equal(calcInss(20000, t), calcInss(8475.55, t));       // teto
  assert.equal(calcIrrf(4800, calcInss(4800, t), t), 0);        // até R$ 5.000: zera
  assert.equal(calcIrrf(6000, calcInss(6000, t), t), 385.1);    // 564,85 - (978,62 - 0,133145 x 6.000)
  assert.ok(calcIrrf(9000, calcInss(9000, t), t) > 1000);       // acima de R$ 7.350: sem redutor
  assert.equal(quintoDiaUtil("2026-12"), "2026-12-05");         // sábado conta como dia útil
  assert.equal(dia20("2026-12"), "2026-12-18");                 // dia 20 é domingo: antecipa
});

test("semente: folha do mes anterior fechada com as guias no contas a pagar; LGPD no salario e no holerite", () => {
  const { E, chamar } = sistema();
  assert.equal(E.folhas.length, 4);
  const foto = E.folhas.find(f => f.filial === "01");
  const forn = foto.titulos.map(t => E.se2.find(x => x.numero === t.numero).fornecedor).sort();
  assert.deepEqual(forn, ["000006", "000007", "000008", "000009"]);
  const assist = chamar("GET", "/api/hm/v1/funcionarios", undefined, { papel: "assistencial" });
  assert.equal(assist.status, 200);
  assert.ok(assist.corpo.funcionarios.every(f => f.salario === undefined));
  assert.ok(chamar("GET", "/api/hm/v1/funcionarios", undefined, RH).corpo.funcionarios.every(f => f.salario > 0));
  const fin = chamar("GET", `/api/hm/v1/folha?competencia=${foto.competencia}`, undefined, { papel: "financeiro" });
  assert.equal(fin.status, 200);
  assert.equal(fin.corpo.status, "fechada");
  assert.equal(fin.corpo.holerites, undefined);
  assert.ok(chamar("GET", `/api/hm/v1/folha?competencia=${foto.competencia}`, undefined, RH).corpo.holerites.length > 10);
  assert.equal(chamar("GET", "/api/hm/v1/folha", undefined, { papel: "farmacia" }).status, 403);
});

// Buraco que a semente abre: técnico da UTI afastado (hoje ou amanhã, conforme a paridade)
function buracoUti(E) {
  const af = E.afastamentos.find(a => a.filial === "01" && a.dias === 5);
  const f = E.funcionarios.find(x => x.filial === "01" && x.matricula === af.matricula);
  const data = [HOJE, somaDias(HOJE, 1)].find(d => plantao(E, "01", f.centroCusto, d, f.plantao.turno).faltam.tecnico > 0);
  return { f, data, setor: f.centroCusto, turno: f.plantao.turno };
}

test("escala: afastamento abre buraco, candidatos com motivo, plantao extra cobre e o segundo da 409", () => {
  const { E, chamar } = sistema();
  const { data, setor, turno } = buracoUti(E);
  assert.ok(data, "a semente deixa um plantao descoberto na UTI");
  const c = chamar("GET", `/api/hm/v1/escala/candidatos?setor=${setor}&data=${data}&turno=${turno}&grupo=tecnico`, undefined, { papel: "assistencial" });
  assert.equal(c.status, 200);
  const livres = c.corpo.candidatos.filter(x => x.disponivel);
  assert.ok(livres.length >= 2);
  assert.ok(c.corpo.candidatos.some(x => /art\. 66/.test(x.motivo)), "alguem barrado pela interjornada de 11h");
  const corpo = { setor, data, turno, matricula: livres[0].matricula };
  const r = post(chamar, "/api/hm/v1/escala/plantoes", corpo, { papel: "assistencial" });
  assert.equal(r.status, 201, JSON.stringify(r.corpo));
  assert.equal(r.corpo.plantao.descoberto, false);
  assert.equal(post(chamar, "/api/hm/v1/escala/plantoes", { ...corpo, matricula: livres[1].matricula }).status, 409);
  assert.equal(post(chamar, "/api/hm/v1/escala/plantoes", corpo).status, 409); // já está no plantão
  assert.equal(post(chamar, "/api/hm/v1/escala/plantoes", corpo, { papel: "farmacia" }).status, 403);
});

test("escala: interjornada de 11h, troca so na mesma funcao e ASO vencido barra", () => {
  const { E, chamar } = sistema();
  // técnico que faz o diurno de hoje não pode emendar o noturno de hoje (0h de descanso)
  const diurno = plantao(E, "01", "120101", HOJE, "D").presentes.find(p => p.grupo === "tecnico");
  const noturno = plantao(E, "01", "120101", HOJE, "N").presentes.find(p => p.grupo === "tecnico");
  const r = post(chamar, "/api/hm/v1/escala/plantoes", { setor: "120101", data: HOJE, turno: "N", matricula: diurno.matricula, substitui: noturno.matricula });
  assert.equal(r.status, 422);
  assert.match(r.corpo.erro, /art\. 66/);
  // enfermeiro no lugar de técnico: não
  const enf = E.funcionarios.find(f => f.filial === "01" && f.funcao === "0001" && f.plantao.turno === "N" && !plantao(E, "01", f.centroCusto, HOJE, "N").presentes.some(p => p.matricula === f.matricula));
  assert.equal(post(chamar, "/api/hm/v1/escala/plantoes", { setor: "120101", data: HOJE, turno: "N", matricula: enf.matricula, substitui: noturno.matricula }).status, 422);
  // troca válida: técnico noturno de folga hoje entra no lugar de um técnico do noturno
  const folga = E.funcionarios.find(f => f.filial === "01" && f.funcao === "0002" && f.plantao && f.plantao.turno === "N" &&
    f.centroCusto === "120101" && !ausencia(E, f, HOJE) && !plantao(E, "01", "120101", HOJE, "N").presentes.some(p => p.matricula === f.matricula));
  const t = post(chamar, "/api/hm/v1/escala/plantoes", { setor: "120101", data: HOJE, turno: "N", matricula: folga.matricula, substitui: noturno.matricula });
  assert.equal(t.status, 201, JSON.stringify(t.corpo));
  assert.ok(t.corpo.plantao.ausentes.some(a => a.matricula === noturno.matricula && a.motivo === "trocou o plantao"));
  // 02: técnico com ASO vencido não assume plantão
  const vencido = E.funcionarios.find(f => f.filial === "02" && f.aso.validade < HOJE);
  const dia = [HOJE, somaDias(HOJE, 1)].find(d => !plantao(E, "02", vencido.centroCusto, d, vencido.plantao.turno).presentes.some(p => p.matricula === vencido.matricula) &&
    !plantao(E, "02", vencido.centroCusto, d, vencido.plantao.turno).ausentes.some(p => p.matricula === vencido.matricula));
  const sai = plantao(E, "02", vencido.centroCusto, dia, vencido.plantao.turno).presentes.find(p => p.grupo === "tecnico");
  const c = chamar("GET", `/api/hm/v1/escala/candidatos?setor=${vencido.centroCusto}&data=${dia}&turno=${vencido.plantao.turno}&grupo=tecnico&substitui=${sai.matricula}`, undefined, { papel: "rh", filial: "02" });
  assert.match(c.corpo.candidatos.find(x => x.matricula === vencido.matricula).motivo, /ASO vencido/);
});

test("folha: plantao extra vira hora extra; fechar gera titulos e trava o mes; reabrir exclui os titulos", () => {
  const { E, chamar } = sistema();
  const { data, setor, turno } = buracoUti(E);
  const livre = chamar("GET", `/api/hm/v1/escala/candidatos?setor=${setor}&data=${data}&turno=${turno}&grupo=tecnico`, undefined, RH)
    .corpo.candidatos.find(x => x.disponivel);
  assert.equal(post(chamar, "/api/hm/v1/escala/plantoes", { setor, data, turno, matricula: livre.matricula }).status, 201);
  const comp = HOJE.slice(0, 7);
  const previa = chamar("GET", "/api/hm/v1/folha", undefined, RH).corpo;
  assert.equal(previa.status, "previa");
  const h = previa.holerites.find(x => x.matricula === livre.matricula);
  assert.ok(h.proventos.some(v => v.codigo === "004"), "hora extra do plantao extra");
  assert.equal(h.liquido, Math.round((h.bruto - h.inss - h.irrf) * 100) / 100);
  const antes = E.se2.length;
  const f = post(chamar, `/api/hm/v1/folha/${comp}/fechar`);
  assert.equal(f.status, 201, JSON.stringify(f.corpo));
  assert.equal(E.se2.length, antes + f.corpo.titulos.length);
  assert.equal(f.corpo.titulos.find(t => t.tipo === "liquido").vencimento, quintoDiaUtil(somaDias(comp + "-28", 10).slice(0, 7)));
  assert.equal(post(chamar, `/api/hm/v1/folha/${comp}/fechar`).status, 409);
  // mês fechado não aceita plantão extra
  const outro = buracoUti(sistema().E);
  assert.ok(outro);
  const dia = somaDias(HOJE, 2);
  const cand = E.funcionarios.find(x => x.filial === "01" && x.funcao === "0002");
  const r = post(chamar, "/api/hm/v1/escala/plantoes", { setor: "140101", data: dia, turno: "D", matricula: cand.matricula });
  if (dia.slice(0, 7) === comp) assert.equal(r.status, 409);
  assert.equal(post(chamar, "/api/hm/v1/folha/2099-01/fechar").status, 422);
  // reabrir: só a última, e só sem baixa
  assert.equal(post(chamar, `/api/hm/v1/folha/${comp}/reabrir`).status, 200);
  assert.equal(E.se2.length, antes);
  const nov = E.folhas.find(x => x.filial === "01");
  const pago = nov.titulos.some(tt => E.se2.find(t => t.numero === tt.numero).baixas.length);
  assert.equal(post(chamar, `/api/hm/v1/folha/${nov.competencia}/reabrir`).status, pago ? 409 : 200);
});

test("ferias: dobra do periodo vencido, regras de fracionamento, sexta-feira, titulo e cancelamento", () => {
  const { E, chamar } = sistema();
  const ferias = chamar("GET", "/api/hm/v1/ferias", undefined, RH).corpo;
  const venc = ferias.pendentes.find(p => p.situacao === "vencida");
  assert.ok(venc);
  const url = `/api/hm/v1/funcionarios/${venc.matricula}/ferias`;
  const ini = segunda(somaDias(HOJE, 31));
  const sexta = somaDias(ini, -3);
  assert.equal(post(chamar, url, { inicio: sexta, dias: 30 }).status, 422);           // CLT 134 §3
  assert.equal(post(chamar, url, { inicio: ini, dias: 4 }).status, 422);               // mínimo 5
  const r = post(chamar, url, { inicio: ini, dias: 30 });
  assert.equal(r.status, 201, JSON.stringify(r.corpo));
  assert.equal(r.corpo.ferias.diasDobro, 30);
  assert.ok(r.corpo.avisos.some(a => /em dobro/.test(a)));
  const t = E.se2.find(x => x.numero === r.corpo.ferias.titulo);
  assert.equal(t.fornecedor, "000006");
  assert.equal(t.vencimento, somaDias(ini, -2));                                        // CLT 145
  assert.equal(t.valor, r.corpo.ferias.liquido);
  // próximo período: 7 + 7 deixam 16; a terceira parte precisa usar o saldo todo
  const ini2 = segunda(somaDias(ini, 35)), ini3 = segunda(somaDias(ini2, 14)), ini4 = segunda(somaDias(ini3, 14));
  assert.equal(post(chamar, url, { inicio: ini2, dias: 7 }).status, 201);
  const quatorze = post(chamar, url, { inicio: ini3, dias: 10 });                       // sobrariam 13: nenhuma parte chegaria a 14
  assert.equal(quatorze.status, 422);
  assert.match(quatorze.corpo.erro, /14 dias/);
  assert.equal(post(chamar, url, { inicio: ini3, dias: 7 }).status, 201);
  const terceira = post(chamar, url, { inicio: ini4, dias: 10 });
  assert.equal(terceira.status, 422);
  assert.match(terceira.corpo.erro, /Terceira parte/);
  assert.equal(post(chamar, url, { inicio: ini4, dias: 16 }).status, 201);
  // cancelar: só antes de começar; o título sem baixa sai do contas a pagar
  const c = post(chamar, `/api/hm/v1/ferias/${r.corpo.numero}/cancelar`);
  assert.equal(c.status, 200);
  assert.ok(!E.se2.some(x => x.numero === r.corpo.ferias.titulo));
  assert.equal(post(chamar, `/api/hm/v1/ferias/${r.corpo.numero}/cancelar`).status, 409);
  const emGozo = ferias.programadas.find(p => p.emGozo);
  assert.equal(post(chamar, `/api/hm/v1/ferias/${emGozo.numero}/cancelar`).status, 409);
});

test("afastamento: INSS a partir do 16o dia (sai da folha), choque com ferias e estabilidade acidentaria", () => {
  const { E, chamar } = sistema();
  const adm = E.funcionarios.find(f => f.filial === "01" && f.funcao === "0009");
  const r = post(chamar, `/api/hm/v1/funcionarios/${adm.matricula}/afastamentos`, { tipo: "doenca", inicio: HOJE, dias: 20 });
  assert.equal(r.status, 201, JSON.stringify(r.corpo));
  assert.ok(r.corpo.avisos.some(a => /INSS/.test(a)));
  const h = chamar("GET", "/api/hm/v1/folha", undefined, RH).corpo.holerites.find(x => x.matricula === adm.matricula);
  const fimMes = somaDias(HOJE.slice(0, 8) + "01", 40).slice(0, 8) + "01";
  const ultimo = somaDias(fimMes, -1);
  const esperado = Math.max(0, Math.min(Number(ultimo.slice(8)), Number(somaDias(HOJE, 19).slice(8)) ) - Number(somaDias(HOJE, 15).slice(8)) + 1);
  assert.equal(h.diasINSS, esperado);
  assert.equal(post(chamar, `/api/hm/v1/funcionarios/${adm.matricula}/afastamentos`, { tipo: "doenca", inicio: somaDias(HOJE, 5), dias: 3 }).status, 409);
  assert.equal(post(chamar, `/api/hm/v1/funcionarios/${adm.matricula}/afastamentos`, { tipo: "maternidade", inicio: HOJE, dias: 60 }).status, 422);
  // acidente de trabalho com mais de 15 dias: 12 meses de estabilidade depois da volta
  const comp = E.funcionarios.find(f => f.filial === "01" && f.funcao === "0008");
  assert.equal(post(chamar, `/api/hm/v1/funcionarios/${comp.matricula}/afastamentos`, { tipo: "acidente", inicio: somaDias(HOJE, -28), dias: 20 }).status, 201);
  const sjc = post(chamar, `/api/hm/v1/funcionarios/${comp.matricula}/desligamento`, { data: HOJE, motivo: "sem-justa-causa" });
  assert.equal(sjc.status, 422);
  assert.match(sjc.corpo.erro, /Estabilidade acidentaria/);
  assert.equal(post(chamar, `/api/hm/v1/funcionarios/${comp.matricula}/desligamento`, { data: HOJE, motivo: "justa-causa" }).status, 201);
});

test("desligamento sem justa causa: aviso de 30 + 3 por ano, titulo em 10 dias e multa do FGTS", () => {
  const { E, chamar } = sistema();
  const f = E.funcionarios.find(x => x.filial === "01" && x.funcao === "0010");
  const r = post(chamar, `/api/hm/v1/funcionarios/${f.matricula}/desligamento`, { data: HOJE, motivo: "sem-justa-causa" });
  assert.equal(r.status, 201, JSON.stringify(r.corpo));
  const aviso = r.corpo.rescisao.verbas.find(v => /Aviso previo/.test(v.descricao));
  assert.match(aviso.referencia, new RegExp(`^${Math.min(90, 30 + 3 * idade(f.admissao, HOJE))} dias`));
  assert.equal(E.se2.find(t => t.numero === r.corpo.rescisao.titulo).vencimento, somaDias(HOJE, 10));
  assert.ok(r.corpo.rescisao.multaFgts > 0);
  assert.equal(post(chamar, `/api/hm/v1/funcionarios/${f.matricula}/desligamento`, { data: HOJE, motivo: "pedido" }).status, 409);
  assert.equal(post(chamar, `/api/hm/v1/funcionarios/${f.matricula}/ferias`, { inicio: segunda(somaDias(HOJE, 31)), dias: 10 }).status, 409);
});

test("admissao: piso, conselho, ASO admissional, 12x36 so com turno; entra na escala no primeiro plantao", () => {
  const { E, chamar } = sistema();
  const base = { nome: "Teste Admissao Silva", funcao: "0001", centroCusto: "120101", admissao: somaDias(HOJE, 1), salario: 5000,
                 jornada: "12x36", asoAdmissional: HOJE, registro: "COREN 123456", turno: "N", primeiroPlantao: somaDias(HOJE, 1), hepatiteB: true };
  const url = "/api/hm/v1/funcionarios";
  assert.equal(post(chamar, url, { ...base, salario: 3000 }).status, 422);
  assert.equal(post(chamar, url, { ...base, registro: "" }).status, 422);
  assert.equal(post(chamar, url, { ...base, turno: undefined }).status, 422);
  assert.equal(post(chamar, url, { ...base, asoAdmissional: somaDias(HOJE, 5) }).status, 422);
  assert.equal(post(chamar, url, { ...base, centroCusto: "190101" }).status, 422);       // setor sem escala 12x36
  assert.equal(post(chamar, url, base, { papel: "financeiro" }).status, 403);
  const r = post(chamar, url, base);
  assert.equal(r.status, 201, JSON.stringify(r.corpo));
  const p = plantao(E, "01", "120101", somaDias(HOJE, 1), "N");
  assert.ok(p.presentes.some(x => x.matricula === r.corpo.matricula));
  assert.ok(!plantao(E, "01", "120101", somaDias(HOJE, 2), "N").presentes.some(x => x.matricula === r.corpo.matricula)); // 12x36
});

test("credores da folha nao entram em compras nem em patrimonio", () => {
  const { chamar } = sistema();
  const r = chamar("POST", "/api/hm/v1/bens", { descricao: "Teste", grupo: "Mobiliario", centroCusto: "140101", aquisicao: HOJE,
                                                valor: 100, fornecedor: "000006" }, { papel: "financeiro" });
  assert.equal(r.status, 422);
});

// ---------- Regressões da revisão (Sprint 9) ----------

test("folha fechada trava admissao, ferias e cancelamento de ferias daquele mes (antes: dias sem pagar ou pagos duas vezes)", () => {
  const { E, chamar } = sistema();
  const url = "/api/hm/v1/funcionarios";
  const base = { nome: "Teste Admissao Souza", funcao: "0007", centroCusto: "190101", jornada: "44h", salario: 3000 };
  // Novembro está fechado na semente: admitido em 08/11 ficaria fora da folha de novembro e dezembro pagaria só os 30 dias de dezembro
  const quadro = E.funcionarios.length;
  const nov = post(chamar, url, { ...base, admissao: somaDias(HOJE, -25), asoAdmissional: somaDias(HOJE, -26) });
  assert.equal(nov.status, 409, JSON.stringify(nov.corpo));
  assert.match(nov.corpo.erro, new RegExp(`folha de ${E.rh.implantacao} ja esta fechada`));
  assert.equal(E.funcionarios.length, quadro);
  assert.equal(post(chamar, url, { ...base, admissao: HOJE, asoAdmissional: HOJE }).status, 201);

  // Férias de dezembro programadas antes de fechar dezembro; depois de fechar, nem novas férias no mês nem cancelamento
  const comSaldo = E.funcionarios.filter(f => f.filial === "01" && !f.desligamento && periodos(E, f, HOJE).some(p => p.completo && p.saldo >= 14));
  const [a, b] = comSaldo;
  const ini = segunda(somaDias(HOJE, 7));
  assert.equal(ini.slice(0, 7), HOJE.slice(0, 7), "o teste precisa de ferias dentro do mes de HOJE");
  const fa = post(chamar, `${url}/${a.matricula}/ferias`, { inicio: ini, dias: 14 });
  assert.equal(fa.status, 201, JSON.stringify(fa.corpo));
  const comp = HOJE.slice(0, 7);
  assert.equal(post(chamar, `/api/hm/v1/folha/${comp}/fechar`).status, 201);
  const foto = E.folhas.find(f => f.filial === "01" && f.competencia === comp);
  assert.equal(foto.holerites.find(h => h.matricula === a.matricula).diasFerias, 14);  // a folha fechada já descontou as férias
  const fb = post(chamar, `${url}/${b.matricula}/ferias`, { inicio: ini, dias: 14 });
  assert.equal(fb.status, 409, JSON.stringify(fb.corpo));                               // antes: 201 e salário + férias dos mesmos dias
  assert.match(fb.corpo.erro, /reabra a folha/);
  const titulos = E.se2.length;
  const canc = post(chamar, `/api/hm/v1/ferias/${fa.corpo.numero}/cancelar`);
  assert.equal(canc.status, 409, JSON.stringify(canc.corpo));                           // antes: 200 e a folha fechada sem as férias
  assert.equal(E.se2.length, titulos);
  assert.equal(post(chamar, `/api/hm/v1/folha/${comp}/reabrir`).status, 200);
  assert.equal(post(chamar, `/api/hm/v1/ferias/${fa.corpo.numero}/cancelar`).status, 200);
  assert.equal(post(chamar, `${url}/${b.matricula}/ferias`, { inicio: ini, dias: 14 }).status, 201);
});

test("ASO inapto vale a partir do dia do exame (antes: apagava plantoes ja feitos e o medico virava ausente em consulta passada)", () => {
  const { E, chamar } = sistema();
  const ontem = somaDias(HOJE, -1), anteontem = somaDias(HOJE, -2);
  // Técnico noturno que trabalhou anteontem (mesmo mês de HOJE: conta no adicional noturno da prévia)
  const f = E.funcionarios.find(x => x.filial === "01" && x.plantao && x.plantao.turno === "N" && !ausencia(E, x, HOJE) && turnosDe(E, x, anteontem).length);
  assert.ok(f && anteontem.slice(0, 7) === HOJE.slice(0, 7));
  const noturnos = () => {
    const h = chamar("GET", "/api/hm/v1/folha", undefined, RH).corpo.holerites.find(x => x.matricula === f.matricula);
    const v = h.proventos.find(p => p.codigo === "003");
    return v ? Number(v.referencia.split(" ")[0]) : 0;
  };
  const r = post(chamar, `/api/hm/v1/funcionarios/${f.matricula}/aso`, { data: ontem, apto: false });
  assert.equal(r.status, 200, JSON.stringify(r.corpo));
  assert.equal(ausencia(E, f, anteontem), "");                 // antes: "inapto no ASO" em qualquer data, até no passado
  assert.equal(ausencia(E, f, ontem), "inapto no ASO");
  assert.ok(noturnos() >= 1, "o plantao noturno de anteontem continua na folha");
  // Apto de novo: o intervalo inapto continua fora da escala (não volta a contar plantão que não houve)
  assert.equal(post(chamar, `/api/hm/v1/funcionarios/${f.matricula}/aso`, { data: HOJE, apto: true }).status, 200);
  assert.equal(ausencia(E, f, ontem), "inapto no ASO");
  assert.equal(ausencia(E, f, HOJE), "");
  assert.equal(ausencia(E, f, anteontem), "");

  // Ambulatório: a consulta sem desfecho do último dia útil (unidade 03) aceita a falta mesmo com o médico inapto hoje
  const c = E.consultas.find(x => x.filial === "03" && x.data < HOJE && ["agendada", "confirmada"].includes(x.status));
  assert.ok(c, "a semente deixa uma consulta sem desfecho na 03");
  assert.equal(post(chamar, `/api/hm/v1/funcionarios/${c.medico}/aso`, { data: HOJE, apto: false }, { papel: "rh", filial: "03" }).status, 200);
  const falta = chamar("POST", `/api/hm/v1/consultas/${c.numero}/falta`, undefined, { papel: "assistencial", filial: "03" });
  assert.equal(falta.status, 200, JSON.stringify(falta.corpo));
});

test("turno, jornada e setor so valem se forem chave propria (antes: __proto__, constructor e toString passavam)", () => {
  const { E, chamar } = sistema();
  const url = "/api/hm/v1/funcionarios";
  const base = { nome: "Teste Admissao Silva", funcao: "0002", centroCusto: "120101", admissao: HOJE, salario: 3000, jornada: "12x36",
                 asoAdmissional: HOJE, registro: "COREN 123456", turno: "N", primeiroPlantao: HOJE, hepatiteB: true };
  const quadro = E.funcionarios.length;
  for (const lixo of ["__proto__", "constructor", "toString"]) {
    assert.equal(post(chamar, url, { ...base, turno: lixo }).status, 422, `turno ${lixo}`);
    assert.equal(post(chamar, url, { ...base, jornada: lixo }).status, 422, `jornada ${lixo}`);
    assert.equal(chamar("GET", `/api/hm/v1/escala/candidatos?setor=${lixo}&data=${HOJE}&turno=D&grupo=tecnico`, undefined, RH).status, 400);
    const tec = E.funcionarios.find(f => f.filial === "01" && f.funcao === "0002");
    assert.equal(post(chamar, "/api/hm/v1/escala/plantoes", { setor: lixo, data: somaDias(HOJE, 3), turno: "D", matricula: tec.matricula }).status, 422);
  }
  assert.equal(E.funcionarios.length, quadro);
});

test("RH: mensagens da API e auditoria sem acento, mesmo com nome acentuado (antes: Guimarães, Técnico(a)...)", () => {
  const { E, chamar } = sistema();
  const f = E.funcionarios.find(x => x.filial === "01" && x.jornada === "44h" && !ASCII.test(x.nome));
  assert.ok(f, "a semente tem nome com acento na 01");
  const aso = post(chamar, `/api/hm/v1/funcionarios/${f.matricula}/aso`, { data: HOJE, apto: true });
  assert.equal(aso.status, 200);
  assert.match(E.auditoria[0].resumo, ASCII);
  const d = post(chamar, `/api/hm/v1/funcionarios/${f.matricula}/desligamento`, { data: HOJE, motivo: "pedido" });
  assert.equal(d.status, 201);
  assert.match(E.auditoria[0].resumo, ASCII);
  for (const a of d.corpo.avisos) assert.match(a, ASCII);
  const erros = [
    post(chamar, `/api/hm/v1/funcionarios/${f.matricula}/desligamento`, { data: HOJE, motivo: "pedido" }),           // 409 com o nome
    post(chamar, `/api/hm/v1/funcionarios/${f.matricula}/afastamentos`, { tipo: "doenca", inicio: somaDias(HOJE, 2), dias: 3 }),
    chamar("GET", `/api/hm/v1/funcionarios/${encodeURIComponent("josé")}`, undefined, RH),                     // 404 ecoa o pedido
    chamar("GET", `/api/hm/v1/escala?setor=${encodeURIComponent("coração")}`, undefined, RH)
  ];
  // Plantão extra num plantão que já tem o mínimo: "tecnico(s)" (o rótulo da tela tem acento)
  const cheio = [1, 2, 3, 4, 5].map(i => plantao(E, "01", "120101", somaDias(HOJE, i), "D")).find(p => !p.descoberto);
  const fora = E.funcionarios.find(x => x.filial === "01" && x.funcao === "0002" && !cheio.presentes.some(p => p.matricula === x.matricula));
  const min = post(chamar, "/api/hm/v1/escala/plantoes", { setor: "120101", data: cheio.data, turno: "D", matricula: fora.matricula });
  assert.equal(min.status, 409);
  erros.push(min);
  for (const r of erros) { assert.ok(r.status >= 400, JSON.stringify(r.corpo)); assert.match(r.corpo.erro, ASCII); }
  const adm = post(chamar, "/api/hm/v1/funcionarios", { nome: "José Conceição Teste", funcao: "0002", centroCusto: "140101", admissao: HOJE,
    salario: 3000, jornada: "44h", asoAdmissional: HOJE, registro: "COREN 654321", hepatiteB: true });
  assert.equal(adm.status, 201, JSON.stringify(adm.corpo));
  assert.match(E.auditoria[0].resumo, ASCII);
});

test("busca global do RH: sem acento e matricula sem zeros; so RH, assistencial e gestao", () => {
  const { E, chamar } = sistema();
  const f = E.funcionarios.find(x => x.filial === "01" && Number(x.matricula) >= 10 && !ASCII.test(x.nome.split(" ")[0]));
  const q = f.nome.split(" ").slice(0, 2).join(" ").normalize("NFD").replace(/[^\x20-\x7e]/g, "").toLowerCase();
  const busca = (q, papel) => chamar("GET", `/api/hm/v1/busca?q=${encodeURIComponent(q)}`, undefined, { papel }).corpo.resultados.filter(x => x.dominio === "rh");
  assert.ok(busca(q, "rh").some(x => x.link === `#/rh/ficha/${f.matricula}`), `"${q}" acha ${f.nome}`);   // antes: nada
  assert.ok(busca(String(Number(f.matricula)), "assistencial").some(x => x.link === `#/rh/ficha/${f.matricula}`));
  assert.deepEqual(busca(q, "financeiro"), []);
  assert.deepEqual(busca(q, "farmacia"), []);
  const lista = chamar("GET", `/api/hm/v1/funcionarios?q=${encodeURIComponent(q)}`, undefined, RH).corpo.funcionarios;
  assert.ok(lista.some(x => x.matricula === f.matricula));
});
