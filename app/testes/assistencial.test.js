// Assistencial: pacientes, leitos, internação, transferência e alta (conta -> título a receber no financeiro).
import { test } from "node:test";
import assert from "node:assert/strict";
import { sistema, HOJE } from "./ajuda.js";
import { arred } from "../js/nucleo/util.js";
import { somaDias, diasEntre } from "../js/nucleo/datas.js";
import { alertas, indicadores, calcularConta, PRAZO_PARTICULAR, PRAZO_CONVENIO } from "../js/dominios/assistencial.js";

const API = "/api/hm/v1";
const ASCII = /^[\x20-\x7e\n]*$/;
const ass = { papel: "assistencial" };
const livreDe = (E, filial = "01", setor) => E.leitos.find(l => l.filial === filial && l.situacao === "livre" && (!setor || l.setor === setor));
// Paciente de um convênio, sem internação e sem nada na SD3 (outros módulos também semeiam consumo de paciente):
// assim os testes não dependem da ordem do sorteio das sementes
const semInternacao = (E, convenio) => E.pacientes.find(p => p.convenio === convenio &&
  !E.internacoes.some(i => i.prontuario === p.prontuario && i.status === "internado") && !E.sd3.some(l => l.paciente === p.prontuario));

test("GET /pacientes: busca por nome (sem acento, varias palavras) e por prontuario, com idade e internacao atual", () => {
  const { E, chamar } = sistema();
  const todos = chamar("GET", `${API}/pacientes`, undefined, { papel: "farmacia" });
  assert.equal(todos.status, 200);
  assert.equal(todos.corpo.total, E.pacientes.length);

  const int = E.internacoes.find(i => i.status === "internado");
  const r = chamar("GET", `${API}/pacientes?busca=${Number(int.prontuario)}`, undefined, { papel: "financeiro" }); // "1" acha "000001"
  assert.equal(r.corpo.pacientes.length, 1);
  const p = r.corpo.pacientes[0];
  assert.equal(p.prontuario, int.prontuario);
  assert.equal(typeof p.idade, "number");
  assert.equal(p.internacao.numero, int.numero);
  assert.equal(p.internacao.leito, int.leito);
  assert.equal(p.internacao.dias, diasEntre(int.entrada, HOJE));

  const comAcento = E.pacientes.find(x => /[áéíóúâêôãõç]/i.test(x.nome));
  const [primeiro, , ultimo] = comAcento.nome.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().split(" ");
  const porNome = chamar("GET", `${API}/pacientes?busca=${encodeURIComponent(primeiro + " " + ultimo)}`).corpo.pacientes;
  assert.ok(porNome.some(x => x.prontuario === comAcento.prontuario), "busca sem acento acha nome com acento");

  // Recém-nascido: idade 0 e idade em dias
  const neo = chamar("GET", `${API}/pacientes`).corpo.pacientes.find(x => x.idade === 0);
  assert.ok(neo && neo.idadeDias >= 0);

  for (const papel of ["academico", "suprimentos"]) assert.equal(chamar("GET", `${API}/pacientes`, undefined, { papel }).status, 403);
});

test("GET /pacientes/:prontuario: ficha com internacoes, consumo (SD3 do paciente) e cirurgias lidas com defesa", () => {
  const { E, chamar } = sistema();
  assert.equal(chamar("GET", `${API}/pacientes/999999`).status, 404);
  const p = semInternacao(E, "SUS");
  const req = chamar("POST", `${API}/requisicoes`, { kit: "000002", quantidade: 1, cirurgia: "CIRFICHA1", paciente: p.prontuario }, ass);
  assert.equal(req.status, 201, JSON.stringify(req.corpo));
  E.cirurgias = [{ numero: "CIRFICHA1", paciente: p.prontuario, status: "realizada" }, { numero: "OUTRA", paciente: "000001" }];

  const f = chamar("GET", `${API}/pacientes/${p.prontuario}`, undefined, { papel: "financeiro" });
  assert.equal(f.status, 200);
  assert.equal(f.corpo.paciente.nome, p.nome);
  const custoKit = arred(E.sd3.filter(l => l.doc === req.corpo.documento).reduce((s, l) => s + l.custo, 0));
  assert.equal(f.corpo.consumo.length, req.corpo.itens.length);
  assert.ok(f.corpo.consumo.every(c => c.doc === req.corpo.documento && c.descricao));
  assert.equal(f.corpo.valorConsumo, custoKit);
  assert.deepEqual(f.corpo.cirurgias.map(c => c.numero), ["CIRFICHA1"]);

  delete E.cirurgias; // outro modulo ainda nao criou a colecao: a ficha continua funcionando
  assert.deepEqual(chamar("GET", `${API}/pacientes/${p.prontuario}`).corpo.cirurgias, []);
});

test("POST /pacientes: cadastra (201) e recusa duplicado (409), formato (400) e regra (422) sem gravar nada", () => {
  const { E, chamar } = sistema();
  const novo = { nome: "  Teodoro   Fictício Modelo ", nascimento: "1990-05-17", sexo: "m", convenio: "plano modelo saude", alergias: ["Iodo", " iodo ", "Iodo"] };
  const r = chamar("POST", `${API}/pacientes`, novo, ass);
  assert.equal(r.status, 201, JSON.stringify(r.corpo));
  assert.equal(r.corpo.prontuario, String(E.pacientes.length).padStart(6, "0"));
  const gravado = E.pacientes.at(-1);
  assert.equal(gravado.nome, "Teodoro Fictício Modelo");
  assert.equal(gravado.sexo, "M");
  assert.equal(gravado.convenio, "Plano Modelo Saúde"); // grava o nome oficial do convenio
  assert.deepEqual(gravado.alergias, ["Iodo"]);
  assert.equal(r.corpo.paciente.idade, 36);
  assert.match(r.corpo.mensagem, ASCII);
  assert.match(E.auditoria[0].resumo, ASCII);

  const antes = JSON.stringify(E);
  const dup = chamar("POST", `${API}/pacientes`, { ...novo, nome: "TEODORO FICTICIO MODELO" }, ass);
  assert.equal(dup.status, 409);
  assert.equal(dup.corpo.prontuario, r.corpo.prontuario);

  const base = { nome: "Rosa Exemplo Lima", nascimento: "1980-01-01", sexo: "F", convenio: "SUS" };
  const casos = [
    [undefined, 400], [{ ...base, nome: 7 }, 400], [{ ...base, nome: "" }, 400], [{ ...base, nascimento: "2026-02-30" }, 400],
    [{ ...base, nascimento: "01/01/1980" }, 400], [{ ...base, sexo: undefined }, 400], [{ ...base, alergias: "Iodo" }, 400],
    [{ ...base, nascimento: somaDias(HOJE, 1) }, 422], [{ ...base, nascimento: "1850-01-01" }, 422], [{ ...base, sexo: "X" }, 422],
    [{ ...base, convenio: "Convênio Ouro" }, 422], [{ ...base, nome: "Rosa" }, 422], [{ ...base, nome: "Rosa L1ma" }, 422],
    [{ ...base, nome: "R ".repeat(31) + "Lima" }, 422]
  ];
  for (const [corpo, status] of casos) {
    const x = chamar("POST", `${API}/pacientes`, corpo, ass);
    assert.equal(x.status, status, `${JSON.stringify(corpo)} -> ${JSON.stringify(x.corpo)}`);
    assert.match(x.corpo.erro, ASCII);
  }
  assert.equal(chamar("POST", `${API}/pacientes`, base, { papel: "farmacia" }).status, 403);
  assert.equal(chamar("POST", `${API}/pacientes`, base, { papel: "financeiro" }).status, 403);
  assert.equal(JSON.stringify(E), antes, "pedido recusado nao deixa rastro (nem numero de prontuario)");
});

test("GET /leitos: leitos da unidade com paciente e dias; resumo de ocupacao; faculdade sem leitos", () => {
  const { E, chamar } = sistema();
  const r = chamar("GET", `${API}/leitos`, undefined, { papel: "financeiro" });
  assert.equal(r.status, 200);
  const doHGM = E.leitos.filter(l => l.filial === "01");
  assert.equal(r.corpo.leitos.length, doHGM.length);
  const oc = r.corpo.leitos.find(l => l.situacao === "ocupado");
  const int = E.internacoes.find(i => i.numero === oc.internacao);
  assert.equal(oc.paciente, E.pacientes.find(p => p.prontuario === int.prontuario).nome);
  assert.equal(oc.dias, diasEntre(int.entrada, HOJE));
  const { resumo } = r.corpo;
  assert.equal(resumo.total, resumo.ocupado + resumo.livre + resumo.higienizacao + resumo.bloqueado);
  assert.equal(resumo.ocupacao, arred((resumo.ocupado / (resumo.total - resumo.bloqueado)) * 100, 1));
  assert.equal(r.corpo.setores.reduce((s, x) => s + x.total, 0), resumo.total);

  const fac = chamar("GET", `${API}/leitos`, undefined, { filial: "04" }).corpo;
  assert.equal(fac.temLeitos, false);
  assert.deepEqual(fac.leitos, []);
  assert.equal(chamar("GET", `${API}/leitos`, undefined, { papel: "academico" }).status, 403);
});

test("POST /leitos/:codigo/situacao: libera e bloqueia; nao mexe em ocupado nem marca ocupado a mao", () => {
  const { E, chamar } = sistema();
  const hig = E.leitos.find(l => l.filial === "01" && l.situacao === "higienizacao");
  const r = chamar("POST", `${API}/leitos/${hig.codigo}/situacao`, { situacao: "livre" }, ass);
  assert.equal(r.status, 200, JSON.stringify(r.corpo)); // so muda a situacao: 200 (201 e quando nasce registro novo)
  assert.equal(hig.situacao, "livre");
  assert.equal(r.corpo.de, "higienizacao");
  assert.equal(chamar("POST", `${API}/leitos/${hig.codigo.toLowerCase()}/situacao`, { situacao: "BLOQUEADO" }, ass).status, 200);
  assert.equal(hig.situacao, "bloqueado");

  const antes = JSON.stringify(E);
  const ocupado = E.leitos.find(l => l.filial === "01" && l.situacao === "ocupado");
  const livre = livreDe(E);
  assert.equal(chamar("POST", `${API}/leitos/${ocupado.codigo}/situacao`, { situacao: "livre" }, ass).status, 409);
  assert.equal(chamar("POST", `${API}/leitos/${livre.codigo}/situacao`, { situacao: "ocupado" }, ass).status, 422);
  assert.equal(chamar("POST", `${API}/leitos/${livre.codigo}/situacao`, { situacao: "reforma" }, ass).status, 422);
  assert.equal(chamar("POST", `${API}/leitos/${livre.codigo}/situacao`, { situacao: "livre" }, ass).status, 409);
  assert.equal(chamar("POST", `${API}/leitos/${livre.codigo}/situacao`, {}, ass).status, 400);
  assert.equal(chamar("POST", `${API}/leitos/NAO-01/situacao`, { situacao: "livre" }, ass).status, 404);
  assert.equal(chamar("POST", `${API}/leitos/${livre.codigo}/situacao`, { situacao: "bloqueado" }, { papel: "financeiro" }).status, 403);
  assert.equal(chamar("POST", `${API}/leitos/${livre.codigo}/situacao`, { situacao: "bloqueado" }, { papel: "farmacia" }).status, 403);
  assert.equal(JSON.stringify(E), antes);
});

test("POST /internacoes: interna em leito livre; 409 ja internado ou leito ocupado; 422 paciente ou leito de outra unidade", () => {
  const { E, chamar } = sistema();
  const p = semInternacao(E, "SUS");
  const l = livreDe(E);
  const corpo = { prontuario: p.prontuario, leito: l.codigo, motivo: "Pneumonia", medico: "Dra. Helena Prado" };
  const r = chamar("POST", `${API}/internacoes`, corpo, ass);
  assert.equal(r.status, 201, JSON.stringify(r.corpo));
  assert.equal(r.corpo.numero, String(E.internacoes.length).padStart(6, "0"));
  assert.equal(r.corpo.entrada, HOJE);
  assert.equal(l.situacao, "ocupado");
  assert.equal(l.internacao, r.corpo.numero);
  assert.match(E.auditoria[0].resumo, new RegExp(`Internacao ${r.corpo.numero}`));

  const antes = JSON.stringify(E);
  const outroLivre = E.leitos.find(x => x.filial === "01" && x.situacao === "livre");
  const internadoEm02 = E.internacoes.find(i => i.filial === "02" && i.status === "internado");
  const ocupado = E.leitos.find(x => x.filial === "01" && x.situacao === "ocupado");
  const p2 = semInternacao(E, "Particular");
  const de02 = E.leitos.find(x => x.filial === "02");
  const casos = [
    [{ ...corpo, leito: outroLivre.codigo }, 409],                                   // ja internado (aqui)
    [{ ...corpo, prontuario: internadoEm02.prontuario, leito: outroLivre.codigo }, 409], // ja internado em OUTRA unidade
    [{ ...corpo, prontuario: p2.prontuario, leito: ocupado.codigo }, 409],            // leito ocupado
    [{ ...corpo, prontuario: "999999", leito: outroLivre.codigo }, 422],              // paciente nao existe
    [{ ...corpo, prontuario: p2.prontuario, leito: de02.codigo }, 422],               // leito de outra unidade
    [{ ...corpo, prontuario: p2.prontuario, leito: outroLivre.codigo, motivo: " " }, 422],
    [{ ...corpo, prontuario: p2.prontuario, leito: outroLivre.codigo, medico: "x".repeat(61) }, 422],
    [{ prontuario: p2.prontuario, leito: outroLivre.codigo }, 400],
    ["texto", 400]
  ];
  for (const [c, status] of casos) {
    const x = chamar("POST", `${API}/internacoes`, c, ass);
    assert.equal(x.status, status, `${JSON.stringify(c)} -> ${JSON.stringify(x.corpo)}`);
    assert.match(x.corpo.erro, ASCII);
  }
  assert.equal(chamar("POST", `${API}/internacoes`, { ...corpo, prontuario: p2.prontuario, leito: outroLivre.codigo }, { papel: "farmacia" }).status, 403);
  assert.equal(chamar("POST", `${API}/internacoes`, { ...corpo, prontuario: p2.prontuario, leito: "X" }, { filial: "04" }).status, 422);
  assert.equal(JSON.stringify(E), antes, "recusa = estado igual, numero de internacao nao consumido");
});

test("transferencia: mesma unidade, leito antigo vai para higienizacao, diaria por periodo", () => {
  const { E, chamar } = sistema();
  // Internacao da semente na UTI (diaria alta), ha alguns dias
  const int = E.internacoes.find(i => i.filial === "01" && i.status === "internado" && i.setor === "120101" && i.entrada < HOJE);
  const velho = E.leitos.find(l => l.filial === "01" && l.codigo === int.leito);
  const destino = livreDe(E, "01", "140101"); // enfermaria
  const antes = JSON.stringify(E);
  assert.equal(chamar("POST", `${API}/internacoes/${int.numero}/transferencia`, { leito: velho.codigo }, ass).status, 422);
  assert.equal(chamar("POST", `${API}/internacoes/${int.numero}/transferencia`, { leito: "AC-01" }, ass).status, 422); // leito da unidade 02
  const ocupado = E.leitos.find(l => l.filial === "01" && l.situacao === "ocupado" && l.codigo !== velho.codigo);
  assert.equal(chamar("POST", `${API}/internacoes/${int.numero}/transferencia`, { leito: ocupado.codigo }, ass).status, 409);
  assert.equal(chamar("POST", `${API}/internacoes/${int.numero}/transferencia`, {}, ass).status, 400);
  assert.equal(chamar("POST", `${API}/internacoes/999999/transferencia`, { leito: destino.codigo }, ass).status, 404);
  assert.equal(chamar("POST", `${API}/internacoes/${int.numero}/transferencia`, { leito: destino.codigo }, { papel: "financeiro" }).status, 403);
  assert.equal(JSON.stringify(E), antes);

  const r = chamar("POST", `${API}/internacoes/${int.numero}/transferencia`, { leito: destino.codigo }, ass);
  assert.equal(r.status, 200, JSON.stringify(r.corpo)); // troca de leito: nenhum registro novo
  // O roteador desfez as recusas acima trocando as colecoes por copias: busca de novo
  const leitoAgora = cod => E.leitos.find(l => l.filial === "01" && l.codigo === cod);
  const intAgora = E.internacoes.find(i => i.numero === int.numero);
  assert.equal(leitoAgora(velho.codigo).situacao, "higienizacao");
  assert.equal(leitoAgora(velho.codigo).internacao, "");
  assert.equal(leitoAgora(destino.codigo).situacao, "ocupado");
  assert.equal(leitoAgora(destino.codigo).internacao, int.numero);
  assert.equal(intAgora.leito, destino.codigo);
  assert.equal(intAgora.setor, "140101");
  assert.deepEqual(intAgora.trocas, [{ data: HOJE, de: velho.codigo, para: destino.codigo }]);

  // Conta: os dias ate hoje foram na UTI; a enfermaria comeca hoje (0 dia ainda)
  const conta = calcularConta(E, intAgora, HOJE);
  const dias = diasEntre(int.entrada, HOJE);
  assert.deepEqual(conta.diarias.map(d => [d.leito, d.dias, d.valor]), [[velho.codigo, dias, arred(dias * velho.diaria)]]);
  // Mais 2 dias depois: periodo novo com a diaria da enfermaria
  const depois = calcularConta(E, intAgora, somaDias(HOJE, 2));
  assert.deepEqual(depois.diarias.map(d => [d.leito, d.dias]), [[velho.codigo, dias], [destino.codigo, 2]]);
  assert.equal(depois.valorDiarias, arred(dias * velho.diaria + 2 * destino.diaria));
});

test("alta: fecha a conta (diarias + materiais do paciente nesta unidade) e gera o titulo a receber (SE1)", () => {
  const { E, chamar } = sistema();
  const p = semInternacao(E, "Particular");
  const l = livreDe(E, "01", "120101") || livreDe(E);
  const int = chamar("POST", `${API}/internacoes`, { prontuario: p.prontuario, leito: l.codigo, motivo: "Apendicite", medico: "Dr. Caio Bastos" }, ass);
  assert.equal(int.status, 201, JSON.stringify(int.corpo));
  const numero = int.corpo.numero;

  // Consumo do paciente: kit no centro cirurgico desta unidade (entra) e um kit em OUTRA unidade (nao entra)
  const kit = chamar("POST", `${API}/requisicoes`, { kit: "000002", quantidade: 1, cirurgia: "CIRALTA1", paciente: p.prontuario }, ass);
  assert.equal(kit.status, 201, JSON.stringify(kit.corpo));
  const fora = chamar("POST", `${API}/requisicoes`, { kit: "000005", quantidade: 1, cirurgia: "CIRALTA2", centroCusto: "310101", paciente: p.prontuario }, { ...ass, filial: "03" });
  assert.equal(fora.status, 201, JSON.stringify(fora.corpo));
  const materiais = arred(E.sd3.filter(x => x.doc === kit.corpo.documento).reduce((s, x) => s + x.custo, 0));
  assert.ok(materiais > 0);

  const parcial = chamar("GET", `${API}/internacoes?status=internado`).corpo.internacoes.find(i => i.numero === numero);
  assert.equal(parcial.contaParcial, arred(l.diaria + materiais));

  const se1Antes = E.se1.length;
  const r = chamar("POST", `${API}/internacoes/${numero}/alta`, undefined, ass);
  assert.equal(r.status, 201, JSON.stringify(r.corpo));
  assert.equal(r.corpo.conta.dias, 1, "entrou e saiu hoje: minimo de 1 diaria");
  assert.equal(r.corpo.conta.valorDiarias, l.diaria);
  assert.equal(r.corpo.conta.valorMateriais, materiais);
  assert.equal(r.corpo.valor, arred(l.diaria + materiais));
  assert.deepEqual(r.corpo.conta.documentos, [kit.corpo.documento]);
  assert.match(r.corpo.mensagem, ASCII);

  // Efeito no financeiro: um titulo novo, do paciente (particular), com o valor da conta
  assert.equal(E.se1.length, se1Antes + 1);
  const t = E.se1.find(x => x.numero === r.corpo.titulo);
  assert.equal(t.filial, "01");
  assert.equal(t.valor, r.corpo.valor);
  assert.equal(t.saldo, t.valor);
  assert.equal(t.cliente, p.nome);
  assert.equal(t.prontuario, p.prontuario);
  assert.equal(t.emissao, HOJE);
  assert.equal(t.vencimento, somaDias(HOJE, PRAZO_PARTICULAR));
  assert.match(t.historico, new RegExp(numero));
  assert.match(t.origem, new RegExp(numero));

  // Internacao e leito
  const reg = E.internacoes.find(i => i.numero === numero);
  assert.equal(reg.status, "alta");
  assert.equal(reg.alta, HOJE);
  assert.equal(reg.titulo, t.numero);
  assert.equal(l.situacao, "higienizacao");
  assert.equal(l.internacao, "");
  assert.match(E.auditoria[0].resumo, ASCII);

  // Segunda alta: 409, nada muda; GET status=alta mostra a conta e o titulo
  const antes = JSON.stringify(E);
  assert.equal(chamar("POST", `${API}/internacoes/${numero}/alta`, undefined, ass).status, 409);
  assert.equal(chamar("POST", `${API}/internacoes/999999/alta`, undefined, ass).status, 404);
  assert.equal(JSON.stringify(E), antes);
  const hist = chamar("GET", `${API}/internacoes?status=alta`, undefined, { papel: "financeiro" }).corpo.internacoes;
  assert.equal(hist[0].numero, numero);
  assert.equal(hist[0].tituloReceber.numero, t.numero);
  assert.equal(chamar("GET", `${API}/internacoes?status=outro`).status, 400);

  // Reinternado no mesmo dia: o kit ja cobrado nao entra de novo na conta
  const l2 = livreDe(E);
  const de_novo = chamar("POST", `${API}/internacoes`, { prontuario: p.prontuario, leito: l2.codigo, motivo: "Retorno", medico: "Dr. Caio Bastos" }, ass);
  assert.equal(de_novo.status, 201);
  assert.equal(calcularConta(E, E.internacoes.at(-1), HOJE).valorMateriais, 0);
});

test("alta de internacao da semente (convenio): diarias x dias, titulo para o convenio com prazo do convenio", () => {
  const { E, chamar } = sistema();
  const int = E.internacoes.find(i => i.filial === "02" && i.status === "internado" && i.entrada < HOJE &&
                                      E.pacientes.find(p => p.prontuario === i.prontuario).convenio !== "Particular");
  const p = E.pacientes.find(x => x.prontuario === int.prontuario);
  const l = E.leitos.find(x => x.filial === "02" && x.codigo === int.leito);
  const dias = diasEntre(int.entrada, HOJE);
  assert.equal(chamar("POST", `${API}/internacoes/${int.numero}/alta`, undefined, ass).status, 404, "internacao de outra unidade");
  assert.equal(chamar("POST", `${API}/internacoes/${int.numero}/alta`, undefined, { filial: "02", papel: "financeiro" }).status, 403);
  const r = chamar("POST", `${API}/internacoes/${int.numero}/alta`, undefined, { filial: "02", papel: "assistencial" });
  assert.equal(r.status, 201, JSON.stringify(r.corpo));
  assert.equal(r.corpo.conta.dias, dias);
  assert.equal(r.corpo.valor, arred(dias * l.diaria + r.corpo.conta.valorMateriais));
  const t = E.se1.find(x => x.numero === r.corpo.titulo);
  assert.equal(t.filial, "02");
  assert.equal(t.cliente, p.convenio);
  assert.equal(t.vencimento, somaDias(HOJE, PRAZO_CONVENIO));
});

test("alertas e indicadores: ocupacao, setor cheio, higienizacao, permanencia longa; faculdade sem nada", () => {
  const { E, chamar } = sistema();
  assert.deepEqual(alertas(E, "04", HOJE), []);
  assert.deepEqual(indicadores(E, "04", HOJE), []);

  const ind = indicadores(E, "01", HOJE);
  const ocup = ind.find(i => i.rotulo === "Ocupação de leitos");
  const ls = E.leitos.filter(l => l.filial === "01");
  const ocupados = ls.filter(l => l.situacao === "ocupado").length, bloq = ls.filter(l => l.situacao === "bloqueado").length;
  assert.equal(ocup.formato, "pct");
  assert.equal(ocup.destaque, true);
  assert.equal(ocup.valor, arred((ocupados / (ls.length - bloq)) * 100, 1));
  assert.equal(ind.find(i => i.rotulo === "Pacientes internados").valor, E.internacoes.filter(i => i.filial === "01" && i.status === "internado").length);
  assert.equal(ind.find(i => i.rotulo === "Leitos livres").valor, ls.filter(l => l.situacao === "livre").length);
  assert.ok(ind.find(i => i.rotulo === "Permanência média").valor > 0);

  // Painel junta os do modulo; o complexo mostra a ocupacao (destaque) de cada hospital
  const painel = chamar("GET", `${API}/painel`).corpo;
  assert.ok(painel.indicadores.some(i => i.dominio === "assistencial" && i.rotulo === "Ocupação de leitos"));
  const cx = chamar("GET", `${API}/painel/complexo`).corpo.unidades;
  assert.ok(cx.find(u => u.filial === "04").indicadores.every(i => i.dominio !== "assistencial"));

  // Lota a unidade 03: ocupacao critica, setor sem leito livre
  for (const l of E.leitos.filter(x => x.filial === "03" && x.situacao !== "bloqueado")) l.situacao = "ocupado";
  const a03 = alertas(E, "03", HOJE);
  assert.ok(a03.some(a => a.tom === "critico" && /Ocupação/.test(a.texto)));
  assert.ok(a03.some(a => a.tom === "atencao" && /nenhum leito livre/.test(a.texto)));
  assert.equal(indicadores(E, "03", HOJE).find(i => i.rotulo === "Ocupação de leitos").tom, "critico");

  // Higienizacao e permanencia longa
  const a01 = alertas(E, "01", HOJE);
  if (E.leitos.some(l => l.filial === "01" && l.situacao === "higienizacao")) assert.ok(a01.some(a => a.tom === "info" && /higienização/.test(a.texto)));
  const longa = E.internacoes.find(i => i.filial === "01" && i.status === "internado");
  longa.entrada = somaDias(HOJE, -15);
  assert.ok(alertas(E, "01", HOJE).some(a => /mais de 10 dias/.test(a.texto) && a.link === "#/leitos/internados"));
  for (const x of [...a01, ...a03]) assert.ok(["critico", "atencao", "info"].includes(x.tom) && x.modulo && x.texto);
});

test("rotas do modulo: papeis declarados e descricao sem acento", () => {
  const { catalogo } = sistema();
  const minhas = catalogo().filter(r => r.dominio === "assistencial");
  assert.ok(minhas.length >= 9);
  for (const r of minhas) {
    assert.match(r.descricao, ASCII, r.descricao);
    assert.ok(!r.papeis.includes("todos"), `${r.metodo} ${r.caminho} sem papeis`);
    if (r.metodo === "POST") assert.deepEqual(r.papeis, ["assistencial"], `${r.caminho}`);
  }
});

test("semente: nenhum paciente com duas palavras iguais seguidas no nome (sobrenome repetido)", () => {
  for (const dia of [HOJE, somaDias(HOJE, 1), somaDias(HOJE, 40)]) {
    const { E } = sistema(dia);
    for (const p of E.pacientes) {
      const w = p.nome.split(" ");
      assert.ok(w.every((x, i) => i === 0 || x !== w[i - 1]), `${p.prontuario} ${p.nome}`);
    }
  }
});
