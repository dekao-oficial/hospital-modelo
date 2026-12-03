// Centro cirúrgico e farmácia: agenda, realizar (requisita o kit), cancelar, prescrição com regra de alergia e dispensação (TM 502).
import { test } from "node:test";
import assert from "node:assert/strict";
import { sistema, HOJE } from "./ajuda.js";
import { somaDias, idade } from "../js/nucleo/datas.js";
import { saldoArmazem, disponivel } from "../js/dominios/estoque.js";

const ONTEM = somaDias(HOJE, -1), AMANHA = somaDias(HOJE, 1);
const API = "/api/hm/v1";
const ASSIST = { papel: "assistencial" }, FARMA = { papel: "farmacia" };

// Uma cirurgia agendada para hoje cujo kit tem saldo (ou não) na unidade
const agendadaHoje = (chamar, filial, comKit = true) =>
  chamar("GET", `${API}/cirurgias`, undefined, { filial }).corpo.cirurgias.find(c => c.status === "agendada" && c.kitDisponivel === comKit);
// Um paciente internado na unidade (e outro que não está internado em lugar nenhum)
const internado = (E, filial) => E.internacoes.find(i => i.filial === filial && i.status === "internado");
const naoInternado = E => E.pacientes.find(p => !E.internacoes.some(i => i.prontuario === p.prontuario && i.status === "internado"));
const corpoAgenda = (E, extra = {}) =>
  ({ prontuario: naoInternado(E).prontuario, data: AMANHA, hora: "16:00", sala: "CC-3", kit: "000002", procedimento: "Apendicectomia", cirurgiao: "Dr. Teste", ...extra });

test("semente: cesariana de ontem realizada com a ZZ3 000001 e numeracao continua depois dela", () => {
  const { E } = sistema();
  const ontem = E.cirurgias.find(c => c.numero === "CIR2026004498");
  assert.ok(ontem, "cirurgia CIR2026004498");
  assert.equal(ontem.filial, "01");
  assert.equal(ontem.data, ONTEM);
  assert.equal(ontem.status, "realizada");
  assert.equal(ontem.requisicao, "000001");
  assert.equal(ontem.centroCusto, "110301");
  const pac = E.pacientes.find(p => p.prontuario === ontem.prontuario);
  assert.ok(pac && pac.sexo === "F" && idade(pac.nascimento, HOJE) >= 18, "paciente mulher adulta");
  const z = E.zz3.find(x => x.numero === ontem.requisicao);
  assert.equal(z.cirurgia, ontem.numero);

  for (const filial of ["01", "02", "03"]) {
    const hoje = E.cirurgias.filter(c => c.filial === filial && c.data === HOJE);
    assert.ok(hoje.length >= 3 && hoje.length <= 5, `${filial}: ${hoje.length} cirurgias hoje`);
  }
  assert.ok(E.cirurgias.some(c => c.data === AMANHA));
  assert.equal(E.cirurgias.filter(c => c.filial === "04").length, 0);
  const novas = E.cirurgias.filter(c => c.data >= HOJE);
  assert.ok(novas.every(c => c.numero > "CIR2026004498" && c.numero.length <= 15 && /^CIR\d{10}$/.test(c.numero)));
  assert.equal(new Set(E.cirurgias.map(c => c.numero)).size, E.cirurgias.length, "numeros unicos");
  assert.ok(E.cirurgias.every(c => E.pacientes.some(p => p.prontuario === c.prontuario)));
  // Prescrições pendentes em 01, 02 e 03, só para internados da unidade
  for (const filial of ["01", "02", "03"]) {
    const ps = E.prescricoes.filter(p => p.filial === filial && p.status === "pendente");
    assert.ok(ps.length > 0, `${filial} sem prescricao pendente`);
    for (const p of ps) assert.ok(E.internacoes.some(i => i.numero === p.internacao && i.filial === filial && i.status === "internado"));
  }
});

test("GET /cirurgias: agenda do dia com paciente, kit e saldo; historico por dias; 400 em parametro invalido", () => {
  const { chamar } = sistema();
  const r = chamar("GET", `${API}/cirurgias`, undefined, ASSIST);
  assert.equal(r.status, 200);
  assert.equal(r.corpo.data, HOJE);
  const c = r.corpo.cirurgias[0];
  assert.ok(c.nomePaciente && c.descricaoKit && typeof c.kitDisponivel === "boolean", JSON.stringify(c));
  assert.ok(r.corpo.cirurgias.every((x, i, l) => i === 0 || l[i - 1].hora <= x.hora));
  const ontem = chamar("GET", `${API}/cirurgias?data=${ONTEM}`).corpo.cirurgias.find(x => x.numero === "CIR2026004498");
  assert.equal(ontem.kitDisponivel, null);
  assert.ok(ontem.itens.length > 0, "itens que sairam do kit");
  const hist = chamar("GET", `${API}/cirurgias?dias=30`).corpo.cirurgias;
  assert.ok(hist.some(x => x.status === "cancelada") && hist.some(x => x.status === "realizada"));
  assert.ok(hist.every(x => x.data <= HOJE));
  assert.equal(chamar("GET", `${API}/cirurgias?data=2026-02-30`).status, 400);
  assert.equal(chamar("GET", `${API}/cirurgias?dias=abc`).status, 400);
  assert.equal(chamar("GET", `${API}/cirurgias`, undefined, { papel: "financeiro" }).status, 403);
  // Unidade 03: a apendicectomia de hoje esta sem saldo de kit
  const semKit = agendadaHoje(chamar, "03", false);
  assert.ok(semKit && semKit.faltas.length > 0, "03 deveria ter cirurgia com kit sem saldo");
  const op = chamar("GET", `${API}/cirurgias/opcoes`, undefined, ASSIST).corpo;
  assert.ok(op.salas.length && op.kits.length && op.pacientes.length);
  assert.ok(op.salas.every(s => s.descricaoCC));
  assert.deepEqual(chamar("GET", `${API}/cirurgias/opcoes`, undefined, { filial: "04" }).corpo.salas, []);
});

test("POST /cirurgias: agenda (201), valida (400/422), sala ocupada (409) e perfil (403)", () => {
  const { E, chamar } = sistema();
  const corpo = corpoAgenda(E);
  const r = chamar("POST", `${API}/cirurgias`, corpo, ASSIST);
  assert.equal(r.status, 201, JSON.stringify(r.corpo));
  assert.equal(r.corpo.numero, "CIR2026004513");
  assert.equal(r.corpo.cirurgia.centroCusto, "110201"); // a sala CC-3 define o CC
  assert.equal(r.corpo.cirurgia.status, "agendada");
  assert.match(E.auditoria[0].resumo, /Cirurgia CIR2026004513 agendada/);

  assert.equal(chamar("POST", `${API}/cirurgias`, corpo).status, 409); // mesma sala, data e hora
  assert.equal(chamar("POST", `${API}/cirurgias`, { ...corpo, sala: "CC-1" }).status, 409); // mesmo paciente no horario
  assert.equal(chamar("POST", `${API}/cirurgias`, corpo, FARMA).status, 403);

  const quatroCentos = [undefined, [], { ...corpo, prontuario: 1 }, { ...corpo, hora: "25:00" }, { ...corpo, data: "03/12/2026" },
    { ...corpo, procedimento: "" }, { ...corpo, cirurgiao: 5 }];
  for (const c of quatroCentos) assert.equal(chamar("POST", `${API}/cirurgias`, c).status, 400, JSON.stringify(c));
  const regras = [{ data: ONTEM }, { prontuario: "999999" }, { sala: "XX-9" }, { kit: "000003" }, { kit: "999999" },
    { procedimento: "x".repeat(61) }];
  for (const extra of regras) assert.equal(chamar("POST", `${API}/cirurgias`, { ...corpo, hora: "17:00", ...extra }).status, 422, JSON.stringify(extra));
  assert.equal(chamar("POST", `${API}/cirurgias`, { ...corpo, sala: "CE-1" }, { filial: "04" }).status, 422); // faculdade
  // Cancelada libera o horario
  assert.equal(chamar("POST", `${API}/cirurgias/${r.corpo.numero}/cancelar`, { motivo: "Teste" }, ASSIST).status, 200);
  assert.equal(chamar("POST", `${API}/cirurgias`, corpo, ASSIST).status, 201);
});

test("realizar: requisita o kit (ZZ3 + SD3 com paciente e CC do centro cirurgico) e nao repete", () => {
  const { E, chamar } = sistema();
  const c = agendadaHoje(chamar, "01");
  const luvasAntes = saldoArmazem(E, "01", "MAT000101");
  const r = chamar("POST", `${API}/cirurgias/${c.numero}/realizar`, undefined, ASSIST);
  assert.equal(r.status, 201, JSON.stringify(r.corpo));
  assert.equal(r.corpo.requisicao, "000002");
  assert.equal(r.corpo.documento, "000004513");
  assert.ok(r.corpo.itens.length > 0 && r.corpo.itens.every(i => "lote" in i));
  const z = E.zz3.find(x => x.numero === r.corpo.requisicao);
  assert.deepEqual([z.cirurgia, z.kit, z.paciente, z.centroCusto], [c.numero, c.kit, c.prontuario, c.centroCusto]);
  const sd3 = E.sd3.filter(l => l.doc === r.corpo.documento);
  assert.ok(sd3.length > 0);
  assert.ok(sd3.every(l => l.tm === "501" && l.paciente === c.prontuario && l.cc === c.centroCusto && l.filial === "01"));
  const luvasKit = E.kits[c.kit].itens.find(([p]) => p === "MAT000101")[1];
  assert.equal(saldoArmazem(E, "01", "MAT000101"), luvasAntes - luvasKit);
  const depois = E.cirurgias.find(x => x.numero === c.numero);
  assert.equal(depois.status, "realizada");
  assert.equal(depois.requisicao, "000002");

  assert.equal(chamar("POST", `${API}/cirurgias/${c.numero}/realizar`).status, 409);
  assert.equal(chamar("POST", `${API}/cirurgias/${c.numero}/cancelar`, { motivo: "x" }).status, 409);
  assert.equal(chamar("POST", `${API}/cirurgias/CIR0/realizar`).status, 404);
  const outra = agendadaHoje(chamar, "01");
  assert.equal(chamar("POST", `${API}/cirurgias/${outra.numero}/realizar`, undefined, FARMA).status, 403);
  const deAmanha = E.cirurgias.find(x => x.filial === "01" && x.data === AMANHA);
  assert.equal(chamar("POST", `${API}/cirurgias/${deAmanha.numero}/realizar`).status, 422);
  // A cirurgia de outra unidade nao existe aqui
  const de02 = agendadaHoje(chamar, "02");
  assert.equal(chamar("POST", `${API}/cirurgias/${de02.numero}/realizar`).status, 404);
});

test("realizar com o kit ja requisitado pela tela de estoque: vincula a requisicao (200), nao baixa de novo e leva o consumo ao paciente", () => {
  const { E, chamar } = sistema();
  const c = agendadaHoje(chamar, "01");
  const manual = chamar("POST", `${API}/requisicoes`, { kit: c.kit, quantidade: 1, cirurgia: c.numero, centroCusto: c.centroCusto }, ASSIST);
  assert.equal(manual.status, 201, JSON.stringify(manual.corpo));
  const antes = { sb2: JSON.stringify(E.sb2), sd3: E.sd3.length, zz3: E.zz3.length };
  const r = chamar("POST", `${API}/cirurgias/${c.numero}/realizar`, undefined, ASSIST);
  assert.equal(r.status, 200, JSON.stringify(r.corpo)); // nao criou registro: so vinculou
  assert.equal(r.corpo.requisicao, manual.corpo.numero);
  assert.ok(r.corpo.itens.length > 0 && r.corpo.itens.every(i => "lote" in i && "descricao" in i));
  assert.deepEqual({ sb2: JSON.stringify(E.sb2), sd3: E.sd3.length, zz3: E.zz3.length }, antes);
  assert.equal(E.zz3.find(z => z.numero === manual.corpo.numero).paciente, c.prontuario);
  assert.ok(E.sd3.filter(l => l.doc === manual.corpo.documento).every(l => l.paciente === c.prontuario));
  const depois = E.cirurgias.find(x => x.numero === c.numero);
  assert.deepEqual([depois.status, depois.requisicao], ["realizada", manual.corpo.numero]);
  assert.equal(chamar("POST", `${API}/cirurgias/${c.numero}/realizar`, undefined, ASSIST).status, 409);

  // Requisicao manual feita para OUTRO paciente: 422 e nada muda
  const c2 = agendadaHoje(chamar, "01");
  const outro = E.pacientes.find(p => p.prontuario !== c2.prontuario).prontuario;
  assert.equal(chamar("POST", `${API}/requisicoes`, { kit: c2.kit, quantidade: 1, cirurgia: c2.numero, centroCusto: c2.centroCusto, paciente: outro }, ASSIST).status, 201);
  const r2 = chamar("POST", `${API}/cirurgias/${c2.numero}/realizar`, undefined, ASSIST);
  assert.equal(r2.status, 422);
  assert.equal(E.cirurgias.find(x => x.numero === c2.numero).status, "agendada");
});

test("realizar sem saldo de kit: 422 e nada muda (estoque, numeros, ZZ3, SD3, status)", () => {
  const { E, chamar } = sistema();
  const c = agendadaHoje(chamar, "03", false);
  const antes = { sb8: JSON.stringify(E.sb8), sb2: JSON.stringify(E.sb2), seq: JSON.stringify(E.seq), zz3: E.zz3.length, sd3: E.sd3.length, aud: E.auditoria.length };
  const r = chamar("POST", `${API}/cirurgias/${c.numero}/realizar`, undefined, { filial: "03", papel: "assistencial" });
  assert.equal(r.status, 422);
  assert.match(r.corpo.erro, /Saldo insuficiente/);
  assert.deepEqual({ sb8: JSON.stringify(E.sb8), sb2: JSON.stringify(E.sb2), seq: JSON.stringify(E.seq), zz3: E.zz3.length, sd3: E.sd3.length, aud: E.auditoria.length }, antes);
  assert.equal(E.cirurgias.find(x => x.numero === c.numero).status, "agendada");
});

test("cancelar cirurgia: motivo obrigatorio (400), 200, 409 depois, e entra nos cancelamentos de 30 dias", () => {
  const { E, chamar } = sistema();
  const ind = () => chamar("GET", `${API}/painel`).corpo.indicadores.find(i => i.rotulo === "Cancelamentos (30 dias)").valor;
  const antes = ind();
  const c = agendadaHoje(chamar, "01");
  assert.equal(chamar("POST", `${API}/cirurgias/${c.numero}/cancelar`, {}, ASSIST).status, 400);
  assert.equal(chamar("POST", `${API}/cirurgias/${c.numero}/cancelar`, { motivo: "  " }, ASSIST).status, 400);
  assert.equal(chamar("POST", `${API}/cirurgias/${c.numero}/cancelar`, { motivo: "x" }, FARMA).status, 403);
  const r = chamar("POST", `${API}/cirurgias/${c.numero}/cancelar`, { motivo: "Paciente desistiu" }, ASSIST);
  assert.equal(r.status, 200, JSON.stringify(r.corpo)); // so muda a situacao
  const depois = E.cirurgias.find(x => x.numero === c.numero);
  assert.deepEqual([depois.status, depois.motivoCancelamento, depois.canceladaEm], ["cancelada", "Paciente desistiu", HOJE]);
  assert.equal(chamar("POST", `${API}/cirurgias/${c.numero}/cancelar`, { motivo: "de novo" }).status, 409);
  assert.equal(chamar("POST", `${API}/cirurgias/${c.numero}/realizar`).status, 409);
  assert.equal(ind(), antes + 1);
});

test("prescricao: so para internado da unidade, regra de alergia, validacoes e perfil", () => {
  const { E, chamar } = sistema();
  const pacs = chamar("GET", `${API}/prescricoes/pacientes`, undefined, ASSIST).corpo;
  assert.ok(pacs.pacientes.length > 0 && pacs.pacientes.every(p => p.leito && p.internacao));
  assert.ok(pacs.medicamentos.every(m => m.produto.startsWith("MED")));
  const int = internado(E, "01");
  E.pacientes.find(p => p.prontuario === int.prontuario).alergias = [];
  const itens = [{ produto: "MED000207", quantidade: 4, posologia: "1 cp VO de 6/6 h" }];
  const r = chamar("POST", `${API}/prescricoes`, { prontuario: int.prontuario, itens }, ASSIST);
  assert.equal(r.status, 201, JSON.stringify(r.corpo));
  const p = E.prescricoes.find(x => x.numero === r.corpo.numero);
  assert.deepEqual([p.filial, p.status, p.internacao, p.setor, p.medico], ["01", "pendente", int.numero, int.setor, int.medico]);

  // Alergia: Dipirona no cadastro do paciente, Dipirona na descricao do produto
  E.pacientes.find(x => x.prontuario === int.prontuario).alergias = ["Dipirona"];
  const al = chamar("POST", `${API}/prescricoes`, { prontuario: int.prontuario, itens: [...itens, { produto: "MED000202", quantidade: 2, posologia: "1 amp IV" }] }, ASSIST);
  assert.equal(al.status, 422);
  assert.match(al.corpo.erro, /Paciente alergico a Dipirona/);

  const de02 = internado(E, "02");
  assert.equal(chamar("POST", `${API}/prescricoes`, { prontuario: de02.prontuario, itens }, ASSIST).status, 422); // internado em outra unidade
  assert.equal(chamar("POST", `${API}/prescricoes`, { prontuario: naoInternado(E).prontuario, itens }, ASSIST).status, 422);
  assert.equal(chamar("POST", `${API}/prescricoes`, { prontuario: "999999", itens }, ASSIST).status, 422);
  assert.equal(chamar("POST", `${API}/prescricoes`, { prontuario: int.prontuario, itens: [{ produto: "MAT000107", quantidade: 1, posologia: "x" }] }).status, 422);
  assert.equal(chamar("POST", `${API}/prescricoes`, { prontuario: int.prontuario, itens: [{ produto: "MED000207", quantidade: -1, posologia: "x" }] }).status, 422);
  for (const c of [undefined, { prontuario: int.prontuario }, { prontuario: int.prontuario, itens: [] },
    { prontuario: int.prontuario, itens: [{ produto: "MED000207", quantidade: 1 }] }, { prontuario: int.prontuario, itens: [{ produto: "MED000207", quantidade: "1", posologia: "x" }] }])
    assert.equal(chamar("POST", `${API}/prescricoes`, c, ASSIST).status, 400, JSON.stringify(c));
  assert.equal(chamar("POST", `${API}/prescricoes`, { prontuario: int.prontuario, itens }, FARMA).status, 403);
  assert.equal(chamar("POST", `${API}/prescricoes`, { prontuario: int.prontuario, itens }, { filial: "04" }).status, 422);
  assert.equal(chamar("GET", `${API}/prescricoes?status=xyz`).status, 400);
});

test("dispensar: SD3 TM 502 no CC do setor da internacao e no paciente; baixa por FEFO; nao repete", () => {
  const { E, chamar } = sistema();
  const lista = chamar("GET", `${API}/prescricoes?status=pendente`, undefined, FARMA).corpo.prescricoes;
  const p = lista.find(x => x.disponivel);
  assert.ok(p, "prescricao pendente com saldo");
  const int = E.internacoes.find(i => i.numero === p.internacao);
  const cod = p.itens[0].produto;
  const antes = disponivel(E, "01", cod, HOJE);
  const r = chamar("POST", `${API}/prescricoes/${p.numero}/dispensar`, undefined, FARMA);
  assert.equal(r.status, 201, JSON.stringify(r.corpo));
  assert.equal(r.corpo.documento, "000004513");
  assert.equal(r.corpo.centroCusto, int.setor);
  const sd3 = E.sd3.filter(l => l.doc === r.corpo.documento);
  assert.ok(sd3.length > 0);
  assert.ok(sd3.every(l => l.tm === "502" && l.cc === int.setor && l.paciente === p.prontuario && l.origem === `Prescricao ${p.numero}` && !l.estorno));
  const qtd = p.itens.filter(i => i.produto === cod).reduce((s, i) => s + i.quantidade, 0);
  assert.equal(disponivel(E, "01", cod, HOJE), antes - qtd);
  const depois = E.prescricoes.find(x => x.numero === p.numero);
  assert.deepEqual([depois.status, depois.documento], ["dispensada", r.corpo.documento]);
  const hist = chamar("GET", `${API}/prescricoes?status=dispensada`).corpo.prescricoes.find(x => x.numero === p.numero);
  assert.ok(hist.movimentos.length > 0);

  assert.equal(chamar("POST", `${API}/prescricoes/${p.numero}/dispensar`, undefined, FARMA).status, 409);
  assert.equal(chamar("POST", `${API}/prescricoes/${p.numero}/cancelar`, undefined, ASSIST).status, 409);
  assert.equal(chamar("POST", `${API}/prescricoes/000999/dispensar`, undefined, FARMA).status, 404);
  const outra = E.prescricoes.find(x => x.filial === "01" && x.status === "pendente");
  assert.equal(chamar("POST", `${API}/prescricoes/${outra.numero}/dispensar`, undefined, ASSIST).status, 403);
});

test("dispensar: paciente que saiu (422), falta de saldo (422 sem rastro) e cancelada (409)", () => {
  const { E, chamar } = sistema();
  const [a, b] = E.prescricoes.filter(x => x.filial === "01" && x.status === "pendente");
  // Paciente teve alta: a prescricao nao pode mais ser dispensada
  const int = E.internacoes.find(i => i.numero === a.internacao);
  int.status = "alta";
  const r = chamar("POST", `${API}/prescricoes/${a.numero}/dispensar`, undefined, FARMA);
  assert.equal(r.status, 422);
  assert.match(r.corpo.erro, /nao esta mais internado/);
  int.status = "internado";
  // Falta de saldo: nada gravado, nem numero consumido
  for (const l of E.sb8["01"][b.itens[0].produto]) l[2] = 0;
  const antes = { sb8: JSON.stringify(E.sb8), seq: JSON.stringify(E.seq), sd3: E.sd3.length };
  const f = chamar("POST", `${API}/prescricoes/${b.numero}/dispensar`, undefined, FARMA);
  assert.equal(f.status, 422);
  assert.match(f.corpo.erro, /Saldo insuficiente/);
  assert.deepEqual({ sb8: JSON.stringify(E.sb8), seq: JSON.stringify(E.seq), sd3: E.sd3.length }, antes);
  assert.equal(E.prescricoes.find(x => x.numero === b.numero).status, "pendente");
  assert.equal(chamar("GET", `${API}/prescricoes?status=pendente`).corpo.prescricoes.find(x => x.numero === b.numero).disponivel, false);
  // Cancelada
  assert.equal(chamar("POST", `${API}/prescricoes/${b.numero}/cancelar`, { motivo: 5 }, ASSIST).status, 400);
  assert.equal(chamar("POST", `${API}/prescricoes/${b.numero}/cancelar`, { motivo: "Suspensa" }, FARMA).status, 403);
  assert.equal(chamar("POST", `${API}/prescricoes/${b.numero}/cancelar`, { motivo: "Suspensa" }, ASSIST).status, 200);
  assert.equal(chamar("POST", `${API}/prescricoes/${b.numero}/dispensar`, undefined, FARMA).status, 409);
});

test("painel: kit sem saldo (critico), prescricoes pendentes (atencao), indicadores; faculdade sem nada", () => {
  const { E, chamar } = sistema();
  const p03 = chamar("GET", `${API}/painel`, undefined, { filial: "03" }).corpo;
  const critico = p03.alertas.find(a => a.dominio === "cirurgia" && a.tom === "critico");
  assert.ok(critico && critico.link === "#/cirurgias", JSON.stringify(p03.alertas));
  const p01 = chamar("GET", `${API}/painel`).corpo;
  const pend = p01.alertas.find(a => a.dominio === "cirurgia" && a.link === "#/farmacia");
  assert.equal(pend.tom, "atencao");
  const ind = Object.fromEntries(p01.indicadores.filter(i => i.dominio === "cirurgia").map(i => [i.rotulo, i]));
  assert.equal(ind["Cirurgias hoje"].valor, E.cirurgias.filter(c => c.filial === "01" && c.data === HOJE && c.status !== "cancelada").length);
  assert.equal(ind["Cirurgias hoje"].destaque, true);
  assert.equal(ind["Prescrições pendentes"].valor, E.prescricoes.filter(x => x.filial === "01" && x.status === "pendente").length);
  assert.ok("Cancelamentos (30 dias)" in ind);
  const p04 = chamar("GET", `${API}/painel`, undefined, { filial: "04" }).corpo;
  assert.equal(p04.alertas.filter(a => a.dominio === "cirurgia").length, 0);
  assert.equal(p04.indicadores.filter(a => a.dominio === "cirurgia").length, 0);
});

test("kit e produto so valem se forem do cadastro: kit constructor = 422 (antes 500), produto toString = 422", () => {
  const { E, chamar } = sistema();
  const antes = JSON.stringify(E);
  const r = chamar("POST", `${API}/cirurgias`, corpoAgenda(E, { kit: "constructor" }), ASSIST);
  assert.equal(r.status, 422, JSON.stringify(r.corpo));
  assert.match(r.corpo.erro, /Kit constructor nao encontrado/);
  const int = internado(E, "01");
  const p = chamar("POST", `${API}/prescricoes`, { prontuario: int.prontuario, itens: [{ produto: "toString", quantidade: 1, posologia: "1x" }] }, ASSIST);
  assert.equal(p.status, 422);
  assert.match(p.corpo.erro, /Produto toString nao encontrado/);
  assert.equal(JSON.stringify(E), antes);
});
