// Suprimentos: solicitação (SC1), alçada, pedido (SC7) e nota de entrada (SF1) -> estoque (lotes) + título a pagar (SE2).
import { test } from "node:test";
import assert from "node:assert/strict";
import { sistema, HOJE } from "./ajuda.js";
import { saldoArmazem } from "../js/dominios/estoque.js";
import { somaDias } from "../js/nucleo/datas.js";

const API = "/api/hm/v1";
const como = (papel, filial = "01") => ({ papel, filial });
const pedidoDemo = E => E.sc7.find(p => p.filial === "01" && p.status === "aberto" && p.fornecedor === "000001");

test("semente: solicitacoes em 01 (acima e abaixo da alcada), pedido aberto de luvas e gaze, parcial em 02, notas com SE2", () => {
  const { E, chamar } = sistema();
  const sc = chamar("GET", `${API}/solicitacoes?status=aberta`).corpo;
  assert.equal(sc.alcada, 5000);
  assert.ok(sc.solicitacoes.some(s => s.valor > 5000 && s.acimaAlcada));
  assert.ok(sc.solicitacoes.some(s => s.valor <= 5000 && !s.acimaAlcada));
  assert.ok(sc.solicitacoes.every(s => s.filial === "01" && s.status === "aberta" && s.descricaoCC && s.itens[0].descricao));

  const demo = pedidoDemo(E);
  assert.ok(demo, "pedido aberto do fornecedor 000001 em 01");
  assert.deepEqual(demo.itens.map(i => i.produto).sort(), ["MAT000101", "MAT000103"]);
  assert.ok(demo.entrega >= HOJE);

  const p02 = chamar("GET", `${API}/pedidos?status=aberto,parcial`, undefined, { filial: "02" }).corpo.pedidos;
  assert.equal(p02.length, 1);
  assert.equal(p02[0].status, "parcial");
  assert.ok(p02[0].atrasado);
  assert.ok(p02[0].itens.some(i => i.pendente > 0));

  // notas históricas (últimos 30 dias) geraram títulos a pagar com NF e pedido no histórico
  assert.ok(E.sf1.length >= 3);
  for (const nf of E.sf1) {
    assert.ok(nf.emissao >= somaDias(HOJE, -30) && nf.emissao < HOJE, nf.emissao);
    const t = E.se2.find(x => x.filial === nf.filial && x.numero === nf.titulo);
    assert.ok(t, `titulo da NF ${nf.numero}`);
    assert.equal(t.valor, nf.valor);
    assert.equal(t.fornecedor, nf.fornecedor);
    assert.equal(t.vencimento, somaDias(nf.emissao, E.fornecedores[nf.fornecedor].prazo));
    assert.match(t.historico, new RegExp(`NF ${nf.numero}/${nf.serie}.*${nf.pedido}`));
  }
  const notas = chamar("GET", `${API}/notas-entrada?dias=30`).corpo.notas;
  assert.ok(notas.length >= 1 && notas.every(n => n.filial === "01" && n.tituloPagar && n.nomeFornecedor));
  assert.equal(chamar("GET", `${API}/notas-entrada?dias=x`).status, 400);
  assert.equal(chamar("GET", `${API}/solicitacoes?status=xyz`).status, 400);
  assert.equal(chamar("GET", `${API}/pedidos?status=aberto,xyz`).status, 400);
});

test("fluxo completo: solicitacao -> aprovacao -> pedido -> nota: estoque no lote certo e titulo a pagar", () => {
  const { E, chamar } = sistema();
  const itens = [{ produto: "MAT000101", quantidade: 100 }, { produto: "MAT000102", quantidade: 50 }, { produto: "MAT000101", quantidade: 20 }];
  const sc = chamar("POST", `${API}/solicitacoes`, { centroCusto: "160101", itens, observacao: "Reposicao" }, como("farmacia"));
  assert.equal(sc.status, 201, JSON.stringify(sc.corpo));
  assert.equal(sc.corpo.valor, 518.5); // 120 x 3,80 + 50 x 1,25 (linhas do mesmo produto somadas)
  assert.equal(sc.corpo.status, "aberta");
  const num = sc.corpo.numero;
  assert.match(num, /^\d{6}$/);

  const ap = chamar("POST", `${API}/solicitacoes/${num}/aprovar`, undefined, como("suprimentos"));
  assert.equal(ap.status, 200, JSON.stringify(ap.corpo)); // aprovar so muda a situacao: 200
  assert.equal(ap.corpo.status, "aprovada");

  const pc = chamar("POST", `${API}/pedidos`, { solicitacoes: [num], fornecedor: "000001" }, como("suprimentos"));
  assert.equal(pc.status, 201, JSON.stringify(pc.corpo));
  assert.equal(pc.corpo.entrega, somaDias(HOJE, 7));
  assert.equal(pc.corpo.valor, 518.5);
  assert.deepEqual(pc.corpo.itens.map(i => [i.produto, i.quantidade, i.preco]), [["MAT000101", 120, 3.8], ["MAT000102", 50, 1.25]]);
  const scDepois = E.sc1.find(s => s.filial === "01" && s.numero === num);
  assert.equal(scDepois.status, "atendida");
  assert.equal(scDepois.pedido, pc.corpo.numero);

  const luva = saldoArmazem(E, "01", "MAT000101"), compressa = saldoArmazem(E, "01", "MAT000102"), titulos = E.se2.length;
  const v1 = somaDias(HOJE, 400), v2 = somaDias(HOJE, 500);
  const nf = chamar("POST", `${API}/notas-entrada`, {
    pedido: pc.corpo.numero, numero: "123456", serie: "1", emissao: HOJE,
    itens: [{ produto: "MAT000101", quantidade: 80, lote: "lt9001", validade: v1 },
            { produto: "MAT000101", quantidade: 40, lote: "LT9002", validade: v2 },
            { produto: "MAT000102", quantidade: 50 }]
  }, como("farmacia"));
  assert.equal(nf.status, 201, JSON.stringify(nf.corpo));
  assert.equal(nf.corpo.numero, "000123456");
  assert.equal(nf.corpo.statusPedido, "atendido");
  assert.equal(nf.corpo.valor, 518.5);

  // estoque: cada lote com a sua validade (lote em maiúsculas); material sem lote na SB2
  assert.equal(saldoArmazem(E, "01", "MAT000101"), luva + 120);
  assert.deepEqual(E.sb8["01"].MAT000101.find(l => l[0] === "LT9001"), ["LT9001", v1, 80]);
  assert.deepEqual(E.sb8["01"].MAT000101.find(l => l[0] === "LT9002"), ["LT9002", v2, 40]);
  assert.equal(saldoArmazem(E, "01", "MAT000102"), compressa + 50);
  assert.equal(chamar("GET", `${API}/saldo?produto=MAT000101`).corpo.lotes.some(l => l.lote === "LT9001"), true);

  // financeiro: um título a pagar com valor, fornecedor e vencimento = emissão + prazo do fornecedor (28 dias)
  assert.equal(E.se2.length, titulos + 1);
  const t = E.se2.find(x => x.filial === "01" && x.numero === nf.corpo.titulo.numero);
  assert.equal(t.valor, 518.5);
  assert.equal(t.saldo, 518.5);
  assert.equal(t.fornecedor, "000001");
  assert.equal(t.emissao, HOJE);
  assert.equal(t.vencimento, somaDias(HOJE, 28));
  assert.equal(nf.corpo.titulo.vencimento, t.vencimento);
  assert.match(t.historico, /NF 000123456\/1/);
  assert.match(t.origem, new RegExp(`PC ${pc.corpo.numero}`));

  // auditoria e histórico
  assert.match(E.auditoria[0].resumo, /NF 000123456\/1/);
  const hist = chamar("GET", `${API}/notas-entrada?dias=0`).corpo.notas;
  assert.equal(hist[0].tituloPagar.numero, t.numero);
  assert.equal(chamar("GET", `${API}/pedidos?status=atendido`).corpo.pedidos.some(p => p.numero === pc.corpo.numero), true);
});

test("recebimento parcial: pedido parcial e depois atendido; NF repetida do mesmo fornecedor = 409", () => {
  const { E, chamar } = sistema();
  const pc = pedidoDemo(E);
  const v = somaDias(HOJE, 300);
  const corpo = { pedido: pc.numero, numero: "77", serie: "1", emissao: somaDias(HOJE, -1),
                  itens: [{ produto: "MAT000101", quantidade: 200, lote: "LV2701", validade: v }] };
  const r1 = chamar("POST", `${API}/notas-entrada`, corpo, como("suprimentos"));
  assert.equal(r1.status, 201, JSON.stringify(r1.corpo));
  assert.equal(r1.corpo.statusPedido, "parcial");
  assert.equal(r1.corpo.valor, 760);
  assert.equal(r1.corpo.titulo.vencimento, somaDias(HOJE, 27));

  const dup = chamar("POST", `${API}/notas-entrada`, { ...corpo, numero: "000000077", itens: [{ produto: "MAT000103", quantidade: 10, lote: "G2701", validade: v }] });
  assert.equal(dup.status, 409);
  assert.match(dup.corpo.erro, /ja foi lancada/);

  const pend = chamar("GET", `${API}/pedidos?status=parcial`).corpo.pedidos.find(p => p.numero === pc.numero);
  assert.deepEqual(pend.itens.map(i => [i.produto, i.pendente]), [["MAT000101", 0], ["MAT000103", 300]]);

  const r2 = chamar("POST", `${API}/notas-entrada`, { ...corpo, numero: "78", itens: [{ produto: "MAT000103", quantidade: 300, lote: "G2701", validade: v }] });
  assert.equal(r2.status, 201, JSON.stringify(r2.corpo));
  assert.equal(r2.corpo.statusPedido, "atendido");
  assert.equal(chamar("POST", `${API}/notas-entrada`, { ...corpo, numero: "79" }).status, 409); // pedido já todo recebido
});

test("alcada: Compras aprova ate R$ 5.000,00; acima disso 403 e so a Gestao aprova", () => {
  const { E, chamar } = sistema();
  const acima = chamar("POST", `${API}/solicitacoes`, { centroCusto: "120101", itens: [{ produto: "MED000206", quantidade: 300 }] }, como("assistencial"));
  assert.equal(acima.status, 201);
  assert.equal(acima.corpo.valor, 5670);
  assert.equal(acima.corpo.acimaAlcada, true);
  const num = acima.corpo.numero;
  const negado = chamar("POST", `${API}/solicitacoes/${num}/aprovar`, undefined, como("suprimentos"));
  assert.equal(negado.status, 403);
  assert.match(negado.corpo.erro, /alcada/);
  assert.match(negado.corpo.erro, /R\$ 5\.670,00/);
  assert.match(negado.corpo.erro, /R\$ 5\.000,00/);
  assert.equal(E.sc1.find(s => s.numero === num).status, "aberta");

  const gestor = chamar("POST", `${API}/solicitacoes/${num}/aprovar`, undefined, como("gestor"));
  assert.equal(gestor.status, 200);
  assert.deepEqual(E.sc1.find(s => s.numero === num).decisao, { papel: "gestor", data: HOJE, motivo: "" });

  // exatamente no limite: Compras aprova
  const limite = chamar("POST", `${API}/solicitacoes`, { centroCusto: "160101", itens: [{ produto: "MAT000110", quantidade: 1562.5 }] }, como("suprimentos"));
  assert.equal(limite.corpo.valor, 5000);
  assert.equal(chamar("POST", `${API}/solicitacoes/${limite.corpo.numero}/aprovar`, undefined, como("suprimentos")).status, 200);

  // a da semente (R$ 5.620,00) também espera a Gestão
  const semente = E.sc1.find(s => s.filial === "01" && s.status === "aberta" && s.valor > 5000);
  assert.equal(chamar("POST", `${API}/solicitacoes/${semente.numero}/aprovar`, undefined, como("suprimentos")).status, 403);
});

test("solicitacao: 400 formato, 422 regra, 404/409 na aprovacao, motivo obrigatorio na reprovacao", () => {
  const { E, chamar } = sistema();
  const itens = [{ produto: "MAT000101", quantidade: 10 }];
  const seq = E.seq.SC1;
  const post = corpo => chamar("POST", `${API}/solicitacoes`, corpo, como("suprimentos")).status;
  assert.equal(post("x"), 400);
  assert.equal(post({ centroCusto: "160101" }), 400);
  assert.equal(post({ centroCusto: "160101", itens: [{ produto: "MAT000101", quantidade: "10" }] }), 400);
  assert.equal(post({ centroCusto: "160101", itens, observacao: 5 }), 400);
  assert.equal(post({ centroCusto: "110000", itens }), 422); // sintético
  assert.equal(post({ centroCusto: "110401", itens }), 422); // bloqueado
  assert.equal(post({ centroCusto: "250101", itens }), 422); // CC de outra unidade
  assert.equal(post({ itens }), 422);                        // sem CC (U_HMVLDCC)
  assert.equal(post({ centroCusto: "160101", itens: [{ produto: "XYZ", quantidade: 1 }] }), 422);
  assert.equal(post({ centroCusto: "160101", itens: [{ produto: "MAT000101", quantidade: 0 }] }), 422);
  assert.equal(post({ centroCusto: "160101", itens: [{ produto: "MAT000101", quantidade: 1.234 }] }), 422);
  assert.equal(post({ centroCusto: "160101", itens, observacao: "x".repeat(121) }), 422);
  assert.equal(E.seq.SC1, seq, "nenhum numero consumido");

  const aberta = E.sc1.find(s => s.filial === "01" && s.status === "aberta" && s.valor <= 5000);
  assert.equal(chamar("POST", `${API}/solicitacoes/999999/aprovar`, undefined, como("suprimentos")).status, 404);
  assert.equal(chamar("POST", `${API}/solicitacoes/${aberta.numero}/aprovar`, undefined, { papel: "suprimentos", filial: "02" }).status, 404);
  assert.equal(chamar("POST", `${API}/solicitacoes/${aberta.numero}/reprovar`, {}, como("suprimentos")).status, 400);
  assert.equal(chamar("POST", `${API}/solicitacoes/${aberta.numero}/reprovar`, { motivo: "  " }, como("suprimentos")).status, 400);
  const rep = chamar("POST", `${API}/solicitacoes/${aberta.numero}/reprovar`, { motivo: "Sem verba no mes" }, como("suprimentos"));
  assert.equal(rep.status, 200);
  assert.deepEqual(E.sc1.find(s => s.numero === aberta.numero).decisao, { papel: "suprimentos", data: HOJE, motivo: "Sem verba no mes" });
  assert.equal(chamar("POST", `${API}/solicitacoes/${aberta.numero}/aprovar`, undefined, como("suprimentos")).status, 409);
  assert.equal(chamar("POST", `${API}/solicitacoes/${aberta.numero}/reprovar`, { motivo: "de novo" }, como("suprimentos")).status, 409);
  const atendida = E.sc1.find(s => s.filial === "01" && s.status === "atendida");
  assert.equal(chamar("POST", `${API}/solicitacoes/${atendida.numero}/aprovar`).status, 409);
});

test("pedido: so solicitacao aprovada desta unidade; fornecedor valido; mesmo produto de varias solicitacoes vira uma linha", () => {
  const { E, chamar } = sistema();
  const aberta = E.sc1.find(s => s.filial === "01" && s.status === "aberta");
  const aprovada = E.sc1.find(s => s.filial === "01" && s.status === "aprovada");
  const de03 = E.sc1.find(s => s.filial === "03");
  const post = corpo => chamar("POST", `${API}/pedidos`, corpo, como("suprimentos"));
  const seq = E.seq.SC7;
  assert.equal(post([]).status, 400);
  assert.equal(post({ solicitacoes: [], fornecedor: "000001" }).status, 400);
  assert.equal(post({ solicitacoes: [1], fornecedor: "000001" }).status, 400);
  assert.equal(post({ solicitacoes: [aprovada.numero] }).status, 400);
  assert.equal(post({ solicitacoes: [aprovada.numero], fornecedor: "999999" }).status, 422);
  assert.equal(post({ solicitacoes: [de03.numero], fornecedor: "000001" }).status, 422);
  const r409 = post({ solicitacoes: [aprovada.numero, aberta.numero], fornecedor: "000001" });
  assert.equal(r409.status, 409);
  assert.equal(E.sc1.find(s => s.numero === aprovada.numero).status, "aprovada", "nada gravado");
  assert.equal(E.seq.SC7, seq);

  const nova = () => chamar("POST", `${API}/solicitacoes`, { centroCusto: "110201", itens: [{ produto: "MAT000104", quantidade: 10 }] }).corpo.numero;
  const a = nova(), b = nova();
  for (const n of [a, b]) assert.equal(chamar("POST", `${API}/solicitacoes/${n}/aprovar`).status, 200);
  const pc = post({ solicitacoes: [a, b, aprovada.numero, a], fornecedor: "000005" });
  assert.equal(pc.status, 201, JSON.stringify(pc.corpo));
  assert.deepEqual(pc.corpo.solicitacoes, [a, b, aprovada.numero]);
  const fio = pc.corpo.itens.find(i => i.produto === "MAT000104");
  assert.equal(fio.quantidade, 20 + aprovada.itens.find(i => i.produto === "MAT000104").quantidade);
  assert.equal(pc.corpo.valor, Math.round(pc.corpo.itens.reduce((s, i) => s + i.total, 0) * 100) / 100);
  assert.equal(post({ solicitacoes: [a], fornecedor: "000005" }).status, 409); // já virou pedido
});

test("sugestao pelo ponto de pedido: 2 x ponto - saldo no CC do almoxarifado; repetir = 409; nada abaixo = 422", () => {
  const { E, chamar } = sistema();
  const previa = chamar("GET", `${API}/solicitacoes/sugestao`).corpo;
  assert.equal(previa.centroCusto, "160101");
  assert.ok(previa.itens.length > 0);
  const r = chamar("POST", `${API}/solicitacoes/sugestao`, undefined, como("farmacia"));
  assert.equal(r.status, 201, JSON.stringify(r.corpo));
  assert.equal(r.corpo.centroCusto, "160101");
  assert.deepEqual(r.corpo.itens.map(i => i.produto), previa.itens.map(i => i.produto));
  for (const i of r.corpo.itens) {
    const p = E.produtos[i.produto], saldo = previa.itens.find(x => x.produto === i.produto).saldo;
    assert.ok(saldo < p.emin);
    assert.equal(i.quantidade, Math.ceil(2 * p.emin - saldo));
  }
  assert.equal(r.corpo.itens.find(i => i.produto === "MAT000110").quantidade, 250); // saldo 150, ponto 200
  const sc = E.sc1.find(s => s.numero === r.corpo.numero);
  assert.equal(sc.origem, "sugestao");
  assert.equal(sc.status, "aberta");

  // de novo: tudo já está numa sugestão em aberto
  const dup = chamar("POST", `${API}/solicitacoes/sugestao`, undefined, como("suprimentos"));
  assert.equal(dup.status, 409);
  assert.deepEqual(dup.corpo.solicitacoes, [r.corpo.numero]);
  // aprovada ainda conta como em aberto (não virou pedido)
  assert.equal(chamar("POST", `${API}/solicitacoes/${r.corpo.numero}/aprovar`).status, 200);
  assert.equal(chamar("POST", `${API}/solicitacoes/sugestao`).status, 409);
  // um material novo abaixo do ponto: sugere só ele e informa os que já estavam
  E.sb2["01"].MAT000102 = 10;
  const so1 = chamar("POST", `${API}/solicitacoes/sugestao`);
  assert.equal(so1.status, 201);
  assert.deepEqual(so1.corpo.itens.map(i => [i.produto, i.quantidade]), [["MAT000102", 390]]);
  assert.equal(so1.corpo.ignorados.length, r.corpo.itens.length);

  // CC de cada unidade
  assert.equal(chamar("POST", `${API}/solicitacoes/sugestao`, undefined, { filial: "02" }).corpo.centroCusto, "250101");
  assert.equal(chamar("POST", `${API}/solicitacoes/sugestao`, undefined, { filial: "03" }).corpo.centroCusto, "350101");
  assert.equal(chamar("POST", `${API}/solicitacoes/sugestao`, undefined, { filial: "04" }).corpo.centroCusto, "490101");

  const outro = sistema();
  for (const p of Object.values(outro.E.produtos)) p.emin = 0;
  const nada = outro.chamar("POST", `${API}/solicitacoes/sugestao`);
  assert.equal(nada.status, 422);
  assert.match(nada.corpo.erro, /Nenhum material abaixo do ponto de pedido/);
});

test("perfis: quem nao pode gravar recebe 403 (leitura liberada)", () => {
  const { E, chamar } = sistema();
  const sc = { centroCusto: "160101", itens: [{ produto: "MAT000101", quantidade: 1 }] };
  const aberta = E.sc1.find(s => s.filial === "01" && s.status === "aberta" && s.valor <= 5000);
  const aprovada = E.sc1.find(s => s.filial === "01" && s.status === "aprovada");
  const pc = pedidoDemo(E);
  const nf = { pedido: pc.numero, numero: "1", serie: "1", emissao: HOJE, itens: [{ produto: "MAT000101", quantidade: 1, lote: "A1", validade: somaDias(HOJE, 90) }] };
  assert.equal(chamar("POST", `${API}/solicitacoes`, sc, como("financeiro")).status, 403);
  for (const p of ["assistencial", "academico"]) assert.equal(chamar("POST", `${API}/solicitacoes`, sc, como(p)).status, 201, p);
  for (const p of ["assistencial", "academico", "financeiro"]) assert.equal(chamar("POST", `${API}/solicitacoes/sugestao`, undefined, como(p)).status, 403, p);
  for (const p of ["farmacia", "assistencial", "financeiro", "academico"]) {
    assert.equal(chamar("POST", `${API}/solicitacoes/${aberta.numero}/aprovar`, undefined, como(p)).status, 403, p);
    assert.equal(chamar("POST", `${API}/solicitacoes/${aberta.numero}/reprovar`, { motivo: "x" }, como(p)).status, 403, p);
    assert.equal(chamar("POST", `${API}/pedidos`, { solicitacoes: [aprovada.numero], fornecedor: "000001" }, como(p)).status, 403, p);
  }
  for (const p of ["assistencial", "financeiro", "academico"]) assert.equal(chamar("POST", `${API}/notas-entrada`, nf, como(p)).status, 403, p);
  assert.equal(chamar("POST", `${API}/notas-entrada`, nf, como("farmacia")).status, 201);
  for (const rota of ["solicitacoes", "solicitacoes/sugestao", "pedidos", "notas-entrada"])
    assert.equal(chamar("GET", `${API}/${rota}`, undefined, como("financeiro")).status, 200, rota);
});

test("nota recusada nao deixa rastro: estoque, SE2, pedido, notas e numeracao iguais", () => {
  const { E, chamar } = sistema();
  const pc = pedidoDemo(E);
  const foto = () => JSON.stringify({ sb2: E.sb2, sb8: E.sb8, se2: E.se2, sc7: E.sc7, sf1: E.sf1, seq: E.seq });
  const antes = foto();
  const v = somaDias(HOJE, 200);
  const base = { pedido: pc.numero, numero: "5001", serie: "1", emissao: HOJE };
  const luva = { produto: "MAT000101", quantidade: 10, lote: "X1", validade: v };
  const casos = [
    [{ ...base, itens: [luva, { produto: "MAT000103", quantidade: 301, lote: "X2", validade: v }] }, 422, /pendente/],
    [{ ...base, itens: [luva, { ...luva, quantidade: 191 }] }, 422, /pendente/],                 // linhas do mesmo produto somadas
    [{ ...base, itens: [{ produto: "MAT000101", quantidade: 10 }] }, 422, /lote/],
    [{ ...base, itens: [{ ...luva, validade: HOJE }] }, 422, /depois de hoje/],
    [{ ...base, itens: [{ ...luva, validade: "2027-02-30" }] }, 422, /validade/],
    [{ ...base, itens: [{ ...luva, lote: "LV2601" }] }, 422, /ja existe com validade/],         // lote do estoque com outra validade
    [{ ...base, itens: [luva, { ...luva, validade: somaDias(v, 1) }] }, 422, /ja existe com validade/],
    [{ ...base, itens: [{ ...luva, lote: "ABCDEFGHIJK" }] }, 422, /lote/i],
    [{ ...base, itens: [{ produto: "MAT000102", quantidade: 1 }] }, 422, /nao consta/],
    [{ ...base, itens: [{ ...luva, quantidade: -1 }] }, 422, /Quantidade/],
    [{ ...base, numero: "1234567890", itens: [luva] }, 422, /digitos/],
    [{ ...base, numero: "0", itens: [luva] }, 422, /digitos/],
    [{ ...base, serie: "ABCD", itens: [luva] }, 422, /Serie/],
    [{ ...base, emissao: somaDias(HOJE, 1), itens: [luva] }, 422, /futura/],
    [{ ...base, emissao: "03/12/2026", itens: [luva] }, 422, /emissao/],
    [{ ...base, pedido: "999999", itens: [luva] }, 422, /nao encontrado/],
    [{ ...base, itens: [] }, 400],
    [{ ...base, serie: 1, itens: [luva] }, 400],
    [{ ...base, numero: undefined, itens: [luva] }, 400],
    [{ ...base, itens: [{ ...luva, lote: 5 }] }, 400],
    [{ ...base, itens: [{ produto: "MAT000101", quantidade: "10" }] }, 400],
    ["nao eh objeto", 400]
  ];
  for (const [corpo, status, re] of casos) {
    const r = chamar("POST", `${API}/notas-entrada`, corpo, como("suprimentos"));
    assert.equal(r.status, status, JSON.stringify([corpo, r.corpo]));
    if (re) assert.match(r.corpo.erro, re);
  }
  assert.equal(foto(), antes);
});

test("falha no meio da gravacao (depois da entrada no estoque): o roteador desfaz tudo, inclusive o numero do titulo", () => {
  const { E, chamar } = sistema();
  const pc = pedidoDemo(E);
  const antes = JSON.stringify({ sb8: E.sb8, se2: E.se2, sc7: E.sc7, sf1: E.sf1, seq: E.seq });
  const luvas = saldoArmazem(E, "01", "MAT000101");
  // push que falha (não enumerável: a cópia da transação não leva)
  Object.defineProperty(E.se2, "push", { value: () => { throw new Error("falha simulada no SE2"); }, enumerable: false });
  const r = chamar("POST", `${API}/notas-entrada`, { pedido: pc.numero, numero: "9", serie: "1", emissao: HOJE,
    itens: [{ produto: "MAT000101", quantidade: 200, lote: "LZ1", validade: somaDias(HOJE, 100) }] }, como("suprimentos"));
  assert.equal(r.status, 500);
  assert.equal(saldoArmazem(E, "01", "MAT000101"), luvas);
  assert.equal(JSON.stringify({ sb8: E.sb8, se2: E.se2, sc7: E.sc7, sf1: E.sf1, seq: E.seq }), antes);
  assert.equal(E.auditoria.some(a => /notas-entrada/.test(a.rota)), false);
});

test("alertas e indicadores: aprovacao pendente, pedido atrasado e compras no mes", () => {
  const { E, chamar } = sistema();
  const p1 = chamar("GET", `${API}/painel`).corpo;
  const al = p1.alertas.filter(a => a.dominio === "suprimentos");
  assert.ok(al.some(a => a.tom === "atencao" && a.link === "#/compras/aprovar"));
  const ind = Object.fromEntries(p1.indicadores.filter(i => i.dominio === "suprimentos").map(i => [i.rotulo, i]));
  assert.equal(ind["Solicitações aguardando aprovação"].valor, 2);
  assert.equal(ind["Pedidos em aberto"].formato, "moeda");
  assert.equal(ind["Pedidos em aberto"].valor, pedidoDemo(E).valor);
  assert.equal(ind["Compras no mês"].destaque, true);
  assert.equal(ind["Compras no mês"].formato, "moeda");

  const p2 = chamar("GET", `${API}/painel`, undefined, { filial: "02" }).corpo;
  assert.ok(p2.alertas.some(a => a.dominio === "suprimentos" && a.tom === "critico" && a.link === "#/recebimento"));
  const complexo = chamar("GET", `${API}/painel/complexo`).corpo.unidades;
  assert.ok(complexo.every(u => u.indicadores.some(i => i.rotulo === "Compras no mês" && i.destaque)));

  // um pedido novo entra em "Compras no mês"
  const aprovada = E.sc1.find(s => s.filial === "01" && s.status === "aprovada");
  const pc = chamar("POST", `${API}/pedidos`, { solicitacoes: [aprovada.numero], fornecedor: "000005" }, como("suprimentos"));
  const depois = chamar("GET", `${API}/painel`).corpo.indicadores.find(i => i.rotulo === "Compras no mês");
  assert.equal(depois.valor, Math.round((ind["Compras no mês"].valor + pc.corpo.valor) * 100) / 100);

  // receber o que falta do pedido atrasado tira o alerta crítico da unidade 02
  const atrasado = E.sc7.find(p => p.filial === "02" && p.status === "parcial");
  const itens = atrasado.itens.filter(i => i.recebido < i.quantidade)
    .map(i => ({ produto: i.produto, quantidade: i.quantidade - i.recebido, lote: "OC2612", validade: somaDias(HOJE, 365) }));
  const nf = chamar("POST", `${API}/notas-entrada`, { pedido: atrasado.numero, numero: "445", serie: "2", emissao: HOJE, itens }, { filial: "02", papel: "farmacia" });
  assert.equal(nf.status, 201, JSON.stringify(nf.corpo));
  assert.equal(nf.corpo.statusPedido, "atendido");
  const p2b = chamar("GET", `${API}/painel`, undefined, { filial: "02" }).corpo;
  assert.equal(p2b.alertas.some(a => a.dominio === "suprimentos" && a.tom === "critico"), false);
});

test("produto e fornecedor so valem se forem do cadastro (antes: SC com valor NaN e titulo com vencimento NaN-NaN-NaN)", () => {
  const { E, chamar } = sistema();
  const antes = JSON.stringify(E);
  const sc = chamar("POST", `${API}/solicitacoes`, { centroCusto: "140101", itens: [{ produto: "constructor", quantidade: 1 }] }, como("suprimentos"));
  assert.equal(sc.status, 422);
  assert.match(sc.corpo.erro, /Produto constructor nao encontrado/);
  const aprovada = E.sc1.find(s => s.filial === "01" && s.status === "aprovada" && !s.pedido);
  for (const fornecedor of ["constructor", "__proto__", "toString"])
    assert.equal(chamar("POST", `${API}/pedidos`, { solicitacoes: [aprovada.numero], fornecedor }, como("suprimentos")).status, 422, fornecedor);
  assert.equal(JSON.stringify(E), antes);
});
