/*
 * Centro cirúrgico e farmácia: agenda de cirurgias e prescrição/dispensação de medicamentos.
 *
 *   E.cirurgias  [{filial, numero, data, hora, sala, prontuario, procedimento, kit, centroCusto, cirurgiao,
 *                  status: agendada|realizada|cancelada, requisicao, motivoCancelamento, canceladaEm}]
 *   E.prescricoes [{filial, numero, data, prontuario, internacao, setor, medico, itens: [{produto, quantidade, posologia}],
 *                  status: pendente|dispensada|cancelada, documento, dispensadaEm, motivoCancelamento}]
 *
 * Fluxos que atravessam módulos (docs/07 §8):
 *   - realizar a cirurgia = requisitarKit (U_HMRQKIT) com o número da cirurgia e o paciente: SD3 + ZZ3 no CC do centro cirúrgico;
 *   - dispensar a prescrição = planejarItens + gravarSaida com TM 502, CC do setor da internação e o paciente na SD3.
 * Regra de ouro: conferir tudo antes, gravar depois. Se algo falhar no meio, o roteador desfaz (transação).
 */
import { ok, erro, proximo, texto, ehObjeto, diasDaQuery, arred } from "../nucleo/util.js";
import { somaDias, isoValido, idade } from "../nucleo/datas.js";
import { descCC, validaCC, existe } from "./cadastros.js";
import { disponivel, planejarItens, gravarSaida, novoDoc, requisitarKit, descricaoItem, TM_DISPENSACAO } from "./estoque.js";
import { paciente as buscarPaciente, internacaoAtiva } from "./assistencial.js";

export const id = "cirurgia";

// Salas de cada unidade e o centro de custo em que o consumo cai (a faculdade, 04, não tem centro cirúrgico)
export const SALAS = {
  "01": [["CC-1", "110201"], ["CC-2", "110201"], ["CC-3", "110201"], ["CO-1", "110301"]],
  "02": [["CO-1", "210101"], ["CO-2", "210101"], ["CO-3", "210101"]],
  "03": [["CE-1", "310101"], ["CE-2", "310101"], ["CE-3", "310101"]]
};
// Nomes inventados
const CIRURGIOES = {
  "01": ["Dr. Álvaro Menezes", "Dra. Beatriz Sampaio", "Dr. Otávio Rezende"],
  "02": ["Dra. Denise Arantes", "Dra. Fernanda Lacerda"],
  "03": ["Dr. Gustavo Paranhos", "Dra. Isabela Furtado"]
};
const STATUS_PRESCRICAO = ["pendente", "dispensada", "cancelada"];
const TAM_PROCEDIMENTO = 60, TAM_TEXTO = 120, MAX_ITENS_PRESCRICAO = 20;

const temCentro = filial => !!SALAS[filial];
const sala = (filial, cod) => (SALAS[filial] || []).find(([s]) => s === cod);
const semAcento = s => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "");
const normal = s => semAcento(s).toLowerCase().trim();
const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;

// ---------- Regras que valem para mais de uma rota ----------

// O kit tem saldo AGORA nesta unidade? (só lê: disponivel() do estoque, sem gravar)
function situacaoKit(E, filial, codKit, hoje) {
  const k = E.kits[codKit];
  if (!k) return { kitDisponivel: false, kitBloqueado: false, faltas: [] };
  const faltas = k.itens
    .map(([cod, q]) => ({ produto: cod, descricao: E.produtos[cod].desc, unidade: E.produtos[cod].um, precisa: q,
                          disponivel: disponivel(E, filial, cod, hoje) }))
    .filter(f => f.disponivel < f.precisa);
  return { kitDisponivel: !k.bloq && !faltas.length, kitBloqueado: !!k.bloq, faltas };
}

// Segurança do paciente: alguma alergia dele aparece na descrição de um produto? (Dipirona, Iodo...)
export function alergiaConflito(E, pac, itens) {
  for (const a of (pac && pac.alergias) || []) {
    const palavra = normal(a);
    if (!palavra) continue;
    for (const it of itens) {
      const p = E.produtos[it.produto];
      if (p && normal(p.desc).includes(palavra)) return { alergia: a, produto: it.produto, descricao: p.desc };
    }
  }
  return null;
}
const msgAlergia = c => `Paciente alergico a ${semAcento(c.alergia)}: ${c.produto} ${semAcento(c.descricao)}. Prescricao recusada.`;

const itemSD3 = (E, l) => {
  const p = E.produtos[l.produto];
  return { produto: l.produto, descricao: p.desc, local: l.local, unidade: p.um, lote: l.lote, validade: l.validade,
           quantidade: l.quantidade, custo: l.custo };
};

const linhasDoc = (E, filial, doc) => (doc ? E.sd3.filter(l => l.filial === filial && l.doc === doc).map(l => itemSD3(E, l)) : []);

function visaoCirurgia(E, filial, c, hoje) {
  const pac = buscarPaciente(E, c.prontuario);
  const int = internacaoAtiva(E, filial, c.prontuario);
  const k = E.kits[c.kit];
  const v = { ...c, nomePaciente: pac ? pac.nome : "", idade: pac ? idade(pac.nascimento, hoje) : null, sexo: pac ? pac.sexo : "",
              alergias: pac ? pac.alergias || [] : [], leito: int ? int.leito : "", descricaoKit: k ? k.desc : "",
              descricaoCC: descCC(E, filial, c.centroCusto), kitDisponivel: null, kitBloqueado: false, faltas: [], documento: "", itens: [] };
  if (c.status === "agendada") Object.assign(v, situacaoKit(E, filial, c.kit, hoje));
  if (c.status === "realizada") {
    const z = (E.zz3 || []).find(x => x.filial === filial && x.numero === c.requisicao);
    if (z) { v.documento = z.documento; v.itens = linhasDoc(E, filial, z.documento); }
  }
  return v;
}

function visaoPrescricao(E, filial, p, hoje) {
  const pac = buscarPaciente(E, p.prontuario);
  const int = internacaoAtiva(E, filial, p.prontuario);
  const internado = !!int && int.numero === p.internacao;
  const daInternacao = (E.internacoes || []).find(i => i.filial === filial && i.numero === p.internacao);
  const pendente = p.status === "pendente";
  // total por produto (o mesmo medicamento pode vir em duas linhas, com posologias diferentes)
  const total = {};
  for (const it of p.itens) total[it.produto] = arred((total[it.produto] || 0) + it.quantidade, 4);
  const itens = p.itens.map(it => {
    const pr = E.produtos[it.produto];
    const disp = pendente ? disponivel(E, filial, it.produto, hoje) : null;
    return { ...it, descricao: pr ? pr.desc : "", unidade: pr ? pr.um : "", disponivel: disp, falta: pendente && disp < total[it.produto] };
  });
  let faltas = "";
  if (pendente) {
    const plano = planejarItens(E, filial, p.itens.map(({ produto, quantidade }) => ({ produto, quantidade })), hoje);
    if (plano.erro) faltas = plano.erro.corpo.erro;
  }
  return { ...p, itens, nomePaciente: pac ? pac.nome : "", idade: pac ? idade(pac.nascimento, hoje) : null,
           alergias: pac ? pac.alergias || [] : [], leito: int ? int.leito : daInternacao ? daInternacao.leito : "",
           descricaoSetor: descCC(E, filial, int ? int.setor : p.setor), internado,
           disponivel: pendente ? !faltas : null, faltas, movimentos: linhasDoc(E, filial, p.documento) };
}

const acharCirurgia = (E, filial, numero) => (E.cirurgias || []).find(c => c.filial === filial && c.numero === numero);
const acharPrescricao = (E, filial, numero) => (E.prescricoes || []).find(p => p.filial === filial && p.numero === numero);

// ---------- Semente (pacientes escolhidos de E.pacientes, sem prontuário fixo; datas relativas a hoje) ----------
// [dia, filial, hora, sala, kit, procedimento, perfil]   perfil: gestante (F 18-45) | adulto
const AGENDA = [
  [0, "01", "07:30", "CC-1", "000002", "Apendicectomia videolaparoscópica", "adulto"],
  [0, "01", "08:00", "CO-1", "000001", "Cesariana eletiva", "gestante"],
  [0, "01", "10:00", "CC-2", "000005", "Artroscopia de joelho (menisco)", "adulto"],
  [0, "01", "13:30", "CC-1", "000002", "Apendicectomia aberta", "adulto"],
  [0, "02", "07:00", "CO-1", "000001", "Cesariana eletiva", "gestante"],
  [0, "02", "09:30", "CO-2", "000004", "Parto normal assistido", "gestante"],
  [0, "02", "14:00", "CO-1", "000001", "Cesariana", "gestante"],
  [0, "03", "07:30", "CE-1", "000005", "Artroscopia de joelho (ligamento cruzado)", "adulto"],
  // A unidade 03 não tem gaze, fio de sutura nem clorexidina: o kit de apendicectomia fica sem saldo (alerta crítico)
  [0, "03", "10:00", "CE-2", "000002", "Apendicectomia", "adulto"],
  [0, "03", "13:00", "CE-1", "000005", "Artroscopia de joelho (menisco)", "adulto"],
  [1, "01", "08:00", "CC-1", "000005", "Artroscopia de joelho", "adulto"],
  [1, "01", "10:30", "CC-2", "000002", "Apendicectomia videolaparoscópica", "adulto"],
  [1, "02", "08:00", "CO-1", "000001", "Cesariana eletiva", "gestante"],
  [1, "03", "08:00", "CE-1", "000005", "Artroscopia de joelho (menisco)", "adulto"]
];
// Canceladas nos últimos dias (numeradas antes da cesariana de ontem)
const PASSADAS = [
  [-10, "03", "08:00", "CE-1", "000005", "Artroscopia de joelho", "adulto", "Exames pré-operatórios incompletos"],
  [-6, "01", "09:00", "CC-2", "000002", "Apendicectomia", "adulto", "Paciente com febre no pré-operatório"],
  [-3, "02", "10:00", "CO-2", "000004", "Parto normal", "gestante", "Paciente transferida para outra maternidade"]
];
// Prescrições pendentes por unidade: [produto, quantidade, posologia] (só medicamentos com saldo na unidade)
const RECEITAS = {
  "01": [
    [-1, [["MED000202", 4, "1 ampola IV de 6/6 h se dor ou febre"], ["MED000204", 2, "500 mL IV em 12 h"]]],
    [0, [["MED000206", 1, "40 mg SC 1 vez ao dia"], ["MED000207", 8, "1 comprimido VO de 6/6 h se dor"]]]
  ],
  "02": [
    [0, [["MED000207", 8, "1 comprimido VO de 6/6 h se dor"]]],
    [0, [["MED000202", 4, "1 ampola IV de 6/6 h se dor"], ["MED000204", 1, "500 mL IV em 8 h"]]]
  ],
  "03": [
    [-1, [["MED000203", 3, "1 g IV de 8/8 h (profilaxia)"], ["MED000206", 1, "40 mg SC 1 vez ao dia"]]],
    [0, [["MED000202", 4, "1 ampola IV de 6/6 h se dor"]]]
  ]
};

// Escolhe pacientes em ordem fixa, cada um uma vez só: primeiro quem não está internado (ambulatório),
// depois quem está internado na mesma unidade, e por fim afrouxa o perfil para nunca faltar paciente.
function escolhedor(E, hoje) {
  const usados = new Set();
  const internados = new Map((E.internacoes || []).filter(i => i.status === "internado").map(i => [i.prontuario, i.filial]));
  const perfis = {
    gestante: p => p.sexo === "F" && idade(p.nascimento, hoje) >= 18 && idade(p.nascimento, hoje) <= 45,
    adulto: p => idade(p.nascimento, hoje) >= 18
  };
  return (filial, perfil) => {
    const f = perfis[perfil];
    const tentativas = [
      p => f(p) && !internados.has(p.prontuario),
      p => f(p) && internados.get(p.prontuario) === filial,
      p => f(p),
      p => perfis.adulto(p),
      () => true
    ];
    for (const t of tentativas) {
      const p = E.pacientes.find(x => !usados.has(x.prontuario) && t(x));
      if (p) { usados.add(p.prontuario); return p; }
    }
    return null;
  };
}

export function semente(E, hoje) {
  E.cirurgias = [];
  E.prescricoes = [];
  if (!Array.isArray(E.pacientes) || !E.pacientes.length) return;
  const escolher = escolhedor(E, hoje);
  const nova = (filial, numero, data, hora, codSala, kit, procedimento, prontuario, i) => ({
    filial, numero, data, hora, sala: codSala, prontuario, procedimento, kit, centroCusto: sala(filial, codSala)[1],
    cirurgiao: CIRURGIOES[filial][i % CIRURGIOES[filial].length], status: "agendada", requisicao: "", motivoCancelamento: "", canceladaEm: ""
  });

  // A cesariana de ontem já tem a requisição de kit ZZ3 000001 (semente do estoque): continua a numeração depois dela
  const z = (E.zz3 || []).find(x => x.filial === "01" && x.numero === "000001");
  const m = z && /^CIR(\d{4})(\d{6})$/.exec(z.cirurgia);
  const ano = m ? m[1] : hoje.slice(0, 4), base = m ? Number(m[2]) : 4498;

  // Ordem de escolha dos pacientes: ontem, depois a agenda de hoje e amanhã, por último as canceladas antigas
  if (m) {
    const p = escolher("01", "gestante");
    if (p) {
      const c = nova("01", z.cirurgia, z.data, "08:00", "CO-1", z.kit, "Cesariana", p.prontuario, 1);
      Object.assign(c, { centroCusto: z.centroCusto, status: "realizada", requisicao: z.numero });
      E.cirurgias.push(c);
      // A requisição do estoque já existia sem paciente: liga o kit à paciente (entra na conta da internação)
      z.paciente = p.prontuario;
      for (const l of E.sd3) if (l.filial === "01" && l.doc === z.documento) l.paciente = p.prontuario;
    }
  }
  E.seq.CIR = Math.max(E.seq.CIR || 1, base + 1);
  AGENDA.forEach(([dia, filial, hora, codSala, kit, procedimento, perfil], i) => {
    const p = escolher(filial, perfil);
    if (p) E.cirurgias.push(nova(filial, `CIR${hoje.slice(0, 4)}${proximo(E, "CIR", 6)}`, somaDias(hoje, dia), hora, codSala, kit, procedimento, p.prontuario, i));
  });
  PASSADAS.forEach(([dia, filial, hora, codSala, kit, procedimento, perfil, motivo], i) => {
    const p = escolher(filial, perfil);
    if (!p) return;
    const c = nova(filial, `CIR${ano}${String(base - PASSADAS.length + i).padStart(6, "0")}`, somaDias(hoje, dia), hora, codSala, kit, procedimento, p.prontuario, i);
    Object.assign(c, { status: "cancelada", motivoCancelamento: motivo, canceladaEm: somaDias(hoje, dia) });
    E.cirurgias.push(c);
  });

  // Prescrições: pacientes internados (12 anos ou mais) de cada unidade, sem alergia aos itens; uma cancelada ontem na 01
  const usados = new Set();
  const internadoDe = filial => (E.internacoes || [])
    .filter(i => i.filial === filial && i.status === "internado")
    .sort((a, b) => a.numero.localeCompare(b.numero));
  const prescrever = (filial, dia, linhas) => {
    const itens = linhas.map(([produto, quantidade, posologia]) => ({ produto, quantidade, posologia }));
    const int = internadoDe(filial).find(i => {
      const pac = buscarPaciente(E, i.prontuario);
      return pac && !usados.has(i.prontuario) && idade(pac.nascimento, hoje) >= 12 && i.entrada <= somaDias(hoje, dia) &&
             !alergiaConflito(E, pac, itens);
    });
    if (!int) return null;
    usados.add(int.prontuario);
    const p = { filial, numero: proximo(E, "PRESC", 6), data: somaDias(hoje, dia), prontuario: int.prontuario, internacao: int.numero,
                setor: int.setor, medico: int.medico, itens, status: "pendente", documento: "", dispensadaEm: "", motivoCancelamento: "" };
    E.prescricoes.push(p);
    return p;
  };
  const cancelada = prescrever("01", -1, [["MED000203", 3, "1 g IV de 8/8 h"]]);
  if (cancelada) Object.assign(cancelada, { status: "cancelada", motivoCancelamento: "Troca de antibiótico pela equipe médica" });
  for (const [filial, lista] of Object.entries(RECEITAS)) for (const [dia, linhas] of lista) prescrever(filial, dia, linhas);
}

// ---------- Alertas e indicadores (o painel junta os de todos os domínios) ----------
export function alertas(E, filial, hoje) {
  if (!temCentro(filial)) return [];
  const r = [];
  const agendadas = (E.cirurgias || []).filter(c => c.filial === filial && c.status === "agendada");
  const semKit = agendadas.filter(c => c.data === hoje && !situacaoKit(E, filial, c.kit, hoje).kitDisponivel);
  if (semKit.length) r.push({ tom: "critico", modulo: "Centro cirúrgico", link: "#/cirurgias",
    texto: `${semKit.length} cirurgia(s) de hoje com kit sem saldo: ${semKit.map(c => `${c.hora} ${c.procedimento}`).join("; ")}` });
  const atrasadas = agendadas.filter(c => c.data < hoje).length;
  if (atrasadas) r.push({ tom: "atencao", modulo: "Centro cirúrgico", link: "#/cirurgias/historico",
    texto: `${atrasadas} cirurgia(s) de dias anteriores ainda como agendada(s): realizar ou cancelar` });
  const pendentes = (E.prescricoes || []).filter(p => p.filial === filial && p.status === "pendente").length;
  if (pendentes) r.push({ tom: "atencao", modulo: "Farmácia", link: "#/farmacia",
    texto: `${pendentes} prescrição(ões) aguardando dispensação` });
  return r;
}

export function indicadores(E, filial, hoje) {
  if (!temCentro(filial)) return [];
  const daUnidade = (E.cirurgias || []).filter(c => c.filial === filial);
  const deHoje = daUnidade.filter(c => c.data === hoje && c.status !== "cancelada");
  const realizadas = deHoje.filter(c => c.status === "realizada").length;
  const semKit = deHoje.filter(c => c.status === "agendada" && !situacaoKit(E, filial, c.kit, hoje).kitDisponivel).length;
  const pendentes = (E.prescricoes || []).filter(p => p.filial === filial && p.status === "pendente").length;
  const desde = somaDias(hoje, -30);
  const cancelamentos = daUnidade.filter(c => c.status === "cancelada" && (c.canceladaEm || c.data) >= desde).length;
  return [
    { rotulo: "Cirurgias hoje", valor: deHoje.length, destaque: true, link: "#/cirurgias", tom: semKit ? "critico" : "",
      detalhe: `${realizadas} realizada(s)${semKit ? `, ${semKit} com kit sem saldo` : ""}` },
    { rotulo: "Prescrições pendentes", valor: pendentes, tom: pendentes ? "atencao" : "", link: "#/farmacia" },
    { rotulo: "Cancelamentos (30 dias)", valor: cancelamentos, link: "#/cirurgias/historico" }
  ];
}

// ---------- Rotas ----------
const LEITURA = ["assistencial", "farmacia"];

export const rotas = [
  {
    rota: "GET /api/hm/v1/cirurgias",
    papeis: LEITURA,
    descricao: "Agenda do centro cirurgico de um dia (data=AAAA-MM-DD, padrao hoje) ou historico (dias=N), com saldo do kit",
    fn: ({ E, filial, query, hoje }) => {
      const porDias = query.dias !== undefined && query.dias !== "";
      let lista;
      if (porDias) {
        const dias = diasDaQuery(query, 30);
        if (dias === null) return erro(400, "Parametro dias deve ser inteiro entre 0 e 365.");
        const desde = somaDias(hoje, -dias);
        lista = (E.cirurgias || []).filter(c => c.filial === filial && c.data >= desde && c.data <= hoje)
          .sort((a, b) => b.data.localeCompare(a.data) || b.hora.localeCompare(a.hora) || a.sala.localeCompare(b.sala));
      } else {
        const data = texto(query.data) || hoje;
        if (!isoValido(data)) return erro(400, "Parametro data invalido (use AAAA-MM-DD).");
        lista = (E.cirurgias || []).filter(c => c.filial === filial && c.data === data)
          .sort((a, b) => a.hora.localeCompare(b.hora) || a.sala.localeCompare(b.sala));
      }
      return ok({ data: porDias ? "" : texto(query.data) || hoje, centroCirurgico: temCentro(filial),
                  cirurgias: lista.map(c => visaoCirurgia(E, filial, c, hoje)) });
    }
  },
  {
    rota: "GET /api/hm/v1/cirurgias/opcoes",
    papeis: LEITURA,
    descricao: "Opcoes do agendamento: salas da unidade (com centro de custo), kits com saldo agora, pacientes e cirurgioes",
    fn: ({ E, filial, hoje }) => ok({
      centroCirurgico: temCentro(filial),
      salas: (SALAS[filial] || []).map(([s, cc]) => ({ sala: s, centroCusto: cc, descricaoCC: descCC(E, filial, cc) })),
      kits: Object.entries(E.kits).map(([cod, k]) => {
        const s = situacaoKit(E, filial, cod, hoje);
        return { kit: cod, descricao: k.desc, bloqueado: !!k.bloq, disponivel: s.kitDisponivel, faltas: s.faltas.length };
      }),
      pacientes: E.pacientes.map(p => {
        const int = internacaoAtiva(E, filial, p.prontuario);
        return { prontuario: p.prontuario, nome: p.nome, idade: idade(p.nascimento, hoje), sexo: p.sexo, alergias: p.alergias || [],
                 leito: int ? int.leito : "" };
      }).sort((a, b) => a.nome.localeCompare(b.nome)),
      cirurgioes: CIRURGIOES[filial] || []
    })
  },
  {
    rota: "POST /api/hm/v1/cirurgias",
    papeis: ["assistencial"],
    descricao: "Agenda uma cirurgia: paciente, data, hora, sala e kit (a sala define o centro de custo)",
    fn: ctx => {
      const { E, filial, corpo, hoje } = ctx;
      // 400: pedido mal formado
      if (!ehObjeto(corpo)) return erro(400, "Corpo da requisicao nao eh um JSON valido.");
      const campos = [["prontuario", "o prontuario do paciente"], ["data", "a data (AAAA-MM-DD)"], ["hora", "a hora (HH:MM)"],
                      ["sala", "a sala"], ["kit", "o kit cirurgico"], ["procedimento", "o procedimento"]];
      for (const [c, nome] of campos)
        if (typeof corpo[c] !== "string" || !corpo[c].trim()) return erro(400, `Informe ${nome} (texto).`);
      if (corpo.cirurgiao !== undefined && typeof corpo.cirurgiao !== "string") return erro(400, "cirurgiao deve ser texto.");
      const v = Object.fromEntries(["prontuario", "data", "hora", "sala", "kit", "procedimento", "cirurgiao"].map(c => [c, texto(corpo[c])]));
      if (!isoValido(v.data)) return erro(400, "Data invalida (use AAAA-MM-DD).");
      if (!HORA.test(v.hora)) return erro(400, "Hora invalida (use HH:MM, de 00:00 a 23:59).");

      // 422: a regra recusou
      if (!temCentro(filial)) return erro(422, `A unidade ${filial} nao tem centro cirurgico.`);
      if (v.data < hoje) return erro(422, "A data da cirurgia nao pode ser anterior a hoje.");
      if (v.data > somaDias(hoje, 365)) return erro(422, "Agenda aberta so para os proximos 365 dias.");
      const pac = buscarPaciente(E, v.prontuario);
      if (!pac) return erro(422, `Paciente ${v.prontuario} nao encontrado.`);
      const s = sala(filial, v.sala);
      if (!s) return erro(422, `Sala ${v.sala} nao existe nesta unidade (salas: ${SALAS[filial].map(x => x[0]).join(", ")}).`);
      const k = existe(E.kits, v.kit) && E.kits[v.kit];
      if (!k) return erro(422, `Kit ${v.kit} nao encontrado.`);
      if (k.bloq) return erro(422, `Kit ${v.kit} esta bloqueado.`);
      if (v.procedimento.length > TAM_PROCEDIMENTO) return erro(422, `O procedimento passa de ${TAM_PROCEDIMENTO} caracteres.`);
      if (v.cirurgiao.length > TAM_PROCEDIMENTO) return erro(422, `O nome do cirurgiao passa de ${TAM_PROCEDIMENTO} caracteres.`);
      const erroCC = validaCC(E, filial, s[1]);
      if (erroCC) return erro(422, erroCC);

      // 409: horário ocupado (sala) ou paciente já agendado no mesmo horário
      const ativas = (E.cirurgias || []).filter(c => c.filial === filial && c.status !== "cancelada" && c.data === v.data && c.hora === v.hora);
      const naSala = ativas.find(c => c.sala === v.sala);
      if (naSala) return erro(409, `Sala ${v.sala} ja tem a cirurgia ${naSala.numero} em ${v.data} as ${v.hora}.`, { numero: naSala.numero });
      const doPaciente = ativas.find(c => c.prontuario === v.prontuario);
      if (doPaciente) return erro(409, `Paciente ${v.prontuario} ja tem a cirurgia ${doPaciente.numero} nesse horario.`, { numero: doPaciente.numero });

      // Tudo conferido: grava
      const numero = `CIR${hoje.slice(0, 4)}${proximo(E, "CIR", 6)}`;
      const c = { filial, numero, data: v.data, hora: v.hora, sala: v.sala, prontuario: v.prontuario, procedimento: v.procedimento,
                  kit: v.kit, centroCusto: s[1], cirurgiao: v.cirurgiao, status: "agendada", requisicao: "", motivoCancelamento: "", canceladaEm: "" };
      E.cirurgias = E.cirurgias || [];
      E.cirurgias.push(c);
      ctx.registro = `Cirurgia ${numero} agendada (${semAcento(v.procedimento)}, sala ${v.sala}, ${v.data} ${v.hora})`;
      return ok({ numero, mensagem: "Cirurgia agendada.", cirurgia: visaoCirurgia(E, filial, c, hoje) }, 201);
    }
  },
  {
    rota: "POST /api/hm/v1/cirurgias/:numero/realizar",
    papeis: ["assistencial"],
    descricao: "Registra a cirurgia como realizada e requisita o kit (U_HMRQKIT) no CC do centro cirurgico e na conta do paciente",
    fn: ctx => {
      const { E, filial, params, hoje } = ctx;
      const c = acharCirurgia(E, filial, params.numero);
      if (!c) return erro(404, `Cirurgia ${params.numero} nao encontrada nesta unidade.`);
      if (c.status !== "agendada") return erro(409, `Cirurgia ${c.numero} esta ${c.status}: so cirurgia agendada pode ser realizada.`);
      if (c.data > hoje) return erro(422, `Cirurgia ${c.numero} esta agendada para ${c.data}: so pode ser realizada no dia.`);
      // O kit já foi requisitado antes (pela tela de estoque, com o número desta cirurgia): não baixa de novo.
      // Só vincula a requisição existente (ZZ3, índice filial + cirurgia) e leva o consumo para a conta do paciente.
      const anterior = E.zz3.find(z => z.filial === filial && z.cirurgia === c.numero && z.kit === c.kit);
      if (anterior) {
        if (anterior.paciente && anterior.paciente !== c.prontuario)
          return erro(422, `A requisicao ${anterior.numero} desta cirurgia foi feita para outro paciente (${anterior.paciente}).`);
        anterior.paciente = c.prontuario;
        const linhas = E.sd3.filter(l => l.filial === filial && l.doc === anterior.documento);
        for (const l of linhas) l.paciente = c.prontuario;
        c.status = "realizada";
        c.requisicao = anterior.numero;
        ctx.registro = `Cirurgia ${c.numero} realizada; kit ja requisitado antes (requisicao ${anterior.numero})`;
        return ok({ numero: c.numero, requisicao: anterior.numero, documento: anterior.documento, centroCusto: anterior.centroCusto,
                    mensagem: `Cirurgia realizada. O kit ja tinha sido requisitado (requisicao ${anterior.numero}): nada saiu do estoque de novo.`,
                    itens: linhas.map(l => descricaoItem(E, l)) });
      }
      // A requisição confere kit, centro de custo, paciente e saldo ANTES de gravar; se recusar, devolve a resposta dela
      const r = requisitarKit(E, filial, { kit: c.kit, quantidade: 1, cirurgia: c.numero, centroCusto: c.centroCusto, paciente: c.prontuario }, hoje);
      if (r.status !== 201) return r;
      c.status = "realizada";
      c.requisicao = r.corpo.numero;
      ctx.registro = `Cirurgia ${c.numero} realizada; kit ${c.kit} requisicao ${r.corpo.numero} (documento ${r.corpo.documento})`;
      return ok({ numero: c.numero, requisicao: r.corpo.numero, documento: r.corpo.documento, centroCusto: c.centroCusto,
                  mensagem: "Cirurgia realizada e kit requisitado.", itens: r.corpo.itens }, 201);
    }
  },
  {
    rota: "POST /api/hm/v1/cirurgias/:numero/cancelar",
    papeis: ["assistencial"],
    descricao: "Cancela uma cirurgia agendada (motivo obrigatorio); a sala fica livre no horario",
    fn: ctx => {
      const { E, filial, params, corpo, hoje } = ctx;
      if (!ehObjeto(corpo) || typeof corpo.motivo !== "string" || !corpo.motivo.trim())
        return erro(400, "Informe o motivo do cancelamento (texto).");
      const motivo = corpo.motivo.trim();
      const c = acharCirurgia(E, filial, params.numero);
      if (!c) return erro(404, `Cirurgia ${params.numero} nao encontrada nesta unidade.`);
      if (c.status !== "agendada") return erro(409, `Cirurgia ${c.numero} esta ${c.status}: so cirurgia agendada pode ser cancelada.`);
      if (motivo.length > TAM_TEXTO) return erro(422, `O motivo passa de ${TAM_TEXTO} caracteres.`);
      Object.assign(c, { status: "cancelada", motivoCancelamento: motivo, canceladaEm: hoje });
      ctx.registro = `Cirurgia ${c.numero} cancelada: ${semAcento(motivo)}`;
      return ok({ numero: c.numero, mensagem: "Cirurgia cancelada.", cirurgia: visaoCirurgia(E, filial, c, hoje) });
    }
  },
  {
    rota: "GET /api/hm/v1/prescricoes",
    papeis: LEITURA,
    descricao: "Prescricoes da unidade (status=pendente|dispensada|cancelada, dias=N), com saldo de cada item e o que saiu de cada lote",
    fn: ({ E, filial, query, hoje }) => {
      const status = texto(query.status);
      if (status && !STATUS_PRESCRICAO.includes(status)) return erro(400, "Parametro status deve ser pendente, dispensada ou cancelada.");
      const dias = diasDaQuery(query, -1);
      if (dias === null) return erro(400, "Parametro dias deve ser inteiro entre 0 e 365.");
      const desde = dias < 0 ? "" : somaDias(hoje, -dias);
      const lista = (E.prescricoes || []).filter(p => p.filial === filial && (!status || p.status === status) && p.data >= desde)
        .sort((a, b) => (status === "pendente" ? a.numero.localeCompare(b.numero) : b.numero.localeCompare(a.numero)));
      return ok({ prescricoes: lista.map(p => visaoPrescricao(E, filial, p, hoje)) });
    }
  },
  {
    rota: "GET /api/hm/v1/prescricoes/pacientes",
    papeis: LEITURA,
    descricao: "Pacientes internados agora na unidade (para prescrever) e medicamentos com o saldo disponivel",
    fn: ({ E, filial, hoje }) => ok({
      pacientes: (E.internacoes || []).filter(i => i.filial === filial && i.status === "internado").map(i => {
        const p = buscarPaciente(E, i.prontuario) || {};
        return { prontuario: i.prontuario, nome: p.nome || "", idade: p.nascimento ? idade(p.nascimento, hoje) : null, sexo: p.sexo || "",
                 alergias: p.alergias || [], internacao: i.numero, leito: i.leito, setor: i.setor, descricaoSetor: descCC(E, filial, i.setor),
                 medico: i.medico, entrada: i.entrada };
      }).sort((a, b) => a.leito.localeCompare(b.leito)),
      medicamentos: Object.entries(E.produtos).filter(([, p]) => p.tipo === "ME")
        .map(([cod, p]) => ({ produto: cod, descricao: p.desc, unidade: p.um, disponivel: disponivel(E, filial, cod, hoje) }))
    })
  },
  {
    rota: "POST /api/hm/v1/prescricoes",
    papeis: ["assistencial"],
    descricao: "Prescreve medicamentos para paciente internado na unidade (recusa medicamento a que o paciente eh alergico)",
    fn: ctx => {
      const { E, filial, corpo, hoje } = ctx;
      // 400: pedido mal formado
      if (!ehObjeto(corpo)) return erro(400, "Corpo da requisicao nao eh um JSON valido.");
      if (typeof corpo.prontuario !== "string" || !corpo.prontuario.trim()) return erro(400, "Informe o prontuario do paciente (texto).");
      if (corpo.medico !== undefined && typeof corpo.medico !== "string") return erro(400, "medico deve ser texto.");
      if (!Array.isArray(corpo.itens) || !corpo.itens.length) return erro(400, "Informe os itens (lista com produto, quantidade e posologia).");
      if (corpo.itens.length > MAX_ITENS_PRESCRICAO) return erro(400, `No maximo ${MAX_ITENS_PRESCRICAO} itens por prescricao.`);
      for (const it of corpo.itens)
        if (!ehObjeto(it) || typeof it.produto !== "string" || typeof it.quantidade !== "number" || typeof it.posologia !== "string" || !it.posologia.trim())
          return erro(400, "Cada item precisa de produto (texto), quantidade (numero) e posologia (texto).");
      const prontuario = corpo.prontuario.trim();

      // 422: a regra recusou
      const pac = buscarPaciente(E, prontuario);
      if (!pac) return erro(422, `Paciente ${prontuario} nao encontrado.`);
      const int = internacaoAtiva(E, filial, prontuario);
      if (!int) return erro(422, `Paciente ${prontuario} nao esta internado nesta unidade.`);
      const itens = [];
      for (const it of corpo.itens) {
        const produto = it.produto.trim(), p = existe(E.produtos, produto) && E.produtos[produto];
        if (!p) return erro(422, `Produto ${produto} nao encontrado.`);
        if (p.tipo !== "ME") return erro(422, `${produto} nao eh medicamento: material sai pela requisicao do setor.`);
        if (!(it.quantidade > 0) || arred(it.quantidade, 2) !== it.quantidade || it.quantidade > 999)
          return erro(422, `Quantidade invalida para ${produto} (maior que zero, ate 999, ate 2 casas).`);
        if (it.posologia.trim().length > TAM_TEXTO) return erro(422, `Posologia de ${produto} passa de ${TAM_TEXTO} caracteres.`);
        itens.push({ produto, quantidade: it.quantidade, posologia: it.posologia.trim() });
      }
      const conflito = alergiaConflito(E, pac, itens);
      if (conflito) return erro(422, msgAlergia(conflito), { alergia: conflito.alergia, produto: conflito.produto });
      const medico = texto(corpo.medico) || int.medico;
      if (medico.length > TAM_PROCEDIMENTO) return erro(422, `O nome do medico passa de ${TAM_PROCEDIMENTO} caracteres.`);

      // Tudo conferido: grava
      const numero = proximo(E, "PRESC", 6);
      const p = { filial, numero, data: hoje, prontuario, internacao: int.numero, setor: int.setor, medico, itens,
                  status: "pendente", documento: "", dispensadaEm: "", motivoCancelamento: "" };
      E.prescricoes = E.prescricoes || [];
      E.prescricoes.push(p);
      ctx.registro = `Prescricao ${numero} para o paciente ${prontuario} (${itens.length} item(ns), leito ${int.leito})`;
      return ok({ numero, mensagem: "Prescricao gravada.", prescricao: visaoPrescricao(E, filial, p, hoje) }, 201);
    }
  },
  {
    rota: "POST /api/hm/v1/prescricoes/:numero/dispensar",
    papeis: ["farmacia"],
    descricao: "Dispensa a prescricao: baixa por FEFO (TM 502) no centro de custo do setor da internacao e na conta do paciente",
    fn: ctx => {
      const { E, filial, params, hoje } = ctx;
      const p = acharPrescricao(E, filial, params.numero);
      if (!p) return erro(404, `Prescricao ${params.numero} nao encontrada nesta unidade.`);
      if (p.status !== "pendente") return erro(409, `Prescricao ${p.numero} esta ${p.status}: so prescricao pendente pode ser dispensada.`);
      const int = internacaoAtiva(E, filial, p.prontuario);
      if (!int || int.numero !== p.internacao)
        return erro(422, `Paciente ${p.prontuario} nao esta mais internado (internacao ${p.internacao}). Cancele a prescricao.`);
      // A alergia pode ter sido registrada depois da prescrição: confere de novo antes de entregar
      const conflito = alergiaConflito(E, buscarPaciente(E, p.prontuario), p.itens);
      if (conflito) return erro(422, msgAlergia(conflito), { alergia: conflito.alergia, produto: conflito.produto });
      const erroCC = validaCC(E, filial, int.setor);
      if (erroCC) return erro(422, erroCC);
      const plano = planejarItens(E, filial, p.itens.map(({ produto, quantidade }) => ({ produto, quantidade })), hoje);
      if (plano.erro) return plano.erro;

      // Tudo conferido: grava (SD3 TM 502, um documento para a prescrição inteira)
      const documento = novoDoc(E);
      const cab = { filial, doc: documento, emissao: hoje, tm: TM_DISPENSACAO, cc: int.setor, paciente: p.prontuario, origem: `Prescricao ${p.numero}` };
      const itens = plano.planos.flatMap(([cod, linhas]) => gravarSaida(E, cab, cod, linhas)).map(l => itemSD3(E, l));
      Object.assign(p, { status: "dispensada", documento, dispensadaEm: hoje });
      ctx.registro = `Prescricao ${p.numero} dispensada: documento ${documento}, CC ${int.setor}, paciente ${p.prontuario}`;
      return ok({ numero: p.numero, documento, centroCusto: int.setor, mensagem: "Prescricao dispensada.", itens }, 201);
    }
  },
  {
    rota: "POST /api/hm/v1/prescricoes/:numero/cancelar",
    papeis: ["assistencial"],
    descricao: "Cancela uma prescricao pendente (motivo opcional)",
    fn: ctx => {
      const { E, filial, params, corpo } = ctx;
      if (corpo !== undefined && corpo !== null && !ehObjeto(corpo)) return erro(400, "Corpo da requisicao nao eh um JSON valido.");
      if (ehObjeto(corpo) && corpo.motivo !== undefined && typeof corpo.motivo !== "string") return erro(400, "motivo deve ser texto.");
      const motivo = ehObjeto(corpo) ? texto(corpo.motivo) : "";
      const p = acharPrescricao(E, filial, params.numero);
      if (!p) return erro(404, `Prescricao ${params.numero} nao encontrada nesta unidade.`);
      if (p.status !== "pendente") return erro(409, `Prescricao ${p.numero} esta ${p.status}: so prescricao pendente pode ser cancelada.`);
      if (motivo.length > TAM_TEXTO) return erro(422, `O motivo passa de ${TAM_TEXTO} caracteres.`);
      Object.assign(p, { status: "cancelada", motivoCancelamento: motivo });
      ctx.registro = `Prescricao ${p.numero} cancelada${motivo ? ": " + semAcento(motivo) : ""}`;
      return ok({ numero: p.numero, mensagem: "Prescricao cancelada." });
    }
  }
];
