/*
 * Regras do app Hospital Modelo: um arquivo só, usado pelo app no navegador
 * (modo demonstração) e pela API simulada em Node.
 *
 * Espelham os fontes ADVPL/TLPP do projeto:
 *   U_HMVLDCC  -> validaCC        (centro de custo analítico e ativo)
 *   U_HMLOTES  -> lotesFEFO       (lotes válidos, do que vence antes para o que vence depois)
 *   U_HMRQKIT  -> requisitar      (validação, explosão do kit, FEFO, faltas juntas, gravação)
 *   HMESTAPI   -> consultarSaldo, requisitar e alertas devolvem {status, corpo}, como a API
 *   HMEST004   -> alertas         (ponto de pedido e lotes vencidos ou vencendo)
 *
 * Dados fictícios. As mensagens são sem acento, iguais às dos fontes (que só aceitam ASCII).
 */
(function (raiz, fabrica) {
  const api = fabrica();
  if (typeof module === "object" && module.exports) module.exports = api;
  else raiz.HMRegras = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const DIAS_AVISO = 30; // ES_HMDIASV
  const MAX_LINHAS = 999; // limite de itens da MATA241
  const MAX_KITS = 999; // ZZ3_QTDKIT é N 3
  const TAM_CIRURGIA = 15; // ZZ3_CIRURG é C 15

  const PRODUTOS = {
    MAT000101: { desc: "Luva cirúrgica estéril nº 7,5 (par)", um: "PR", local: "01", rastro: "L", emin: 120 },
    MAT000102: { desc: "Compressa cirúrgica 45 x 50 cm", um: "UN", local: "01", rastro: "N", emin: 200 },
    MAT000103: { desc: "Gaze estéril 7,5 x 7,5 cm (pacote com 10)", um: "PC", local: "01", rastro: "L", emin: 150 },
    MAT000104: { desc: "Fio de sutura absorvível 1-0", um: "UN", local: "01", rastro: "L", emin: 60 },
    MAT000105: { desc: "Lâmina de bisturi nº 22", um: "UN", local: "01", rastro: "L", emin: 80 },
    MAT000106: { desc: "Sonda vesical de demora 2 vias nº 14", um: "UN", local: "01", rastro: "L", emin: 30 },
    MED000201: { desc: "Clorexidina degermante 2% 100 mL", um: "FR", local: "02", rastro: "L", emin: 40 }
  };

  const KITS = {
    "000001": { desc: "Kit cesariana", cc: "110301", bloq: false,
      itens: [["MAT000101", 6], ["MAT000102", 10], ["MAT000103", 5], ["MAT000104", 3], ["MAT000105", 2], ["MAT000106", 1], ["MED000201", 1]] },
    "000002": { desc: "Kit apendicectomia", cc: "110201", bloq: false,
      itens: [["MAT000101", 4], ["MAT000102", 8], ["MAT000103", 4], ["MAT000104", 2], ["MAT000105", 1], ["MED000201", 1]] },
    "000003": { desc: "Kit histerectomia", cc: "110201", bloq: true,
      itens: [["MAT000101", 6], ["MAT000104", 4]] }
  };

  const CCS = {
    "110000": { desc: "Bloco cirúrgico", classe: "1", bloq: false },
    "110201": { desc: "Centro Cirúrgico Geral", classe: "2", bloq: false },
    "110301": { desc: "Centro Obstétrico", classe: "2", bloq: false },
    "110401": { desc: "Hemodinâmica", classe: "2", bloq: true }
  };

  // ---------- Datas (AAAA-MM-DD, no fuso local) ----------
  const dois = n => String(n).padStart(2, "0");
  const isoDe = d => `${d.getFullYear()}-${dois(d.getMonth() + 1)}-${dois(d.getDate())}`;
  const hojeISO = () => isoDe(new Date());
  function somaDias(iso, n) {
    const [a, m, d] = iso.split("-").map(Number);
    return isoDe(new Date(a, m - 1, d + n));
  }
  const diasEntre = (de, ate) => {
    const [a1, m1, d1] = de.split("-").map(Number), [a2, m2, d2] = ate.split("-").map(Number);
    return Math.round((Date.UTC(a2, m2 - 1, d2) - Date.UTC(a1, m1 - 1, d1)) / 864e5);
  };

  // ---------- Estoque inicial (validades relativas a "hoje", para a demonstração não envelhecer) ----------
  function estoqueInicial(hoje) {
    const dia = n => somaDias(hoje, n);
    return {
      sb2: { MAT000102: 260 }, // saldo dos materiais SEM lote
      sb8: { // lotes: [lote, validade, saldo]
        MAT000101: [["LV2511", dia(-3), 12], ["LV2601", dia(21), 8], ["LV2603", dia(95), 60], ["LV2607", dia(210), 80]],
        MAT000103: [["G2602", dia(40), 90], ["G2605", dia(150), 50]],
        MAT000104: [["F2604", dia(120), 40], ["F2609", dia(280), 30]],
        MAT000105: [["B2608", dia(250), 95]],
        MAT000106: [["S2512", dia(12), 3], ["S2606", dia(180), 20]],
        MED000201: [["C2601", dia(25), 18], ["C2604", dia(130), 30]]
      },
      proxZZ3: 2,
      proxDoc: 4513,
      zz3: []
    };
  }

  const num6 = n => String(n).padStart(6, "0");
  const num9 = n => String(n).padStart(9, "0");

  // ---------- U_HMLOTES ----------
  function lotesFEFO(E, cod, hoje) {
    return (E.sb8[cod] || [])
      .filter(l => l[1] >= hoje && l[2] > 0)
      .sort((a, b) => (a[1] === b[1] ? a[0].localeCompare(b[0]) : a[1].localeCompare(b[1])));
  }

  // Saldo do armazém (SB2): para material com lote, a soma de TODOS os lotes, inclusive vencidos
  function saldoArmazem(E, cod) {
    const p = PRODUTOS[cod];
    if (!p) return 0;
    if (p.rastro === "L") return (E.sb8[cod] || []).reduce((s, l) => s + l[2], 0);
    return E.sb2[cod] || 0;
  }

  // ---------- U_HMVLDCC ----------
  function validaCC(cc) {
    const c = CCS[cc];
    if (!cc) return "Informe o centro de custo do setor.";
    if (!c) return `Centro de custo ${cc} nao existe.`;
    if (c.classe !== "2") return `Centro de custo ${cc} eh sintetico (agrupador). Use um centro de custo analitico.`;
    if (c.bloq) return `Centro de custo ${cc} esta bloqueado.`;
    return "";
  }

  // ---------- GET /api/hm/v1/saldo ----------
  function consultarSaldo(E, query, hoje) {
    const cod = String((query && query.produto) || "").trim();
    if (!cod) return { status: 400, corpo: { erro: "Informe o produto (parametro produto)." } };
    const p = PRODUTOS[cod];
    if (!p) return { status: 404, corpo: { erro: `Produto ${cod} nao encontrado.` } };
    const local = String((query && query.local) || "").trim() || p.local;
    // O catálogo da demonstração tem um armazém por produto; outro armazém tem saldo zero.
    const mesmoLocal = local === p.local;
    return {
      status: 200,
      corpo: {
        produto: cod,
        descricao: p.desc,
        local,
        unidade: p.um,
        saldo: mesmoLocal ? saldoArmazem(E, cod) : 0,
        pontoPedido: p.emin,
        lotes: mesmoLocal && p.rastro === "L"
          ? lotesFEFO(E, cod, hoje).map(l => ({ lote: l[0], validade: l[1], disponivel: l[2] }))
          : []
      }
    };
  }

  // ---------- POST /api/hm/v1/requisicoes (validação da API + U_HMRQKIT) ----------
  function requisitar(E, corpo, hoje) {
    // 400: pedido mal formado (o que a API confere antes de chamar a regra)
    if (!corpo || typeof corpo !== "object" || Array.isArray(corpo))
      return { status: 400, corpo: { erro: "Corpo da requisicao nao eh um JSON valido." } };
    if (typeof corpo.kit !== "string" || !corpo.kit.trim())
      return { status: 400, corpo: { erro: "Informe o kit (texto)." } };
    if (typeof corpo.quantidade !== "number" || !Number.isFinite(corpo.quantidade))
      return { status: 400, corpo: { erro: "Informe a quantidade de kits (numero)." } };
    if (typeof corpo.cirurgia !== "string" || !corpo.cirurgia.trim())
      return { status: 400, corpo: { erro: "Informe o numero da cirurgia (texto)." } };

    const recusa = msg => ({ status: 422, corpo: { erro: msg } });
    const kit = corpo.kit.trim(), qtd = corpo.quantidade, cirurgia = corpo.cirurgia.trim();
    let cc = typeof corpo.centroCusto === "string" ? corpo.centroCusto.trim() : "";

    // 422: a regra recusou (U_HMRQKIT)
    if (qtd <= 0) return recusa("Informe a quantidade de kits (maior que zero).");
    if (!Number.isInteger(qtd)) return recusa("A quantidade de kits deve ser um numero inteiro.");
    if (qtd > MAX_KITS) return recusa(`A quantidade de kits passa do limite (${MAX_KITS}).`);
    if (cirurgia.length > TAM_CIRURGIA) return recusa(`O numero da cirurgia passa de ${TAM_CIRURGIA} caracteres.`);
    const k = KITS[kit];
    if (!k) return recusa(`Kit ${kit} nao encontrado.`);
    if (k.bloq) return recusa(`Kit ${kit} esta bloqueado.`);
    cc = cc || k.cc;
    const erroCC = validaCC(cc);
    if (erroCC) return recusa(erroCC);

    // Explosão do kit + FEFO + saldo, juntando TODAS as faltas
    const itens = [], faltas = [];
    for (const [cod, q] of k.itens) {
      const p = PRODUTOS[cod];
      let falta = q * qtd;
      if (p.rastro === "L") {
        for (const l of lotesFEFO(E, cod, hoje)) {
          if (falta <= 0) break;
          const usar = Math.min(falta, l[2]);
          itens.push({ produto: cod, descricao: p.desc, local: p.local, unidade: p.um, lote: l[0], validade: l[1], quantidade: usar });
          falta -= usar;
        }
        if (falta > 0) faltas.push(`${cod} ${p.desc}: faltam ${falta} em lotes dentro da validade`);
      } else {
        const disp = E.sb2[cod] || 0;
        if (disp < falta) faltas.push(`${cod} ${p.desc}: pede ${falta}, disponivel ${disp}`);
        else itens.push({ produto: cod, descricao: p.desc, local: p.local, unidade: p.um, lote: "", validade: "", quantidade: falta });
      }
    }
    if (faltas.length) return recusa("Saldo insuficiente:\n- " + faltas.join("\n- "));
    if (!itens.length) return recusa("O kit nao tem materiais.");
    if (itens.length > MAX_LINHAS) return recusa("A requisicao passa de 999 linhas (limite da MATA241). Divida em mais de uma.");

    // "Transação": tudo foi conferido antes; aqui baixa tudo de uma vez
    for (const it of itens) {
      if (it.lote) E.sb8[it.produto].find(l => l[0] === it.lote)[2] -= it.quantidade;
      else E.sb2[it.produto] -= it.quantidade;
    }
    const numero = num6(E.proxZZ3++), documento = num9(E.proxDoc++);
    E.zz3.unshift({ numero, documento, data: hoje, kit, quantidade: qtd, centroCusto: cc, cirurgia });
    return { status: 201, corpo: { numero, documento, mensagem: "Requisicao gravada.", itens } };
  }

  // ---------- GET /api/hm/v1/alertas (as mesmas consultas do job HMEST004) ----------
  function alertas(E, hoje, dias) {
    const nDias = Number.isInteger(dias) && dias >= 0 ? dias : DIAS_AVISO;
    const limite = somaDias(hoje, nDias);
    const pontoPedido = Object.entries(PRODUTOS)
      .filter(([cod, p]) => p.emin > 0 && saldoArmazem(E, cod) < p.emin)
      .map(([cod, p]) => ({ produto: cod, descricao: p.desc, unidade: p.um, saldo: saldoArmazem(E, cod), pontoPedido: p.emin }));
    const lotes = [];
    for (const [cod, ls] of Object.entries(E.sb8))
      for (const [lote, validade, saldo] of ls)
        if (saldo > 0 && validade <= limite)
          lotes.push({ produto: cod, descricao: PRODUTOS[cod].desc, local: PRODUTOS[cod].local, lote, validade, saldo,
                       vencido: validade < hoje, dias: diasEntre(hoje, validade) });
    lotes.sort((a, b) => a.validade.localeCompare(b.validade) || a.produto.localeCompare(b.produto));
    return { status: 200, corpo: { dias: nDias, pontoPedido, lotes } };
  }

  return {
    DIAS_AVISO, PRODUTOS, KITS, CCS,
    hojeISO, somaDias, diasEntre, estoqueInicial,
    lotesFEFO, saldoArmazem, validaCC,
    consultarSaldo, requisitar, alertas
  };
});
