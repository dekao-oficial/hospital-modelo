/*
 * Segurança do paciente: notificação de incidentes e eventos adversos ao Núcleo de Segurança do Paciente (NSP)
 * de cada hospital, como pede a RDC ANVISA nº 36/2013 (artigos citados abaixo: conferir no texto publicado da norma).
 *
 * Coleção (dono: qualidade; ninguém mais grava):
 *   E.notificacoes [{filial, numero, ocorrencia, registradaEm, setor (CC), prontuario, tipo, dano, descricao, anonima,
 *                    notificante (perfil; "" quando anônima), status, analise: {responsavel, causa, acoes: [], inicio} | null,
 *                    concluidaEm, notivisa: {enviadaEm, protocolo} | null}]
 *   status: aberta (aguardando análise) -> em-analise -> concluida. Só anda para frente.
 *
 * Regras:
 *   - qualquer perfil notifica (cultura de segurança: notificar é para aprender, não para punir);
 *     a notificação anônima não guarda quem notificou;
 *   - só hospital tem NSP: a faculdade (04) não atende paciente, então não recebe notificação (indicadores vazios);
 *   - ocorrência de hoje até 30 dias atrás; setor = centro de custo analítico e ativo da unidade (U_HMVLDCC);
 *     prontuário é opcional, mas se vier o paciente precisa existir no complexo;
 *   - tipo e dano em listas fechadas; o dano segue a escala da OMS que a ANVISA usa (nenhum, leve, moderado, grave, óbito);
 *   - quem analisa e conclui é o NSP (perfil assistencial; gestão passa em tudo). A lista com os detalhes também é só do NSP:
 *     tem paciente e relato. Os indicadores são agregados (sem paciente) e qualquer perfil vê;
 *   - dano grave ou óbito só conclui com análise de causa raiz: a causa e ao menos uma ação de melhoria;
 *   - óbito: notificar no Notivisa (sistema da ANVISA) em até 72 horas (RDC 36/2013, art. 10, parágrafo único). Alerta crítico até o envio ser
 *     registrado, e a notificação não conclui sem ele. O prazo conta em dias (ocorrência + 3), porque só há a data.
 *
 * Indicadores (últimos 30 dias, hoje incluído):
 *   pacientes-dia = cada dia em que o paciente estava internado (conta o dia da entrada, não conta o da alta;
 *                   entrada e alta no mesmo dia contam 1), tirado de E.internacoes (assistencial);
 *   quedas por 1.000 pacientes-dia = quedas / pacientes-dia x 1000;
 *   incidência de lesão por pressão = pacientes com LPP notificada / pacientes internados no período x 100.
 */
import { ok, erro, proximo, arred, texto, ehObjeto, diasDaQuery, chaveBusca } from "../nucleo/util.js";
import { somaDias, diasEntre, isoValido } from "../nucleo/datas.js";
import { validaCC, descCC, existe } from "./cadastros.js";
import { paciente } from "./assistencial.js";

export const id = "qualidade";

// Códigos sem acento (vão na API e nos filtros); o rótulo com acento é para a tela e os gráficos
export const TIPOS = {
  "queda": "Queda",
  "lesao por pressao": "Lesão por pressão",
  "erro de medicacao": "Erro de medicação",
  "flebite/infiltracao": "Flebite / infiltração",
  "identificacao do paciente": "Identificação do paciente",
  "falha de equipamento": "Falha de equipamento",
  "outro": "Outro"
};
export const DANOS = { nenhum: "Nenhum", leve: "Leve", moderado: "Moderado", grave: "Grave", obito: "Óbito" };
export const STATUS = ["aberta", "em-analise", "concluida"];
export const DIAS_OCORRENCIA = 30;  // notifica o que aconteceu de hoje até 30 dias atrás
export const PRAZO_NOTIVISA = 3;    // óbito: 72 horas = data da ocorrência + 3 dias
export const DIAS_TRIAGEM = 7;      // alerta: notificação aguardando análise há mais de 7 dias
export const DIAS_INDICADOR = 30;
const TAM_DESCRICAO = 400, MIN_DESCRICAO = 10, TAM_RESPONSAVEL = 60, TAM_CAUSA = 300, TAM_ACAO = 120, MAX_ACOES = 5;
const TAM_PROTOCOLO = 30, MAX_LISTA = 200;
const MODULO = "Segurança do paciente";
const NSP = ["assistencial"];

// ---------- Apoio ----------
// "Lesão por Pressão" e "flebite / infiltração" viram o código; o código só vale se for chave PRÓPRIA da lista
const chave = s => chaveBusca(s).replace(/\s*\/\s*/g, "/");
const codigo = (mapa, s) => { const k = chave(s); return existe(mapa, k) ? k : ""; };
// Dado do pedido que volta numa mensagem de erro: só se for ASCII simples (mensagens da API são sem acento)
const eco = s => (/^[\w.-]{1,20}$/.test(s) ? s : "informada");
const dataBR = iso => iso.split("-").reverse().join("/");

const lista = E => E.notificacoes || []; // estado salvo antes deste módulo existir não tem a coleção
const ehHospital = (E, filial) => existe(E.filiais, filial) && E.filiais[filial].tipo === "hospital";
const daUnidade = (E, filial, numero) => lista(E).find(n => n.filial === filial && n.numero === numero);
export const prazoNotivisa = n => (n.dano === "obito" ? somaDias(n.ocorrencia, PRAZO_NOTIVISA) : "");
const pendenteNotivisa = n => n.dano === "obito" && !n.notivisa;
const exigeCausaRaiz = n => n.dano === "grave" || n.dano === "obito";
const causaRaizCompleta = n => !!(n.analise && n.analise.causa && n.analise.acoes.length);

/** Pacientes-dia de [de, ate] (datas inclusivas) e quantos pacientes estiveram internados no período */
export function pacientesDia(E, filial, de, ate) {
  const fim = somaDias(ate, 1); // exclusivo
  const pacientes = new Set();
  let total = 0;
  for (const i of E.internacoes || []) {
    if (i.filial !== filial || i.entrada > ate) continue;
    let dias;
    if (i.alta && i.alta === i.entrada) dias = i.entrada >= de ? 1 : 0; // entrou e saiu no mesmo dia: conta 1
    else {
      const ini = i.entrada > de ? i.entrada : de;
      const sai = i.alta && i.alta < fim ? i.alta : fim;                // o dia da alta não conta
      dias = Math.max(0, diasEntre(ini, sai));
    }
    if (dias > 0) { total += dias; pacientes.add(i.prontuario); }
  }
  return { pacientesDia: total, pacientes: pacientes.size };
}

/** Números da unidade nos últimos `dias` (a rota de indicadores e o painel usam) */
export function resumo(E, filial, hoje, dias = DIAS_INDICADOR) {
  const de = somaDias(hoje, -(dias - 1));
  const daUn = lista(E).filter(n => n.filial === filial);
  const periodo = daUn.filter(n => n.ocorrencia >= de && n.ocorrencia <= hoje);
  const base = pacientesDia(E, filial, de, hoje);
  const quedas = periodo.filter(n => n.tipo === "queda").length;
  // Incidência conta PACIENTES com lesão nova; sem prontuário, cada notificação é um caso
  const lpp = new Set(periodo.filter(n => n.tipo === "lesao por pressao").map(n => n.prontuario || `#${n.numero}`)).size;
  const aguardando = daUn.filter(n => n.status === "aberta").length;
  const emAnalise = daUn.filter(n => n.status === "em-analise").length;
  const pendentes = daUn.filter(pendenteNotivisa);
  const conta = (campo, mapa) => Object.entries(mapa).map(([cod, rotulo]) => ({ [campo]: cod, rotulo, quantidade: periodo.filter(n => n[campo] === cod).length }));
  return {
    periodo: { de, ate: hoje, dias }, total: periodo.length, ...base,
    quedas, quedasPorMil: base.pacientesDia ? arred((quedas / base.pacientesDia) * 1000, 2) : 0,
    lpp, incidenciaLpp: base.pacientes ? arred((lpp / base.pacientes) * 100, 1) : 0,
    abertas: aguardando + emAnalise, aguardando, emAnalise,
    notivisaPendentes: pendentes.length, notivisaAtrasadas: pendentes.filter(n => hoje > prazoNotivisa(n)).length,
    porTipo: conta("tipo", TIPOS).filter(t => t.quantidade).sort((a, b) => b.quantidade - a.quantidade),
    porDano: conta("dano", DANOS)
  };
}

function visao(E, n, hoje) {
  const p = n.prontuario ? paciente(E, n.prontuario) : null;
  const prazo = prazoNotivisa(n), pendente = pendenteNotivisa(n);
  return {
    ...n, analise: n.analise ? { ...n.analise, acoes: [...n.analise.acoes] } : null, notivisa: n.notivisa ? { ...n.notivisa } : null,
    descricaoSetor: descCC(E, n.filial, n.setor), paciente: p ? p.nome : "",
    prazoNotivisa: prazo, notivisaPendente: pendente, notivisaAtrasada: pendente && hoje > prazo,
    notivisaNoPrazo: prazo && n.notivisa ? n.notivisa.enviadaEm <= prazo : null,
    exigeCausaRaiz: exigeCausaRaiz(n),
    podeConcluir: n.status === "em-analise" && (!exigeCausaRaiz(n) || causaRaizCompleta(n)) && !pendente
  };
}

// ---------- Semente ----------
// Relatos inventados (sem relação com pessoas ou casos reais). Alguns batem com as ordens de manutenção do patrimônio.
// paciente: "intK" = K-ésimo internado no setor naquele dia | "ambK" = K-ésimo paciente sem internação | "" = sem paciente
// [unidade, dias atrás, setor, paciente, tipo, dano, descrição, anônima, perfil, status,
//  análise [responsável, causa, ações] | null, concluída (dias atrás) | null, Notivisa (dias atrás) | null]
const NOTIFICACOES = [
  ["01", 1, "130101", "amb0", "erro de medicacao", "obito", "Paciente em observação no pronto-socorro recebeu a medicação prescrita para o leito ao lado (pulseira não conferida). Evoluiu com reação grave e óbito.",
    false, "assistencial", "em-analise", ["Coordenação do NSP", "Em investigação: dupla checagem da identificação não foi feita antes de administrar.", []], null, null],
  ["01", 2, "140101", "int0", "queda", "nenhum", "Queda ao sair do banho, com amparo da equipe até o chão; sem lesão.", false, "assistencial", "aberta", null, null, null],
  ["01", 3, "140101", "int1", "queda", "leve", "Queda ao levantar da cama sem ajuda durante a madrugada, com a grade abaixada; escoriação no joelho.",
    false, "assistencial", "em-analise", ["Enfermagem da Clínica Médica", "Risco de queda avaliado na admissão e não reavaliado depois do sedativo da noite.", ["Reavaliar o risco de queda (escala de Morse) a cada plantão"]], null, null],
  ["01", 6, "120101", "int0", "lesao por pressao", "moderado", "Lesão por pressão estágio 2 na região sacral, vista no banho no leito. Mudança de decúbito registrada a cada 4 horas.",
    false, "assistencial", "aberta", null, null, null],
  ["01", 9, "140101", "int2", "flebite/infiltracao", "leve", "Flebite grau 2 no acesso venoso periférico do antebraço, puncionado havia 96 horas.",
    false, "assistencial", "concluida", ["CCIH", "Acesso mantido além do prazo de troca da rotina da unidade.", ["Etiqueta com a data da punção em todo acesso periférico"]], 4, null],
  ["01", 10, "130101", "", "falha de equipamento", "nenhum", "Monitor multiparamétrico da sala de emergência desligou durante o atendimento; o paciente passou para o monitor reserva.",
    true, "", "aberta", null, null, null],
  ["01", 12, "110201", "", "identificacao do paciente", "nenhum", "Pulseira com o nome do paciente escrito errado, percebida no checklist de cirurgia segura antes da anestesia.",
    true, "", "concluida", ["Coordenação do NSP", "Pulseira impressa de cadastro digitado sem conferir o documento.", ["Imprimir a pulseira só depois de conferir o cadastro com documento"]], 8, null],
  ["01", 15, "150101", "", "erro de medicacao", "nenhum", "Soro fisiológico de 500 mL dispensado no lugar do frasco de 250 mL prescrito; a enfermagem percebeu na conferência.",
    false, "farmacia", "concluida", ["Farmácia Central", "Volumes diferentes guardados na mesma gaveta.", ["Separar os volumes em gavetas identificadas"]], 12, null],
  ["01", 19, "120101", "", "outro", "moderado", "Extubação não planejada durante o banho no leito; paciente reintubado sem outras complicações.",
    false, "assistencial", "concluida", ["Coordenação da UTI Adulto", "Fixação do tubo segurada por uma só pessoa na mobilização.", ["Mobilizar paciente intubado sempre com duas pessoas", "Treinar a equipe do banho no leito"]], 10, null],

  ["02", 1, "240101", "int0", "erro de medicacao", "nenhum", "Puérpera recebeu a dose do analgésico duas vezes no mesmo horário (checagem no papel e no sistema); sem reação.",
    false, "assistencial", "aberta", null, null, null],
  ["02", 2, "230101", "int0", "queda", "leve", "Criança caiu do berço com a grade abaixada enquanto o acompanhante dormia; hematoma na testa, avaliada pelo pediatra.",
    false, "assistencial", "em-analise", ["Enfermagem da Pediatria", "", []], null, null],
  ["02", 5, "220101", "int0", "erro de medicacao", "grave", "Recém-nascido recebeu dose dez vezes maior de morfina (vírgula no lugar errado na transcrição); teve depressão respiratória e precisou de ventilação mecânica.",
    false, "assistencial", "em-analise", ["Coordenação do NSP", "Dose transcrita à mão sem o zero antes da vírgula: 0,1 mg virou 1 mg.", ["Prescrição eletrônica, sem transcrição à mão", "Dupla checagem de medicamento de alta vigilância na UTI neonatal"]], null, null],
  ["02", 7, "220101", "int1", "flebite/infiltracao", "moderado", "Infiltração de soro no dorso da mão, com edema e palidez; acesso retirado e membro elevado, melhora em 24 horas.",
    false, "assistencial", "concluida", ["Enfermagem da UTI Neonatal", "Acesso sem inspeção na troca de plantão.", ["Inspecionar o acesso venoso a cada 2 horas na UTI neonatal"]], 3, null],
  ["02", 8, "240101", "int1", "identificacao do paciente", "nenhum", "Mãe e recém-nascido com pulseiras de números diferentes no alojamento conjunto; corrigido antes da alta.",
    true, "", "concluida", ["Coordenação do NSP", "Pulseira do recém-nascido impressa antes do cadastro definitivo.", ["Imprimir as pulseiras de mãe e bebê juntas, do mesmo cadastro"]], 5, null],
  ["02", 11, "210101", "", "falha de equipamento", "nenhum", "Cardiotocógrafo sem sinal no transdutor por 20 minutos durante o trabalho de parto; monitorização feita com o aparelho da sala ao lado.",
    false, "assistencial", "concluida", ["Engenharia clínica", "Transdutor com defeito.", ["Equipamento retirado de uso e enviado para manutenção"]], 9, null],
  ["02", 16, "250101", "", "erro de medicacao", "nenhum", "Ocitocina guardada na prateleira de outro medicamento de embalagem parecida; percebido na conferência do estoque.",
    false, "farmacia", "concluida", ["Farmácia", "Embalagens parecidas guardadas lado a lado.", ["Etiqueta de alerta para medicamentos de embalagem parecida"]], 13, null],
  ["02", 22, "230101", "", "outro", "leve", "Dieta com leite de vaca servida a criança com alergia registrada no prontuário; vomitou e foi medicada.",
    true, "", "em-analise", ["Serviço de Nutrição", "Alergia não aparecia na etiqueta da dieta.", []], null, null],

  ["03", 3, "330101", "int0", "lesao por pressao", "leve", "Lesão por pressão estágio 1 no calcanhar direito de paciente em tração do membro inferior.",
    false, "assistencial", "aberta", null, null, null],
  ["03", 6, "350101", "", "erro de medicacao", "nenhum", "Enoxaparina 40 mg dispensada para prescrição de 20 mg; a enfermagem devolveu antes de aplicar.",
    false, "farmacia", "em-analise", ["Farmácia", "", []], null, null],
  ["03", 8, "340101", "amb1", "falha de equipamento", "moderado", "Alarme de pressão venosa da máquina de hemodiálise do posto 1 não disparou; perda de cerca de 150 mL de sangue até a equipe perceber.",
    false, "assistencial", "em-analise", ["Engenharia clínica", "Sensor de pressão venosa com defeito.", ["Máquina retirada de uso; ordem de manutenção aberta"]], null, null],
  ["03", 13, "320101", "amb2", "identificacao do paciente", "nenhum", "Laudo de exame entregue a paciente com o mesmo nome de outro; recolhido no mesmo dia, antes de ser lido.",
    true, "", "aberta", null, null, null],
  ["03", 17, "310101", "", "outro", "grave", "Compressa esquecida na cavidade, vista na radiografia do pós-operatório; paciente voltou ao centro cirúrgico para a retirada.",
    false, "assistencial", "concluida", ["Coordenação do NSP", "Contagem de compressas feita por uma só pessoa e sem registro no fim da cirurgia.", ["Contagem em voz alta por duas pessoas, registrada no checklist", "Compressas com fio radiopaco em todas as salas"]], 4, 14],
  ["03", 20, "330101", "", "flebite/infiltracao", "leve", "Flebite grau 1 no acesso do dorso da mão; acesso trocado de membro.",
    false, "assistencial", "concluida", ["Enfermagem da Internação Ortopédica", "Antibiótico infundido sem a diluição da rotina.", ["Tabela de diluição dos antibióticos no posto de enfermagem"]], 15, null],
  ["03", 25, "340101", "amb1", "outro", "leve", "Hipotensão na sessão de hemodiálise por retirada de volume acima da prescrita; recuperou com soro.",
    false, "assistencial", "concluida", ["Enfermagem da Hemodiálise", "Peso seco desatualizado na ficha da sessão.", ["Revisar o peso seco toda semana com o nefrologista"]], 20, null]
];

export function semente(E, hoje) {
  E.notificacoes = [];
  const semInternacao = E.pacientes.filter(p => !E.internacoes.some(i => i.prontuario === p.prontuario));
  const pacienteDe = (filial, setor, data, ref) => {
    const k = Number(ref.slice(3));
    if (ref.startsWith("amb")) return semInternacao.length ? semInternacao[k % semInternacao.length].prontuario : "";
    const i = E.internacoes.filter(x => x.filial === filial && x.setor === setor && x.entrada <= data && (!x.alta || x.alta >= data))[k];
    return ref.startsWith("int") && i ? i.prontuario : "";
  };
  // A mais antiga primeiro: o número cresce com o tempo, como numa notificação de verdade
  const ordem = NOTIFICACOES.map((x, k) => [x, k]).sort((a, b) => b[0][1] - a[0][1] || a[1] - b[1]);
  ordem.forEach(([[filial, dias, setor, ref, tipo, dano, descricao, anonima, perfil, status, an, concluida, notivisa]], k) => {
    const ocorrencia = somaDias(hoje, -dias);
    const dia = k % 3 === 0 && dias > 0 ? somaDias(ocorrencia, 1) : ocorrencia; // às vezes notificada no dia seguinte
    const inicio = dias > 0 ? somaDias(ocorrencia, 1) : ocorrencia;
    E.notificacoes.push({
      filial, numero: proximo(E, "NSP", 6), ocorrencia,
      registradaEm: `${dia}T${String(10 + (k % 10)).padStart(2, "0")}:${k % 2 ? "15" : "40"}:00.000Z`,
      setor, prontuario: ref ? pacienteDe(filial, setor, ocorrencia, ref) : "", tipo, dano, descricao, anonima,
      notificante: anonima ? "" : perfil, status,
      analise: an ? { responsavel: an[0], causa: an[1], acoes: [...an[2]], inicio } : null,
      concluidaEm: concluida === null ? "" : somaDias(hoje, -concluida),
      notivisa: notivisa === null ? null : { enviadaEm: somaDias(hoje, -notivisa), protocolo: "" }
    });
  });
}

// ---------- Alertas e indicadores (o painel chama para cada unidade; a faculdade não tem NSP) ----------
export function alertas(E, filial, hoje) {
  if (!ehHospital(E, filial)) return [];
  const daUn = lista(E).filter(n => n.filial === filial);
  const link = "#/qualidade/notificacoes";
  const r = daUn.filter(pendenteNotivisa).sort((a, b) => a.ocorrencia.localeCompare(b.ocorrencia)).map(n => {
    const prazo = prazoNotivisa(n);
    return { tom: "critico", modulo: MODULO, link,
      texto: hoje > prazo
        ? `Óbito (notificação ${n.numero}): envio ao Notivisa atrasado, o prazo de 72 h venceu em ${dataBR(prazo)}`
        : `Óbito (notificação ${n.numero}): enviar ao Notivisa até ${dataBR(prazo)} (prazo de 72 h)` };
  });
  const paradas = daUn.filter(n => n.status === "aberta" && diasEntre(n.registradaEm.slice(0, 10), hoje) > DIAS_TRIAGEM);
  if (paradas.length) r.push({ tom: "atencao", modulo: MODULO, link,
    texto: `${paradas.length} notificação(ões) aguardando análise do NSP há mais de ${DIAS_TRIAGEM} dias` });
  return r;
}

export function indicadores(E, filial, hoje) {
  if (!ehHospital(E, filial)) return [];
  const s = resumo(E, filial, hoje);
  const link = "#/qualidade/indicadores";
  return [
    { rotulo: "Quedas por 1.000 pacientes-dia", valor: s.quedasPorMil, destaque: true, link,
      detalhe: `${s.quedas} queda(s) em ${s.pacientesDia} pacientes-dia (${DIAS_INDICADOR} dias)` },
    { rotulo: "Incidência de lesão por pressão", valor: s.incidenciaLpp, formato: "pct", link,
      detalhe: `${s.lpp} caso(s) em ${s.pacientes} paciente(s) internado(s) (${DIAS_INDICADOR} dias)` },
    { rotulo: "Notificações em aberto", valor: s.abertas, link,
      detalhe: `${s.aguardando} aguardando análise · ${s.emAnalise} em análise` },
    { rotulo: "Notivisa em atraso", valor: s.notivisaAtrasadas, tom: s.notivisaAtrasadas ? "critico" : "ok", link,
      detalhe: s.notivisaPendentes ? `${s.notivisaPendentes} óbito(s) aguardando envio (72 h)` : "óbito: notificar em até 72 h" }
  ];
}

// ---------- Rotas ----------
const corpoInvalido = () => erro(400, "Corpo da requisicao nao eh um JSON valido.");
const naoEncontrada = numero => erro(404, `Notificacao ${eco(numero)} nao encontrada nesta unidade.`);
const ORDEM_STATUS = { aberta: 0, "em-analise": 1, concluida: 2 };

export const rotas = [
  {
    rota: "POST /api/hm/v1/notificacoes",
    descricao: "Notifica um incidente ao NSP (qualquer perfil; pode ser anonima): ocorrencia ate 30 dias, setor (CC), tipo e dano",
    fn: ctx => {
      const { E, filial, corpo, papel, hoje, agora } = ctx;
      if (!ehObjeto(corpo)) return corpoInvalido();
      for (const k of ["ocorrencia", "setor", "tipo", "dano", "descricao"])
        if (typeof corpo[k] !== "string" || !corpo[k].trim()) return erro(400, `Informe ${k} (texto).`);
      if (corpo.prontuario !== undefined && typeof corpo.prontuario !== "string")
        return erro(400, "prontuario deve ser texto (vazio se o incidente nao envolve paciente identificado).");
      if (corpo.anonima !== undefined && typeof corpo.anonima !== "boolean") return erro(400, "anonima deve ser true ou false.");
      if (!ehHospital(E, filial))
        return erro(422, `A unidade ${filial} nao atende pacientes: as notificacoes de seguranca do paciente sao feitas nos hospitais.`);

      const ocorrencia = corpo.ocorrencia.trim(), setor = corpo.setor.trim();
      const tipo = codigo(TIPOS, corpo.tipo), dano = codigo(DANOS, corpo.dano);
      const descricao = corpo.descricao.trim().replace(/\s+/g, " "), anonima = corpo.anonima === true;
      let prontuario = texto(corpo.prontuario);
      if (!isoValido(ocorrencia)) return erro(422, "Data da ocorrencia invalida (use AAAA-MM-DD).");
      if (ocorrencia > hoje) return erro(422, "A data da ocorrencia nao pode ser futura.");
      if (diasEntre(ocorrencia, hoje) > DIAS_OCORRENCIA)
        return erro(422, `Ocorrencia ha mais de ${DIAS_OCORRENCIA} dias: fora do prazo de notificacao pelo app. Procure o NSP.`);
      if (!/^[0-9A-Za-z]{1,9}$/.test(setor)) return erro(422, "Setor invalido: informe o codigo do centro de custo da unidade.");
      const erroCC = validaCC(E, filial, setor);
      if (erroCC) return erro(422, erroCC);
      if (!tipo) return erro(422, `Tipo invalido. Use: ${Object.keys(TIPOS).join(", ")}.`);
      if (!dano) return erro(422, `Dano invalido. Use: ${Object.keys(DANOS).join(", ")}.`);
      if (descricao.length < MIN_DESCRICAO || descricao.length > TAM_DESCRICAO)
        return erro(422, `Descreva o que aconteceu (de ${MIN_DESCRICAO} a ${TAM_DESCRICAO} caracteres).`);
      if (prontuario) {
        if (!/^\d{1,6}$/.test(prontuario)) return erro(422, "Prontuario invalido (ate 6 digitos). Deixe vazio se nao souber.");
        prontuario = prontuario.padStart(6, "0");
        if (!paciente(E, prontuario)) return erro(422, `Paciente ${prontuario} nao encontrado no complexo. Deixe o prontuario vazio se nao souber.`);
      }

      const n = { filial, numero: proximo(E, "NSP", 6), ocorrencia, registradaEm: agora || `${hoje}T00:00:00.000Z`, setor, prontuario,
                  tipo, dano, descricao, anonima, notificante: anonima ? "" : papel, status: "aberta", analise: null,
                  concluidaEm: "", notivisa: null };
      if (!E.notificacoes) E.notificacoes = [];
      E.notificacoes.push(n);
      ctx.registro = `Notificacao ${n.numero} (${tipo}, dano ${dano}) no setor ${setor}${anonima ? ", anonima" : ""}`;
      ctx.anonimo = anonima; // a auditoria também não guarda o perfil de quem notificou
      const prazo = prazoNotivisa(n);
      // A resposta não traz o nome do paciente: quem notifica pode ser um perfil que não lê o cadastro de pacientes
      return ok({ numero: n.numero, status: n.status, ocorrencia, setor, descricaoSetor: descCC(E, filial, setor), tipo, dano,
                  anonima, prazoNotivisa: prazo,
                  mensagem: `Notificacao ${n.numero} registrada. O NSP vai analisar.` }, 201);
    }
  },
  {
    rota: "GET /api/hm/v1/notificacoes",
    papeis: NSP,
    descricao: "Notificacoes da unidade para o NSP (status: aberta, em-analise, concluida, pendentes ou todas; tipo), com prazo do Notivisa",
    fn: ({ E, filial, query, hoje }) => {
      const status = texto(query.status) || "todas";
      if (![...STATUS, "pendentes", "todas"].includes(status))
        return erro(400, "Parametro status deve ser aberta, em-analise, concluida, pendentes ou todas.");
      const tipoQ = texto(query.tipo), tipo = tipoQ ? codigo(TIPOS, tipoQ) : "";
      if (tipoQ && !tipo) return erro(400, `Parametro tipo invalido. Use: ${Object.keys(TIPOS).join(", ")}.`);
      const daUn = lista(E).filter(n => n.filial === filial);
      const filtradas = daUn
        .filter(n => (status === "todas" || (status === "pendentes" ? n.status !== "concluida" : n.status === status)) && (!tipo || n.tipo === tipo))
        .sort((a, b) => pendenteNotivisa(b) - pendenteNotivisa(a) || ORDEM_STATUS[a.status] - ORDEM_STATUS[b.status] ||
                        b.ocorrencia.localeCompare(a.ocorrencia) || b.numero.localeCompare(a.numero));
      const contagem = Object.fromEntries(STATUS.map(s => [s, daUn.filter(n => n.status === s).length]));
      return ok({ aplicavel: ehHospital(E, filial), total: filtradas.length, contagem, tipos: TIPOS, danos: DANOS,
                  notificacoes: filtradas.slice(0, MAX_LISTA).map(n => visao(E, n, hoje)) });
    }
  },
  {
    rota: "GET /api/hm/v1/notificacoes/indicadores",
    descricao: "Indicadores do NSP (dias=N, padrao 30): quedas por 1.000 pacientes-dia, incidencia de lesao por pressao, abertas e Notivisa",
    fn: ({ E, filial, query, hoje }) => {
      const dias = diasDaQuery(query, DIAS_INDICADOR);
      if (dias === null || dias < 1) return erro(400, "Parametro dias deve ser inteiro de 1 a 365.");
      return ok({ aplicavel: ehHospital(E, filial), ...resumo(E, filial, hoje, dias) });
    }
  },
  {
    rota: "POST /api/hm/v1/notificacoes/:numero/analise",
    papeis: NSP,
    descricao: "Registra ou atualiza a analise do NSP (responsavel, causa raiz, acoes); a notificacao passa a em-analise",
    fn: ctx => {
      const { E, filial, corpo, params, hoje } = ctx;
      if (!ehObjeto(corpo)) return corpoInvalido();
      if (typeof corpo.responsavel !== "string" || !corpo.responsavel.trim()) return erro(400, "Informe o responsavel pela analise (texto).");
      if (corpo.causa !== undefined && typeof corpo.causa !== "string") return erro(400, "causa deve ser texto.");
      if (corpo.acoes !== undefined && !(Array.isArray(corpo.acoes) && corpo.acoes.every(a => typeof a === "string")))
        return erro(400, "acoes deve ser uma lista de textos.");
      const n = daUnidade(E, filial, params.numero);
      if (!n) return naoEncontrada(params.numero);
      if (n.status === "concluida") return erro(409, `Notificacao ${n.numero} ja foi concluida em ${n.concluidaEm}: a analise nao muda mais.`);
      const responsavel = corpo.responsavel.trim().replace(/\s+/g, " "), causa = texto(corpo.causa).replace(/\s+/g, " ");
      const acoes = [...new Set((corpo.acoes || []).map(a => a.trim().replace(/\s+/g, " ")).filter(Boolean))];
      if (responsavel.length > TAM_RESPONSAVEL) return erro(422, `O responsavel pode ter ate ${TAM_RESPONSAVEL} caracteres.`);
      if (causa.length > TAM_CAUSA) return erro(422, `A causa pode ter ate ${TAM_CAUSA} caracteres.`);
      if (acoes.length > MAX_ACOES) return erro(422, `No maximo ${MAX_ACOES} acoes por analise.`);
      if (acoes.some(a => a.length > TAM_ACAO)) return erro(422, `Cada acao pode ter ate ${TAM_ACAO} caracteres.`);

      const de = n.status;
      n.analise = { responsavel, causa, acoes, inicio: n.analise ? n.analise.inicio : hoje };
      n.status = "em-analise";
      ctx.registro = `Notificacao ${n.numero}: analise ${de === "aberta" ? "iniciada" : "atualizada"} (${acoes.length} acao(oes))`;
      const v = visao(E, n, hoje);
      return ok({ numero: n.numero, de, status: n.status, podeConcluir: v.podeConcluir, notificacao: v,
                  mensagem: de === "aberta" ? "Analise iniciada: notificacao em analise." : "Analise atualizada." });
    }
  },
  {
    rota: "POST /api/hm/v1/notificacoes/:numero/concluir",
    papeis: NSP,
    descricao: "Conclui a notificacao em analise. Dano grave ou obito exige causa raiz e acao; obito exige o envio ao Notivisa",
    fn: ctx => {
      const { E, filial, params, hoje } = ctx;
      const n = daUnidade(E, filial, params.numero);
      if (!n) return naoEncontrada(params.numero);
      if (n.status === "concluida") return erro(409, `Notificacao ${n.numero} ja foi concluida em ${n.concluidaEm}.`);
      if (n.status === "aberta") return erro(409, `Notificacao ${n.numero} ainda nao foi analisada: registre a analise antes de concluir.`);
      if (exigeCausaRaiz(n) && !causaRaizCompleta(n))
        return erro(422, `Dano ${n.dano}: a analise de causa raiz precisa da causa e de ao menos uma acao antes de concluir.`);
      if (pendenteNotivisa(n))
        return erro(422, `Obito: registre o envio ao Notivisa (prazo de 72 h, ate ${prazoNotivisa(n)}) antes de concluir.`);
      n.status = "concluida";
      n.concluidaEm = hoje;
      ctx.registro = `Notificacao ${n.numero} concluida (${n.tipo}, dano ${n.dano})`;
      return ok({ numero: n.numero, status: n.status, concluidaEm: hoje, mensagem: `Notificacao ${n.numero} concluida.` });
    }
  },
  {
    rota: "POST /api/hm/v1/notificacoes/:numero/notivisa",
    papeis: NSP,
    descricao: "Registra o envio da notificacao ao Notivisa (data e protocolo); obito tem prazo de 72 h (RDC 36/2013, art. 10)",
    fn: ctx => {
      const { E, filial, corpo, params, hoje } = ctx;
      if (corpo !== undefined && !ehObjeto(corpo)) return corpoInvalido();
      const c = corpo || {};
      if (c.enviadaEm !== undefined && typeof c.enviadaEm !== "string") return erro(400, "enviadaEm deve ser texto (AAAA-MM-DD).");
      if (c.protocolo !== undefined && typeof c.protocolo !== "string") return erro(400, "protocolo deve ser texto.");
      const n = daUnidade(E, filial, params.numero);
      if (!n) return naoEncontrada(params.numero);
      if (n.notivisa) return erro(409, `Notificacao ${n.numero} ja teve o envio ao Notivisa registrado em ${n.notivisa.enviadaEm}.`);
      const enviadaEm = texto(c.enviadaEm) || hoje, protocolo = texto(c.protocolo);
      if (!isoValido(enviadaEm)) return erro(422, "Data do envio invalida (use AAAA-MM-DD).");
      if (enviadaEm > hoje) return erro(422, "A data do envio nao pode ser futura.");
      if (enviadaEm < n.ocorrencia) return erro(422, `A data do envio nao pode ser anterior a ocorrencia (${n.ocorrencia}).`);
      if (protocolo.length > TAM_PROTOCOLO) return erro(422, `O protocolo pode ter ate ${TAM_PROTOCOLO} caracteres.`);

      n.notivisa = { enviadaEm, protocolo };
      const prazo = prazoNotivisa(n), noPrazo = prazo ? enviadaEm <= prazo : null;
      ctx.registro = `Notificacao ${n.numero}: envio ao Notivisa em ${enviadaEm}` + (prazo ? (noPrazo ? " (no prazo de 72 h)" : " (FORA do prazo de 72 h)") : "");
      return ok({ numero: n.numero, notivisa: { ...n.notivisa }, prazoNotivisa: prazo, noPrazo,
                  mensagem: prazo && !noPrazo ? "Envio ao Notivisa registrado, fora do prazo de 72 h." : "Envio ao Notivisa registrado." });
    }
  }
];
