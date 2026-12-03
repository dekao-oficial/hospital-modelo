// Contabilidade: o razão nasce dos módulos (LPs), sempre em partida dobrada, e acompanha cada gravação.
import { test } from "node:test";
import assert from "node:assert/strict";
import { sistema, HOJE } from "./ajuda.js";
import { razao, balancete, dre, PLANO } from "../js/dominios/contabil.js";
import { ehConsumo } from "../js/dominios/financeiro.js";
import { arred, somar } from "../js/nucleo/util.js";
import { fimMes } from "../js/nucleo/datas.js";

const FIN = { papel: "financeiro" };
const ANALITICAS = new Set(PLANO.filter(c => c.classe === "2").map(c => c.conta));
const EXIGE_CC = new Set(PLANO.filter(c => c.cc).map(c => c.conta));
const NOV = "2026-11", DEZ = "2026-12";
const mes = (E, filial, c) => razao(E, filial, c + "-01", fimMes(c + "-01"), HOJE);

test("razao da semente: toda unidade e todo mes fecham (debito = credito), so conta analitica, CC onde a conta exige", () => {
  const { E } = sistema();
  for (const filial of Object.keys(E.filiais))
    for (const c of [NOV, DEZ]) {
      const { lancamentos, pendencias } = mes(E, filial, c);
      assert.equal(pendencias.length, 0, `${filial} ${c}: fato sem CC`);
      for (const l of lancamentos) {
        assert.ok(ANALITICAS.has(l.debito) && ANALITICAS.has(l.credito), `${l.lp}: conta sintetica`);
        assert.ok(l.valor > 0 && arred(l.valor) === l.valor);
        assert.ok(l.data >= c + "-01" && l.data <= fimMes(c + "-01"));
        if (EXIGE_CC.has(l.debito) || EXIGE_CC.has(l.credito)) assert.ok(l.cc, `${l.lp} ${l.historico}: sem CC`);
      }
      const b = balancete(lancamentos);
      assert.equal(b.totais.fecha, true, `${filial} ${c}`);
      assert.equal(b.totais.debito, arred(somar(lancamentos, l => l.valor)));
      const d = dre(lancamentos);
      assert.equal(d.resultado, arred(d.receita - d.despesas + d.linhas.find(x => x.id === "financeiro").valor));
    }
});

test("LPs batem com os modulos: consumo = SD3 do mes, nota de entrada, folha fechada por CC e depreciacao do mes", () => {
  const { E } = sistema();
  const { lancamentos } = mes(E, "01", NOV);
  const consumo = arred(somar(E.sd3.filter(l => l.filial === "01" && l.emissao.startsWith(NOV) && ehConsumo(l)), l => l.custo));
  assert.equal(arred(somar(lancamentos.filter(l => l.lp === "666"), l => l.valor)), consumo);
  for (const nf of E.sf1.filter(n => n.filial === "01" && n.entrada.startsWith(NOV)))
    assert.ok(lancamentos.some(l => l.lp === "650" && l.valor === nf.valor && l.debito === "11301" && l.credito === "21101"));
  const folha = E.folhas.find(f => f.filial === "01" && f.competencia === NOV);
  const f911 = lancamentos.filter(l => l.lp === "911");
  assert.ok(f911.every(l => l.data === "2026-11-30"));
  // salários + encargos lançados = custo da empresa da folha
  assert.equal(arred(somar(f911, l => l.valor)), folha.totais.custoEmpresa);
  assert.equal(arred(somar(f911.filter(l => l.credito === "21201"), l => l.valor)), folha.totais.liquido);
  assert.ok(lancamentos.some(l => l.lp === "921" && l.data === "2026-11-30"));
  // dezembro ainda em andamento: sem depreciação nem folha
  const dez = mes(E, "01", DEZ).lancamentos;
  assert.ok(!dez.some(l => l.lp === "921" || l.lp === "911"));
});

test("baixa a pagar com juros e desconto: banco sai pelo valor pago, o passivo cai pelo abatimento", () => {
  const { E, chamar } = sistema();
  const t = E.se2.find(x => x.filial === "01" && x.saldo > 100 && x.fornecedor === "000001");
  const r = chamar("POST", `/api/hm/v1/titulos-pagar/${t.numero}/baixa`, { valor: 100, juros: 10, desconto: 5 }, FIN);
  assert.equal(r.status, 201);
  const ls = mes(E, "01", DEZ).lancamentos.filter(l => l.origem === `SE2 ${t.numero}/${r.corpo.baixa.sequencia}`);
  assert.equal(arred(somar(ls.filter(l => l.credito === "11101"), l => l.valor)), 100);
  assert.equal(arred(somar(ls.filter(l => l.debito === "21101"), l => l.valor)), r.corpo.baixa.abatimento);
  assert.equal(ls.find(l => l.debito === "44101").valor, 10);
  assert.equal(ls.find(l => l.credito === "32102").valor, 5);
  assert.equal(balancete(mes(E, "01", DEZ).lancamentos).totais.fecha, true);
});

test("folha: fechar contabiliza no ultimo dia do mes (antes dele chegar); reabrir tira os lancamentos", () => {
  const { E, chamar } = sistema();
  assert.equal(chamar("POST", `/api/hm/v1/folha/${DEZ}/fechar`, {}, { papel: "rh" }).status, 201);
  const com = mes(E, "02", DEZ).lancamentos.filter(l => l.lp === "911");
  assert.equal(com.length, 0); // a 02 não fechou
  const f = mes(E, "01", DEZ).lancamentos.filter(l => l.lp === "911");
  assert.ok(f.length > 0 && f.every(l => l.data === "2026-12-31" && l.cc));
  assert.equal(chamar("POST", `/api/hm/v1/folha/${DEZ}/reabrir`, {}, { papel: "rh" }).status, 200);
  assert.equal(mes(E, "01", DEZ).lancamentos.filter(l => l.lp === "911").length, 0);
});

test("rotas: DRE da unidade e do complexo, balancete, razao por conta, erros e perfis", () => {
  const { E, chamar } = sistema();
  const un = chamar("GET", `/api/hm/v1/contabil/dre?competencia=${NOV}`, undefined, FIN);
  assert.equal(un.status, 200);
  assert.equal(un.corpo.anterior, null); // novembro é a implantação: sem mês anterior
  const cx = chamar("GET", `/api/hm/v1/contabil/dre?competencia=${NOV}&escopo=complexo`, undefined, FIN);
  assert.equal(cx.corpo.unidades.length, Object.keys(E.filiais).length);
  assert.equal(cx.corpo.resultado, arred(somar(cx.corpo.unidades, u => u.resultado)));
  assert.equal(cx.corpo.unidades.find(u => u.filial === "01").resultado, un.corpo.resultado);
  const dez = chamar("GET", "/api/hm/v1/contabil/dre", undefined, FIN);
  assert.equal(dez.corpo.competencia, DEZ);
  assert.equal(dez.corpo.anterior, NOV);
  assert.equal(dez.corpo.mesEmAndamento, true);

  const bal = chamar("GET", `/api/hm/v1/contabil/balancete?competencia=${NOV}`, undefined, FIN);
  assert.equal(bal.corpo.totais.fecha, true);
  const ativo = bal.corpo.contas.find(c => c.conta === "1"), bancos = bal.corpo.contas.find(c => c.conta === "11101");
  assert.ok(ativo.debito >= bancos.debito); // a sintética soma as de baixo

  const raz = chamar("GET", `/api/hm/v1/contabil/lancamentos?competencia=${NOV}&conta=42101`, undefined, FIN);
  assert.equal(raz.status, 200);
  assert.ok(raz.corpo.lancamentos.every(l => l.debito === "42101" || l.credito === "42101"));
  assert.equal(raz.corpo.conta.saldo, arred(raz.corpo.conta.debito - raz.corpo.conta.credito));

  assert.equal(chamar("GET", "/api/hm/v1/contabil/dre?competencia=2026-13", undefined, FIN).status, 400);
  assert.equal(chamar("GET", "/api/hm/v1/contabil/dre?competencia=2026-10", undefined, FIN).status, 422);
  assert.equal(chamar("GET", "/api/hm/v1/contabil/dre?competencia=2027-01", undefined, FIN).status, 422);
  assert.equal(chamar("GET", "/api/hm/v1/contabil/dre?escopo=mundo", undefined, FIN).status, 400);
  assert.equal(chamar("GET", "/api/hm/v1/contabil/lancamentos?conta=421", undefined, FIN).status, 400); // sintética
  assert.equal(chamar("GET", "/api/hm/v1/contabil/lancamentos?lp=999", undefined, FIN).status, 400);
  assert.equal(chamar("GET", "/api/hm/v1/contabil/balancete", undefined, { papel: "assistencial" }).status, 403);
  assert.equal(chamar("GET", "/api/hm/v1/contabil/plano", undefined, { papel: "gestor" }).status, 200);
});

test("custos por setor: pessoal da folha so para Financeiro e Gestao (LGPD)", () => {
  const { E, chamar } = sistema();
  const fin = chamar("GET", "/api/hm/v1/custos?agrupar=cc", undefined, FIN);
  const folha = E.folhas.find(f => f.filial === "01" && f.competencia === NOV);
  assert.equal(fin.corpo.pessoalMensal.competencia, NOV);
  assert.equal(fin.corpo.pessoalMensal.status, "fechada");
  assert.equal(fin.corpo.pessoalMensal.total, folha.totais.custoEmpresa);
  const sup = chamar("GET", "/api/hm/v1/custos?agrupar=cc", undefined, { papel: "suprimentos" });
  assert.equal(sup.status, 200);
  assert.equal(sup.corpo.pessoalMensal, undefined);
});

test("busca global de contas: sem acento e pelo codigo; \"..\" nao devolve o plano todo; so Financeiro e Gestao", () => {
  const { chamar } = sistema();
  const busca = (q, papel = "financeiro") => chamar("GET", `/api/hm/v1/busca?q=${encodeURIComponent(q)}`, undefined, { papel }).corpo.resultados
    .filter(x => x.dominio === "contabil").map(x => x.link);
  assert.ok(busca("depreciacao").includes("#/contabil/lancamentos/43101"));   // antes: so achava "depreciação" com acento
  assert.ok(busca("4.3.1").includes("#/contabil/lancamentos/43101"));
  assert.deepEqual(busca(".."), []);                                          // antes: as 5 primeiras contas do plano
  assert.deepEqual(busca("depreciacao", "assistencial"), []);
});
