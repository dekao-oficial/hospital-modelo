/*
 * Cadastros do Complexo Hospital Modelo (FICTÍCIO): unidades, produtos, centros de custo,
 * kits e fornecedores, e funções comuns que os outros domínios usam.
 *
 * Como no Protheus:
 *   - unidade = filial; o header tenantId ("01,02") escolhe empresa e filial;
 *   - produtos (SB1), kits (ZZ1/ZZ2) e fornecedores (SA2) são COMPARTILHADOS entre as unidades;
 *   - centros de custo (CTT) são EXCLUSIVOS: cada unidade tem os seus.
 */
import { ok, proximo, arred, semAcento } from "../nucleo/util.js";
import { PAPEIS } from "../nucleo/roteador.js";

export const id = "cadastros";

const FILIAIS = {
  "01": { nome: "Hospital Geral Modelo", sigla: "HGM", tipo: "hospital" },
  "02": { nome: "Hospital Materno-Infantil Modelo", sigla: "HMI", tipo: "hospital" },
  "03": { nome: "Hospital de Especialidades Modelo", sigla: "HEM", tipo: "hospital" },
  "04": { nome: "Faculdade Modelo de Ciências da Saúde", sigla: "FMCS", tipo: "faculdade" }
};

// tipo: MC material de consumo, ME medicamento | rastro: L lote, N sem lote | emin: ponto de pedido | custo: custo médio (R$)
const PRODUTOS = {
  MAT000101: { desc: "Luva cirúrgica estéril nº 7,5 (par)", um: "PR", tipo: "MC", local: "01", rastro: "L", emin: 120, custo: 3.8 },
  MAT000102: { desc: "Compressa cirúrgica 45 x 50 cm", um: "UN", tipo: "MC", local: "01", rastro: "N", emin: 200, custo: 1.25 },
  MAT000103: { desc: "Gaze estéril 7,5 x 7,5 cm (pacote com 10)", um: "PC", tipo: "MC", local: "01", rastro: "L", emin: 150, custo: 2.1 },
  MAT000104: { desc: "Fio de sutura absorvível 1-0", um: "UN", tipo: "MC", local: "01", rastro: "L", emin: 60, custo: 14.9 },
  MAT000105: { desc: "Lâmina de bisturi nº 22", um: "UN", tipo: "MC", local: "01", rastro: "L", emin: 80, custo: 0.95 },
  MAT000106: { desc: "Sonda vesical de demora 2 vias nº 14", um: "UN", tipo: "MC", local: "01", rastro: "L", emin: 30, custo: 18.4 },
  MAT000107: { desc: "Seringa descartável 10 mL", um: "UN", tipo: "MC", local: "01", rastro: "L", emin: 300, custo: 0.45 },
  MAT000108: { desc: "Equipo macrogotas", um: "UN", tipo: "MC", local: "01", rastro: "L", emin: 150, custo: 2.3 },
  MAT000109: { desc: "Máscara cirúrgica tripla", um: "UN", tipo: "MC", local: "01", rastro: "N", emin: 500, custo: 0.18 },
  MAT000110: { desc: "Avental descartável", um: "UN", tipo: "MC", local: "01", rastro: "N", emin: 200, custo: 3.2 },
  MED000201: { desc: "Clorexidina degermante 2% 100 mL", um: "FR", tipo: "ME", local: "02", rastro: "L", emin: 40, custo: 9.7 },
  MED000202: { desc: "Dipirona 500 mg/mL ampola 2 mL", um: "AM", tipo: "ME", local: "02", rastro: "L", emin: 200, custo: 0.85 },
  MED000203: { desc: "Cefazolina 1 g frasco-ampola", um: "FA", tipo: "ME", local: "02", rastro: "L", emin: 100, custo: 6.4 },
  MED000204: { desc: "Soro fisiológico 0,9% 500 mL", um: "FR", tipo: "ME", local: "02", rastro: "L", emin: 300, custo: 3.1 },
  MED000205: { desc: "Ocitocina 5 UI/mL ampola", um: "AM", tipo: "ME", local: "02", rastro: "L", emin: 80, custo: 2.75 },
  MED000206: { desc: "Enoxaparina 40 mg seringa preenchida", um: "SR", tipo: "ME", local: "02", rastro: "L", emin: 60, custo: 18.9 },
  MED000207: { desc: "Paracetamol 500 mg comprimido", um: "CP", tipo: "ME", local: "02", rastro: "L", emin: 500, custo: 0.08 }
};

// classe 1 = sintético (agrupador, não recebe lançamento) | 2 = analítico
const cc = (desc, extra = {}) => ({ desc, classe: "2", bloq: false, ...extra });
const CCS = {
  "01": {
    "110000": cc("Bloco cirúrgico", { classe: "1" }),
    "110201": cc("Centro Cirúrgico Geral"),
    "110301": cc("Centro Obstétrico"),
    "110401": cc("Hemodinâmica", { bloq: true }),
    "120101": cc("UTI Adulto"),
    "130101": cc("Pronto-Socorro"),
    "140101": cc("Clínica Médica"),
    "150101": cc("Farmácia Central"),
    "160101": cc("Almoxarifado Central"),
    "190101": cc("Administração")
  },
  "02": {
    "210101": cc("Centro Obstétrico"),
    "220101": cc("UTI Neonatal"),
    "230101": cc("Pediatria"),
    "240101": cc("Alojamento Conjunto"),
    "250101": cc("Farmácia")
  },
  "03": {
    "310101": cc("Centro Cirúrgico de Especialidades"),
    "320101": cc("Ambulatório de Especialidades"),
    "330101": cc("Internação Ortopédica"),
    "340101": cc("Hemodiálise"),
    "350101": cc("Farmácia")
  },
  "04": {
    "410101": cc("Laboratório de Simulação"),
    "420101": cc("Ensino de Graduação"),
    "430101": cc("Residência Médica"),
    "440101": cc("Pesquisa Clínica"),
    "490101": cc("Administração Acadêmica")
  }
};

// ZZ1/ZZ2: kits cirúrgicos. cc = centro de custo padrão do kit (vazio = a requisição informa)
const KITS = {
  "000001": { desc: "Kit cesariana", cc: "110301", bloq: false,
    itens: [["MAT000101", 6], ["MAT000102", 10], ["MAT000103", 5], ["MAT000104", 3], ["MAT000105", 2], ["MAT000106", 1], ["MED000201", 1]] },
  "000002": { desc: "Kit apendicectomia", cc: "110201", bloq: false,
    itens: [["MAT000101", 4], ["MAT000102", 8], ["MAT000103", 4], ["MAT000104", 2], ["MAT000105", 1], ["MED000201", 1]] },
  "000003": { desc: "Kit histerectomia", cc: "110201", bloq: true,
    itens: [["MAT000101", 6], ["MAT000104", 4]] },
  "000004": { desc: "Kit parto normal", cc: "", bloq: false,
    itens: [["MAT000101", 4], ["MAT000103", 6], ["MAT000104", 1], ["MED000205", 2], ["MED000201", 1]] },
  "000005": { desc: "Kit artroscopia de joelho", cc: "", bloq: false,
    itens: [["MAT000101", 4], ["MAT000102", 6], ["MAT000105", 2], ["MAT000110", 4], ["MED000203", 1], ["MED000204", 3]] }
};

const FORNECEDORES = {
  "000001": { nome: "Distribuidora Hospitalar Modelo Ltda", prazo: 28 },
  "000002": { nome: "Farmacêutica Exemplo S.A.", prazo: 35 },
  "000003": { nome: "Têxtil Cirúrgica Modelo Ltda", prazo: 28 },
  "000004": { nome: "Equipamentos Médicos Exemplo Ltda", prazo: 45 },
  "000005": { nome: "Suturas e Materiais Fictícios Ltda", prazo: 30 },
  // Credores da folha (RH): não vendem material, não entram em compra nem em manutenção
  "000006": { nome: "Funcionários (folha, férias e rescisões)", prazo: 0, compras: false },
  "000007": { nome: "Recolhimento do FGTS", prazo: 0, compras: false },
  "000008": { nome: "Recolhimento do INSS (previdência)", prazo: 0, compras: false },
  "000009": { nome: "Recolhimento do IRRF (Receita)", prazo: 0, compras: false }
};

export function semente(E) {
  E.filiais = structuredClone(FILIAIS);
  E.produtos = structuredClone(PRODUTOS);
  E.ccs = structuredClone(CCS);
  E.kits = structuredClone(KITS);
  E.fornecedores = structuredClone(FORNECEDORES);
}

// ---------- Funções comuns (outros domínios importam daqui) ----------

// Código vindo do pedido (produto, kit, fornecedor, unidade): só vale se for chave PRÓPRIA do cadastro.
// Sem isso "constructor", "toString" ou "__proto__" achariam coisas do Object.prototype.
export const existe = (colecao, cod) => typeof cod === "string" && !!colecao && Object.hasOwn(colecao, cod);

// Fornecedor de compras e serviços (os credores da folha ficam de fora)
export const fornecedorCompras = (E, cod) => existe(E.fornecedores, cod) && E.fornecedores[cod].compras !== false;

export const produto = (E, cod) => (existe(E.produtos, cod) ? E.produtos[cod] : undefined);
export const descCC = (E, filial, cod) => (existe(E.ccs[filial], cod) ? E.ccs[filial][cod].desc : "");

// U_HMVLDCC: o centro de custo pode receber lançamento NESTA unidade?
// Mensagens sem acento, iguais às do fonte ADVPL.
export function validaCC(E, filial, cod) {
  if (!cod) return "Informe o centro de custo do setor.";
  const c = existe(E.ccs[filial], cod) && E.ccs[filial][cod];
  if (!c) return `Centro de custo ${semAcento(cod)} nao existe.`; // o código veio do pedido: sem acento na mensagem
  if (c.classe !== "2") return `Centro de custo ${cod} eh sintetico (agrupador). Use um centro de custo analitico.`;
  if (c.bloq) return `Centro de custo ${cod} esta bloqueado.`;
  return "";
}

// SE2: título a pagar (o recebimento de nota gera; o financeiro baixa)
export function criarTituloPagar(E, { filial, fornecedor, valor, emissao, vencimento, historico, origem }) {
  const t = { filial, numero: proximo(E, "SE2", 9), fornecedor, emissao, vencimento, valor: arred(valor),
              saldo: arred(valor), historico, origem, baixas: [] };
  E.se2.push(t);
  return t;
}

// SE1: título a receber (a alta da internação gera a conta do paciente; o financeiro recebe)
export function criarTituloReceber(E, { filial, cliente, valor, emissao, vencimento, historico, origem, prontuario = "" }) {
  const t = { filial, numero: proximo(E, "SE1", 9), cliente, emissao, vencimento, valor: arred(valor),
              saldo: arred(valor), historico, origem, prontuario, baixas: [] };
  E.se1.push(t);
  return t;
}

export const rotas = [
  {
    rota: "GET /api/hm/v1/cadastros",
    descricao: "Unidades, produtos, centros de custo, kits, fornecedores e perfis (para as telas)",
    fn: ({ E }) => ok({
      filiais: E.filiais, produtos: E.produtos, ccs: E.ccs, kits: E.kits,
      fornecedores: E.fornecedores, papeis: PAPEIS
    })
  },
  {
    rota: "GET /api/hm/v1/rotas",
    descricao: "Catalogo da API: todas as rotas, quem pode chamar e o que fazem",
    fn: ({ catalogo }) => ok({ rotas: catalogo() })
  }
];
