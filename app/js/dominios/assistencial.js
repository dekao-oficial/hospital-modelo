/*
 * Domínio assistencial: pacientes, leitos e internações.
 * BASE PRONTA (contrato usado por outros domínios: NÃO mudar formato nem nomes do que está exportado):
 *   E.pacientes   [{prontuario, nome, nascimento, sexo, convenio, alergias:[]}]          COMPARTILHADO no complexo
 *   E.leitos      [{filial, codigo, setor (CC), tipo, diaria, situacao, internacao}]      situacao: livre|ocupado|higienizacao|bloqueado
 *   E.internacoes [{filial, numero, prontuario, leito, setor, entrada, alta, motivo, medico, status, titulo}]  status: internado|alta
 *   paciente(E, prontuario), internacaoAtiva(E, filial, prontuario), leito(E, filial, codigo)
 *
 * Extensões deste módulo (campos novos, os de cima continuam iguais):
 *   internação.trocas [{data, de, para}]  histórico de transferências (cada troca abre um período com a diária do novo leito)
 *   internação.conta  {dias, diarias, valorDiarias, materiais, valorMateriais, total, documentos}  gravada na alta
 *
 * Regras:
 *   - paciente é do COMPLEXO (um prontuário só); leito e internação são da UNIDADE (filial);
 *   - um paciente só pode estar internado em um leito do complexo por vez;
 *   - leito "ocupado" só por internação (ninguém marca à mão); alta e transferência mandam o leito para higienização;
 *   - alta fecha a conta: diárias (dias x diária do leito, mínimo 1) + materiais e medicamentos do paciente
 *     nesta unidade desde a entrada (SD3, TM 501 a 998, sem estorno) e gera o título a receber (SE1).
 * Funções exportadas além da base: calcularConta, resumoLeitos, alertas, indicadores.
 */
import { ok, erro, proximo, arred, texto, ehObjeto, somar, semAcento, chaveBusca } from "../nucleo/util.js";
import { somaDias, diasEntre, isoValido, idade } from "../nucleo/datas.js";
import { criarTituloReceber, descCC } from "./cadastros.js";

export const id = "assistencial";
export const SITUACOES_LEITO = ["livre", "ocupado", "higienizacao", "bloqueado"];
export const CONVENIOS = ["SUS", "Plano Modelo Saúde", "Convênio Exemplo", "Particular"];

// ---------- Funções que outros domínios usam ----------
export const paciente = (E, prontuario) => E.pacientes.find(p => p.prontuario === prontuario);
export const internacaoAtiva = (E, filial, prontuario) =>
  E.internacoes.find(i => i.filial === filial && i.prontuario === prontuario && i.status === "internado");
export const leito = (E, filial, codigo) => E.leitos.find(l => l.filial === filial && l.codigo === codigo);

// ---------- Semente (nomes inventados; combinações sem relação com pessoas reais) ----------
const NOMES = {
  F: ["Ana", "Carla", "Elisa", "Gabriela", "Irene", "Karina", "Marina", "Olívia", "Raquel", "Tânia", "Yara", "Lívia"],
  M: ["Bruno", "Daniel", "Fábio", "Heitor", "João", "Lucas", "Nelson", "Paulo", "Sérgio", "Vítor", "Wagner", "Otávio"]
};
const SOBRENOMES = ["Almeida", "Barros", "Campos", "Duarte", "Esteves", "Ferraz", "Gomes", "Holanda", "Lima", "Moraes", "Nogueira",
  "Pires", "Queiroz", "Rocha", "Siqueira", "Teixeira", "Vieira", "Xavier"];
const MEDICOS = ["Dra. Helena Prado", "Dr. Marcos Antunes", "Dra. Sílvia Rangel", "Dr. Caio Bastos", "Dra. Lúcia Fontes", "Dr. Renato Lopes"];

// [filial, setor (CC), prefixo, tipo, quantidade, diária R$]
const ALAS = [
  ["01", "120101", "UTI", "UTI adulto", 8, 2800],
  ["01", "140101", "CM", "Enfermaria", 12, 650],
  ["01", "130101", "PS", "Observação", 4, 450],
  ["02", "240101", "AC", "Alojamento conjunto", 10, 520],
  ["02", "220101", "UTIN", "UTI neonatal", 6, 3200],
  ["02", "230101", "PED", "Pediatria", 8, 600],
  ["03", "330101", "ORT", "Enfermaria ortopédica", 10, 700]
];
const MOTIVOS = {
  "120101": ["Choque séptico", "Insuficiência respiratória", "Pós-operatório de alto risco", "Infarto agudo do miocárdio"],
  "140101": ["Pneumonia", "Insuficiência cardíaca descompensada", "Infecção urinária", "Celulite em membro inferior", "AVC isquêmico"],
  "130101": ["Dor torácica em observação", "Crise asmática", "Desidratação"],
  "240101": ["Pós-parto cesáreo", "Pós-parto normal"],
  "220101": ["Prematuridade", "Desconforto respiratório do recém-nascido", "Icterícia neonatal"],
  "230101": ["Bronquiolite", "Pneumonia", "Gastroenterite"],
  "330101": ["Fratura de fêmur", "Artroplastia de joelho", "Fratura de tornozelo"]
};

function sorteador(seed) {
  let s = seed;
  return () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
}

export function semente(E, hoje) {
  const sorte = sorteador(4711);
  const escolhe = lista => lista[Math.floor(sorte() * lista.length)];
  E.pacientes = [];
  E.leitos = [];
  E.internacoes = [];

  const novoPaciente = ({ idadeAnos, idadeDias = 0, sexo }) => {
    const s = sexo || (sorte() < 0.5 ? "F" : "M");
    // Mesmos sorteios de sempre (o resto da semente não muda); sobrenome repetido vira o seguinte da lista
    const primeiro = escolhe(NOMES[s]), sob1 = escolhe(SOBRENOMES);
    let sob2 = escolhe(SOBRENOMES);
    if (sob2 === sob1) sob2 = SOBRENOMES[(SOBRENOMES.indexOf(sob1) + 1) % SOBRENOMES.length];
    const p = {
      prontuario: proximo(E, "PRONT", 6),
      nome: `${primeiro} ${sob1} ${sob2}`,
      nascimento: somaDias(hoje, -(Math.round(idadeAnos * 365.25) + idadeDias + Math.floor(sorte() * 300))),
      sexo: s, convenio: escolhe(CONVENIOS), alergias: sorte() < 0.15 ? [escolhe(["Dipirona", "Penicilina", "Látex", "Iodo"])] : []
    };
    if (idadeAnos === 0) p.nascimento = somaDias(hoje, -idadeDias); // recém-nascido: idade em dias
    E.pacientes.push(p);
    return p;
  };

  for (const [filial, setor, prefixo, tipo, qtd, diaria] of ALAS) {
    for (let n = 1; n <= qtd; n++) {
      const l = { filial, codigo: `${prefixo}-${String(n).padStart(2, "0")}`, setor, tipo, diaria, situacao: "livre", internacao: "" };
      E.leitos.push(l);
      const r = sorte();
      if (r < 0.68) {
        const neo = setor === "220101", mae = setor === "240101", ped = setor === "230101";
        const p = novoPaciente(neo ? { idadeAnos: 0, idadeDias: 1 + Math.floor(sorte() * 20) }
          : mae ? { idadeAnos: 19 + Math.floor(sorte() * 20), sexo: "F" }
          : ped ? { idadeAnos: 1 + Math.floor(sorte() * 10) }
          : { idadeAnos: 25 + Math.floor(sorte() * 60) });
        const dias = neo ? Math.min(8, 1 + Math.floor(sorte() * 8)) : 1 + Math.floor(sorte() * 12);
        const numero = proximo(E, "INT", 6);
        E.internacoes.push({ filial, numero, prontuario: p.prontuario, leito: l.codigo, setor, entrada: somaDias(hoje, -dias), alta: "",
                             motivo: escolhe(MOTIVOS[setor]), medico: escolhe(MEDICOS), status: "internado", titulo: "" });
        l.situacao = "ocupado";
        l.internacao = numero;
      } else if (r < 0.8) l.situacao = "higienizacao";
      else if (r < 0.83) l.situacao = "bloqueado";
    }
  }
  // Pacientes de ambulatório / centro cirúrgico (sem internação agora)
  for (let k = 0; k < 14; k++) novoPaciente({ idadeAnos: 18 + Math.floor(sorte() * 60) });
}

// ---------- Regras (constantes) ----------
export const SITUACOES_MANUAIS = ["livre", "higienizacao", "bloqueado"]; // "ocupado" só por internação
export const PERMANENCIA_LONGA = 10; // dias: acima disso, alerta
export const OCUPACAO_ATENCAO = 85;  // % de leitos em operação ocupados
export const OCUPACAO_CRITICA = 95;
// Vencimento do título da conta: o particular paga em poucos dias; convênio e SUS faturam no mês seguinte
export const PARTICULAR = "Particular";
export const PRAZO_PARTICULAR = 5;
export const PRAZO_CONVENIO = 30;
const TAM_NOME = 60, TAM_MOTIVO = 80, TAM_MEDICO = 60, MAX_ALERGIAS = 10, TAM_ALERGIA = 40, IDADE_MAXIMA = 130;
const MAX_LISTA = 300;
const LEITURA = ["assistencial", "farmacia", "financeiro"];
const ESCRITA = ["assistencial"];

// ---------- Apoio ----------
// Mensagens da API sem acento (como os fontes ADVPL): dado com acento passa por semAcento (nucleo/util.js) antes de entrar nelas
const ehConsumo = l => l.tm >= "501" && l.tm <= "998" && !l.estorno; // transferência (999/499) não é consumo
const internadoNoComplexo = (E, prontuario) => E.internacoes.find(i => i.prontuario === prontuario && i.status === "internado");
const internacaoDaUnidade = (E, filial, numero) => E.internacoes.find(i => i.filial === filial && i.numero === numero);
const leitosDa = (E, filial) => E.leitos.filter(l => l.filial === filial);
const sigla = (E, filial) => (E.filiais[filial] ? E.filiais[filial].sigla : filial);
const prazoDe = convenio => (convenio === PARTICULAR ? PRAZO_PARTICULAR : PRAZO_CONVENIO);

// Recém-nascido: idade 0 anos + idadeDias (a tela mostra "12 dias")
function idadeDe(p, hoje) {
  const anos = idade(p.nascimento, hoje);
  return anos > 0 ? { idade: anos } : { idade: 0, idadeDias: Math.max(0, diasEntre(p.nascimento, hoje)) };
}

function resumoPaciente(E, p, hoje) {
  const i = internadoNoComplexo(E, p.prontuario);
  const l = i ? leito(E, i.filial, i.leito) : null;
  return {
    prontuario: p.prontuario, nome: p.nome, nascimento: p.nascimento, ...idadeDe(p, hoje), sexo: p.sexo,
    convenio: p.convenio, alergias: p.alergias || [],
    internacao: i ? { filial: i.filial, sigla: sigla(E, i.filial), numero: i.numero, leito: i.leito, tipo: l ? l.tipo : "",
                      entrada: i.entrada, dias: diasEntre(i.entrada, hoje) } : null
  };
}

// Resumo de uma lista de leitos. Ocupação = ocupados / leitos em operação (bloqueado não conta)
export function resumoLeitos(leitos) {
  const r = { total: leitos.length, ocupado: 0, livre: 0, higienizacao: 0, bloqueado: 0 };
  for (const l of leitos) r[l.situacao] = (r[l.situacao] || 0) + 1;
  r.operacionais = r.total - r.bloqueado;
  r.ocupacao = r.operacionais > 0 ? arred((r.ocupado / r.operacionais) * 100, 1) : 0;
  return r;
}

function setores(E, filial, leitos) {
  const m = new Map();
  for (const l of leitos) {
    if (!m.has(l.setor)) m.set(l.setor, { setor: l.setor, descricao: descCC(E, filial, l.setor), tipo: l.tipo, diaria: l.diaria, leitos: [] });
    m.get(l.setor).leitos.push(l);
  }
  return [...m.values()].map(({ leitos: ls, ...s }) => ({ ...s, ...resumoLeitos(ls) }));
}

function visaoLeito(E, l, hoje) {
  const i = l.internacao ? internacaoDaUnidade(E, l.filial, l.internacao) : null;
  const p = i ? paciente(E, i.prontuario) : null;
  return { codigo: l.codigo, setor: l.setor, descricaoSetor: descCC(E, l.filial, l.setor), tipo: l.tipo, diaria: l.diaria,
           situacao: l.situacao, internacao: l.internacao || "", prontuario: i ? i.prontuario : "", paciente: p ? p.nome : "",
           entrada: i ? i.entrada : "", dias: i ? diasEntre(i.entrada, hoje) : 0 };
}

/**
 * Conta da internação (não grava nada): a alta usa para fechar; a lista de internados mostra a parcial.
 *   diárias: um período por leito (cada transferência abre outro, com a diária do leito novo); mínimo 1 diária;
 *   materiais: SD3 do paciente NESTA unidade, desde a entrada, consumo (TM 501 a 998, sem estorno),
 *              menos os documentos que já entraram na conta de uma internação anterior.
 */
export function calcularConta(E, int, hoje) {
  const ate = int.alta || hoje;
  const trocas = int.trocas || [];
  const periodos = [];
  let inicio = int.entrada, cod = trocas.length ? trocas[0].de : int.leito;
  for (const t of trocas) { periodos.push([cod, inicio, t.data]); inicio = t.data; cod = t.para; }
  periodos.push([cod, inicio, ate]);
  const linha = ([c, de, a], dias) => {
    const l = leito(E, int.filial, c);
    const diaria = l ? l.diaria : 0;
    return { leito: c, tipo: l ? l.tipo : "", de, ate: a, dias, diaria, valor: arred(dias * diaria) };
  };
  let diarias = periodos.map(p => linha(p, diasEntre(p[1], p[2]))).filter(d => d.dias > 0);
  if (!diarias.length) diarias = [linha(periodos[periodos.length - 1], 1)]; // entrou e saiu no mesmo dia

  const cobrados = new Set(E.internacoes
    .filter(x => x.numero !== int.numero && x.filial === int.filial && x.prontuario === int.prontuario && x.conta)
    .flatMap(x => x.conta.documentos || []));
  const linhas = E.sd3.filter(l => l.filial === int.filial && l.paciente === int.prontuario && ehConsumo(l) &&
                                   l.emissao >= int.entrada && l.emissao <= ate && !cobrados.has(l.doc));
  const porProduto = new Map();
  for (const l of linhas) {
    const p = E.produtos[l.produto] || {};
    const m = porProduto.get(l.produto) || { produto: l.produto, descricao: p.desc || l.produto, unidade: p.um || "", quantidade: 0, valor: 0 };
    m.quantidade = arred(m.quantidade + l.quantidade, 4);
    m.valor = arred(m.valor + l.custo);
    porProduto.set(l.produto, m);
  }
  const materiais = [...porProduto.values()].sort((a, b) => a.produto.localeCompare(b.produto));
  const valorDiarias = arred(somar(diarias, d => d.valor)), valorMateriais = arred(somar(materiais, m => m.valor));
  return { dias: somar(diarias, d => d.dias), diarias, valorDiarias, materiais, valorMateriais,
           total: arred(valorDiarias + valorMateriais), documentos: [...new Set(linhas.map(l => l.doc))] };
}

function visaoInternacao(E, i, hoje) {
  const p = paciente(E, i.prontuario);
  const l = leito(E, i.filial, i.leito);
  const v = {
    filial: i.filial, sigla: sigla(E, i.filial), numero: i.numero, prontuario: i.prontuario,
    paciente: p ? p.nome : "", ...(p ? idadeDe(p, hoje) : {}), convenio: p ? p.convenio : "", alergias: p ? p.alergias || [] : [],
    leito: i.leito, tipoLeito: l ? l.tipo : "", setor: i.setor, descricaoSetor: descCC(E, i.filial, i.setor),
    entrada: i.entrada, alta: i.alta, dias: diasEntre(i.entrada, i.alta || hoje), motivo: i.motivo, medico: i.medico,
    status: i.status, transferencias: i.trocas || [], titulo: i.titulo || ""
  };
  if (i.status === "internado") v.contaParcial = calcularConta(E, i, hoje).total;
  else {
    v.conta = i.conta || null;
    const t = i.titulo ? (E.se1 || []).find(x => x.filial === i.filial && x.numero === i.titulo) : null;
    v.tituloReceber = t ? { numero: t.numero, cliente: t.cliente, vencimento: t.vencimento, valor: t.valor, saldo: t.saldo } : null;
  }
  return v;
}

// ---------- Validação do cadastro de paciente ----------
function validarPaciente(E, corpo, hoje) {
  if (!ehObjeto(corpo)) return { erro: erro(400, "Corpo da requisicao nao eh um JSON valido.") };
  if (typeof corpo.nome !== "string" || !corpo.nome.trim()) return { erro: erro(400, "Informe o nome do paciente (texto).") };
  if (typeof corpo.nascimento !== "string" || !isoValido(corpo.nascimento))
    return { erro: erro(400, "Informe a data de nascimento valida no formato AAAA-MM-DD.") };
  if (typeof corpo.sexo !== "string") return { erro: erro(400, "Informe o sexo (F ou M).") };
  if (typeof corpo.convenio !== "string") return { erro: erro(400, "Informe o convenio (texto).") };
  if (corpo.alergias !== undefined && !(Array.isArray(corpo.alergias) && corpo.alergias.every(a => typeof a === "string")))
    return { erro: erro(400, "alergias deve ser uma lista de textos.") };

  const nome = corpo.nome.trim().replace(/\s+/g, " ");
  const nascimento = corpo.nascimento, sexo = corpo.sexo.trim().toUpperCase();
  if (nome.length < 5 || nome.length > TAM_NOME) return { erro: erro(422, `O nome deve ter de 5 a ${TAM_NOME} caracteres.`) };
  if (!nome.includes(" ")) return { erro: erro(422, "Informe nome e sobrenome.") };
  if (/[^\p{L} '.-]/u.test(nome)) return { erro: erro(422, "O nome so aceita letras, espaco, ponto, apostrofo e hifen.") };
  if (nascimento > hoje) return { erro: erro(422, "A data de nascimento nao pode ser no futuro.") };
  if (idade(nascimento, hoje) > IDADE_MAXIMA) return { erro: erro(422, `Data de nascimento invalida (mais de ${IDADE_MAXIMA} anos).`) };
  if (!["F", "M"].includes(sexo)) return { erro: erro(422, "Sexo deve ser F ou M.") };
  const convenio = CONVENIOS.find(c => chaveBusca(c) === chaveBusca(corpo.convenio));
  if (!convenio) return { erro: erro(422, `Convenio ${semAcento(corpo.convenio.trim())} nao atendido. Use: ${CONVENIOS.map(semAcento).join(", ")}.`) };
  const alergias = []; // sem repetir (ignora acento e maiúscula)
  for (const a of (corpo.alergias || []).map(x => x.trim().replace(/\s+/g, " ")).filter(Boolean))
    if (!alergias.some(x => chaveBusca(x) === chaveBusca(a))) alergias.push(a);
  if (alergias.length > MAX_ALERGIAS) return { erro: erro(422, `No maximo ${MAX_ALERGIAS} alergias.`) };
  if (alergias.some(a => a.length > TAM_ALERGIA)) return { erro: erro(422, `Cada alergia pode ter ate ${TAM_ALERGIA} caracteres.`) };

  // 409: mesmo nome (sem diferenciar acento e maiúscula) e mesma data de nascimento
  const igual = E.pacientes.find(p => chaveBusca(p.nome) === chaveBusca(nome) && p.nascimento === nascimento);
  if (igual) return { erro: erro(409, `Paciente ja cadastrado com este nome e nascimento: prontuario ${igual.prontuario}.`, { prontuario: igual.prontuario }) };
  return { dados: { nome, nascimento, sexo, convenio, alergias } };
}

// ---------- Rotas ----------
export const rotas = [
  {
    rota: "GET /api/hm/v1/pacientes",
    papeis: LEITURA,
    descricao: "Busca pacientes do complexo por nome ou prontuario, com idade e internacao atual",
    fn: ({ E, query, hoje }) => {
      const busca = chaveBusca(texto(query.busca));
      const palavras = busca ? busca.split(" ") : [];
      const lista = E.pacientes
        .filter(p => !busca || (/^\d+$/.test(busca) ? p.prontuario === busca.padStart(6, "0")
                                                    : palavras.every(w => chaveBusca(p.nome).includes(w))))
        .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
      return ok({ pacientes: lista.slice(0, MAX_LISTA).map(p => resumoPaciente(E, p, hoje)), total: lista.length });
    }
  },
  {
    rota: "GET /api/hm/v1/pacientes/:prontuario",
    papeis: LEITURA,
    descricao: "Ficha do paciente: dados, internacoes no complexo, materiais e medicamentos (SD3) e cirurgias",
    fn: ({ E, params, hoje }) => {
      const p = paciente(E, params.prontuario);
      if (!p) return erro(404, `Paciente ${semAcento(params.prontuario)} nao encontrado.`);
      const internacoes = E.internacoes.filter(i => i.prontuario === p.prontuario).map(i => visaoInternacao(E, i, hoje))
        .sort((a, b) => b.entrada.localeCompare(a.entrada) || b.numero.localeCompare(a.numero));
      const consumo = E.sd3.filter(l => l.paciente === p.prontuario).map(l => {
        const pr = E.produtos[l.produto] || {};
        return { filial: l.filial, sigla: sigla(E, l.filial), doc: l.doc, emissao: l.emissao, tm: l.tm, centroCusto: l.cc,
                 descricaoCC: descCC(E, l.filial, l.cc), produto: l.produto, descricao: pr.desc || l.produto, unidade: pr.um || "",
                 lote: l.lote, quantidade: l.quantidade, custo: l.custo, origem: l.origem, estorno: !!l.estorno };
      }).sort((a, b) => b.emissao.localeCompare(a.emissao) || b.doc.localeCompare(a.doc));
      // Cirurgias são do módulo centro cirúrgico: leitura defensiva (pode ainda não existir)
      const cirurgias = (Array.isArray(E.cirurgias) ? E.cirurgias : [])
        .filter(c => c && (c.paciente === p.prontuario || c.prontuario === p.prontuario));
      return ok({ paciente: resumoPaciente(E, p, hoje), internacoes, consumo,
                  valorConsumo: arred(somar(consumo.filter(ehConsumo), c => c.custo)), cirurgias });
    }
  },
  {
    rota: "POST /api/hm/v1/pacientes",
    papeis: ESCRITA,
    descricao: "Cadastra paciente no complexo (nome, nascimento, sexo, convenio); recusa duplicado",
    fn: ctx => {
      const { E, corpo, hoje } = ctx;
      const v = validarPaciente(E, corpo, hoje);
      if (v.erro) return v.erro;
      const p = { prontuario: proximo(E, "PRONT", 6), ...v.dados };
      E.pacientes.push(p);
      ctx.registro = `Paciente ${p.prontuario} cadastrado (${semAcento(p.convenio)})`;
      return ok({ prontuario: p.prontuario, mensagem: `Paciente cadastrado com o prontuario ${p.prontuario}.`, paciente: resumoPaciente(E, p, hoje) }, 201);
    }
  },
  {
    rota: "GET /api/hm/v1/convenios",
    papeis: LEITURA,
    descricao: "Convenios atendidos e prazo de vencimento da conta de cada um",
    fn: () => ok({ convenios: CONVENIOS.map(nome => ({ nome, prazoDias: prazoDe(nome), cobraDoPaciente: nome === PARTICULAR })) })
  },
  {
    rota: "GET /api/hm/v1/leitos",
    papeis: LEITURA,
    descricao: "Leitos da unidade por setor, com situacao, paciente e dias de internacao",
    fn: ({ E, filial, hoje }) => {
      const ls = leitosDa(E, filial);
      return ok({ unidade: filial, temLeitos: ls.length > 0, resumo: resumoLeitos(ls), setores: setores(E, filial, ls),
                  leitos: ls.map(l => visaoLeito(E, l, hoje)) });
    }
  },
  {
    rota: "POST /api/hm/v1/leitos/:codigo/situacao",
    papeis: ESCRITA,
    descricao: "Muda a situacao de um leito sem paciente (livre, higienizacao ou bloqueado)",
    fn: ctx => {
      const { E, filial, params, corpo } = ctx;
      if (!ehObjeto(corpo) || typeof corpo.situacao !== "string" || !corpo.situacao.trim())
        return erro(400, "Informe a situacao (livre, higienizacao ou bloqueado).");
      const situacao = corpo.situacao.trim().toLowerCase();
      const l = leito(E, filial, params.codigo.trim().toUpperCase());
      if (!l) return erro(404, `Leito ${params.codigo} nao existe nesta unidade.`);
      if (situacao === "ocupado") return erro(422, "Leito so fica ocupado por uma internacao (POST /internacoes).");
      if (!SITUACOES_MANUAIS.includes(situacao)) return erro(422, `Situacao ${semAcento(situacao)} nao existe. Use livre, higienizacao ou bloqueado.`);
      if (l.situacao === "ocupado")
        return erro(409, `Leito ${l.codigo} esta ocupado (internacao ${l.internacao}). Transfira o paciente ou de alta antes.`);
      if (l.situacao === situacao) return erro(409, `Leito ${l.codigo} ja esta ${situacao}.`);
      const de = l.situacao;
      l.situacao = situacao;
      ctx.registro = `Leito ${l.codigo}: ${de} para ${situacao}`;
      return ok({ codigo: l.codigo, de, situacao, mensagem: `Leito ${l.codigo} agora esta ${situacao}.` });
    }
  },
  {
    rota: "GET /api/hm/v1/internacoes",
    papeis: LEITURA,
    descricao: "Internacoes da unidade (status internado ou alta), com conta parcial ou conta fechada",
    fn: ({ E, filial, query, hoje }) => {
      const status = texto(query.status);
      if (status && !["internado", "alta"].includes(status)) return erro(400, "Parametro status deve ser internado ou alta.");
      const ordem = new Map(E.leitos.filter(l => l.filial === filial).map((l, k) => [l.codigo, k]));
      const lista = E.internacoes.filter(i => i.filial === filial && (!status || i.status === status))
        .sort((a, b) => a.status !== b.status ? (a.status === "internado" ? -1 : 1)
          : a.status === "internado" ? (ordem.get(a.leito) ?? 0) - (ordem.get(b.leito) ?? 0)
          : b.alta.localeCompare(a.alta) || b.numero.localeCompare(a.numero))
        .slice(0, MAX_LISTA);
      return ok({ internacoes: lista.map(i => visaoInternacao(E, i, hoje)) });
    }
  },
  {
    rota: "POST /api/hm/v1/internacoes",
    papeis: ESCRITA,
    descricao: "Interna um paciente num leito livre da unidade (um paciente, uma internacao no complexo)",
    fn: ctx => {
      const { E, filial, corpo, hoje } = ctx;
      if (!ehObjeto(corpo)) return erro(400, "Corpo da requisicao nao eh um JSON valido.");
      if (["prontuario", "leito", "motivo", "medico"].some(c => typeof corpo[c] !== "string"))
        return erro(400, "Informe prontuario, leito, motivo e medico (texto).");
      const prontuario = corpo.prontuario.trim(), cod = corpo.leito.trim().toUpperCase();
      const motivo = corpo.motivo.trim().replace(/\s+/g, " "), medico = corpo.medico.trim().replace(/\s+/g, " ");
      if (!prontuario || !cod) return erro(400, "Informe o prontuario do paciente e o leito.");
      if (!motivo) return erro(422, "Informe o motivo da internacao.");
      if (motivo.length > TAM_MOTIVO) return erro(422, `O motivo pode ter ate ${TAM_MOTIVO} caracteres.`);
      if (!medico) return erro(422, "Informe o medico responsavel.");
      if (medico.length > TAM_MEDICO) return erro(422, `O nome do medico pode ter ate ${TAM_MEDICO} caracteres.`);

      const p = paciente(E, prontuario);
      if (!p) return erro(422, `Paciente ${prontuario} nao encontrado. Cadastre antes de internar.`);
      const ativa = internadoNoComplexo(E, prontuario);
      if (ativa) return erro(409, `Paciente ${prontuario} ja esta internado (internacao ${ativa.numero}, unidade ${ativa.filial}, leito ${ativa.leito}).`,
                             { numero: ativa.numero, filial: ativa.filial });
      if (!leitosDa(E, filial).length) return erro(422, `A unidade ${filial} nao tem leitos de internacao.`);
      const l = leito(E, filial, cod);
      if (!l) return erro(422, `Leito ${cod} nao existe nesta unidade.`);
      if (l.situacao !== "livre") return erro(409, `Leito ${cod} nao esta livre (situacao: ${l.situacao}).`);

      const numero = proximo(E, "INT", 6);
      E.internacoes.push({ filial, numero, prontuario, leito: cod, setor: l.setor, entrada: hoje, alta: "", motivo, medico,
                           status: "internado", titulo: "", trocas: [] });
      l.situacao = "ocupado";
      l.internacao = numero;
      ctx.registro = `Internacao ${numero}: prontuario ${prontuario} no leito ${cod}`;
      return ok({ numero, prontuario, leito: cod, setor: l.setor, entrada: hoje, mensagem: `Internacao ${numero} gravada no leito ${cod}.` }, 201);
    }
  },
  {
    rota: "POST /api/hm/v1/internacoes/:numero/transferencia",
    papeis: ESCRITA,
    descricao: "Transfere o paciente para outro leito livre da mesma unidade; o antigo vai para higienizacao",
    fn: ctx => {
      const { E, filial, params, corpo, hoje } = ctx;
      if (!ehObjeto(corpo) || typeof corpo.leito !== "string" || !corpo.leito.trim()) return erro(400, "Informe o leito de destino (texto).");
      const i = internacaoDaUnidade(E, filial, params.numero);
      if (!i) return erro(404, `Internacao ${params.numero} nao encontrada nesta unidade.`);
      if (i.status !== "internado") return erro(409, `Internacao ${i.numero} ja teve alta em ${i.alta}.`);
      const cod = corpo.leito.trim().toUpperCase();
      const novo = leito(E, filial, cod);
      if (!novo) return erro(422, `Leito ${cod} nao existe nesta unidade (a transferencia eh dentro da mesma unidade).`);
      if (cod === i.leito) return erro(422, `O paciente ja esta no leito ${cod}.`);
      if (novo.situacao !== "livre") return erro(409, `Leito ${cod} nao esta livre (situacao: ${novo.situacao}).`);

      const de = i.leito, velho = leito(E, filial, de);
      if (velho && velho.internacao === i.numero) { velho.situacao = "higienizacao"; velho.internacao = ""; }
      novo.situacao = "ocupado";
      novo.internacao = i.numero;
      i.trocas = [...(i.trocas || []), { data: hoje, de, para: cod }];
      i.leito = cod;
      i.setor = novo.setor;
      ctx.registro = `Internacao ${i.numero}: transferida do leito ${de} para ${cod}`;
      return ok({ numero: i.numero, de, para: cod, setor: novo.setor,
                  mensagem: `Transferencia gravada. O leito ${de} foi para higienizacao.` });
    }
  },
  {
    rota: "POST /api/hm/v1/internacoes/:numero/alta",
    papeis: ESCRITA,
    descricao: "Da alta: fecha a conta (diarias + materiais do paciente) e gera o titulo a receber (SE1)",
    fn: ctx => {
      const { E, filial, params, hoje } = ctx;
      const i = internacaoDaUnidade(E, filial, params.numero);
      if (!i) return erro(404, `Internacao ${params.numero} nao encontrada nesta unidade.`);
      if (i.status !== "internado") return erro(409, `Internacao ${i.numero} ja teve alta em ${i.alta} (titulo ${i.titulo}).`);
      const p = paciente(E, i.prontuario);
      if (!p) return erro(422, `Paciente ${i.prontuario} da internacao nao encontrado.`);

      // Tudo conferido: calcula, gera o título e só então muda internação e leito
      const conta = calcularConta(E, i, hoje);
      const particular = p.convenio === PARTICULAR;
      const cliente = particular ? p.nome : p.convenio;
      const vencimento = somaDias(hoje, prazoDe(p.convenio));
      const t = criarTituloReceber(E, {
        filial, cliente, valor: conta.total, emissao: hoje, vencimento, prontuario: p.prontuario,
        historico: `Conta da internacao ${i.numero}: ${conta.dias} diaria(s) e materiais`,
        origem: `Alta da internacao ${i.numero}`
      });
      i.status = "alta";
      i.alta = hoje;
      i.titulo = t.numero;
      i.conta = conta;
      const l = leito(E, filial, i.leito);
      if (l && l.internacao === i.numero) { l.situacao = "higienizacao"; l.internacao = ""; }
      ctx.registro = `Alta da internacao ${i.numero} (prontuario ${p.prontuario}): titulo ${t.numero} de R$ ${t.valor.toFixed(2)}`;
      return ok({ numero: i.numero, prontuario: p.prontuario, paciente: p.nome, leito: i.leito, entrada: i.entrada, alta: hoje,
                  titulo: t.numero, cliente, vencimento, valor: t.valor, conta,
                  mensagem: `Alta registrada. Conta fechada no titulo a receber ${t.numero}.` }, 201);
    }
  }
];

// ---------- Alertas e indicadores (o painel chama para cada unidade; faculdade não tem leitos) ----------
const pctBR = n => String(n).replace(".", ",");

// Busca global: pacientes do COMPLEXO (cadastro único) por prontuário ou nome, sem acento
export function buscar(E, filial, q, papel) {
  if (!["assistencial", "farmacia", "financeiro", "gestor"].includes(papel)) return [];
  const s = chaveBusca(q), num = /^\d{1,6}$/.test(q) ? q.padStart(6, "0") : "";
  return E.pacientes.filter(p => p.prontuario === num || (s.length >= 3 && chaveBusca(p.nome).includes(s))).slice(0, 8)
    .map(p => ({ tipo: "Paciente", titulo: p.nome, detalhe: `prontuario ${p.prontuario} · ${p.convenio || "particular"}`, link: `#/pacientes/ficha/${p.prontuario}` }));
}

export function alertas(E, filial, hoje) {
  const ls = leitosDa(E, filial);
  if (!ls.length) return [];
  const r = resumoLeitos(ls), lista = [];
  const mapa = "#/leitos/mapa", internados = "#/leitos/internados";
  if (r.ocupacao >= OCUPACAO_CRITICA)
    lista.push({ tom: "critico", modulo: "Leitos", link: mapa, texto: `Ocupação de ${pctBR(r.ocupacao)}%: só ${r.livre} leito(s) livre(s) na unidade` });
  else if (r.ocupacao >= OCUPACAO_ATENCAO)
    lista.push({ tom: "atencao", modulo: "Leitos", link: mapa, texto: `Ocupação de ${pctBR(r.ocupacao)}% (atenção a partir de ${OCUPACAO_ATENCAO}%)` });
  for (const s of setores(E, filial, ls))
    if (s.ocupado > 0 && s.livre === 0)
      lista.push({ tom: "atencao", modulo: "Leitos", link: mapa,
                   texto: `${s.tipo}: nenhum leito livre (${s.ocupado} ocupado(s)${s.higienizacao ? `, ${s.higienizacao} em higienização` : ""})` });
  const longas = E.internacoes.filter(i => i.filial === filial && i.status === "internado" && diasEntre(i.entrada, hoje) > PERMANENCIA_LONGA);
  if (longas.length)
    lista.push({ tom: "atencao", modulo: "Leitos", link: internados, texto: `${longas.length} paciente(s) internado(s) há mais de ${PERMANENCIA_LONGA} dias` });
  if (r.higienizacao)
    lista.push({ tom: "info", modulo: "Leitos", link: mapa, texto: `${r.higienizacao} leito(s) aguardando higienização para receber paciente` });
  return lista;
}

export function indicadores(E, filial, hoje) {
  const ls = leitosDa(E, filial);
  if (!ls.length) return [];
  const r = resumoLeitos(ls);
  const ativos = E.internacoes.filter(i => i.filial === filial && i.status === "internado");
  const media = ativos.length ? arred(somar(ativos, i => diasEntre(i.entrada, hoje)) / ativos.length, 1) : 0;
  return [
    { rotulo: "Ocupação de leitos", valor: r.ocupacao, formato: "pct", destaque: true, link: "#/leitos/mapa",
      tom: r.ocupacao >= OCUPACAO_CRITICA ? "critico" : r.ocupacao >= OCUPACAO_ATENCAO ? "atencao" : "",
      detalhe: `${r.ocupado} de ${r.operacionais} leito(s) em operação` },
    { rotulo: "Pacientes internados", valor: ativos.length, link: "#/leitos/internados" },
    { rotulo: "Leitos livres", valor: r.livre, tom: r.livre ? "" : "critico", link: "#/leitos/mapa",
      detalhe: r.higienizacao ? `mais ${r.higienizacao} em higienização` : "" },
    { rotulo: "Permanência média", valor: media, detalhe: "dias, dos pacientes internados agora", link: "#/leitos/internados",
      tom: media > PERMANENCIA_LONGA ? "atencao" : "" }
  ];
}
