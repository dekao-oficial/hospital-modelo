/*
 * Telas do sistema. Cada tela é um módulo carregado só quando aberto (import dinâmico):
 * o celular baixa o que usa. papeis = quem vê no menu (null = todos; o perfil Gestão vê tudo).
 * curto = rótulo da barra inferior do celular (sem ele, a primeira palavra do título).
 * A API confere a permissão de novo: esconder do menu é conforto, não segurança.
 */
export const GRUPOS = ["Início", "Assistencial", "Suprimentos", "Pessoas", "Administrativo", "Acadêmico", "Sistema"];

export const TELAS = [
  { id: "painel", titulo: "Painel", grupo: "Início", icone: "painel", papeis: null, carregar: () => import("./painel.js") },
  { id: "pacientes", titulo: "Pacientes", grupo: "Assistencial", icone: "paciente", papeis: ["assistencial", "farmacia", "financeiro"], carregar: () => import("./pacientes.js") },
  { id: "leitos", titulo: "Leitos e internação", curto: "Leitos", grupo: "Assistencial", icone: "leito", papeis: ["assistencial", "financeiro"], carregar: () => import("./leitos.js") },
  { id: "cirurgias", titulo: "Centro cirúrgico", curto: "Cirurgias", grupo: "Assistencial", icone: "bisturi", papeis: ["assistencial", "farmacia"], carregar: () => import("./cirurgias.js") },
  { id: "farmacia", titulo: "Farmácia", grupo: "Assistencial", icone: "pilula", papeis: ["assistencial", "farmacia"], carregar: () => import("./farmacia.js") },
  { id: "agenda", titulo: "Ambulatório", curto: "Agenda", grupo: "Assistencial", icone: "calendario", papeis: ["assistencial", "financeiro"], carregar: () => import("./agenda.js") },
  { id: "qualidade", titulo: "Segurança do paciente", curto: "Qualidade", grupo: "Assistencial", icone: "escudo", papeis: null, carregar: () => import("./qualidade.js") },
  { id: "estoque", titulo: "Estoque", grupo: "Suprimentos", icone: "caixa", papeis: ["assistencial", "farmacia", "suprimentos", "academico"], carregar: () => import("./estoque.js") },
  { id: "compras", titulo: "Compras", grupo: "Suprimentos", icone: "carrinho", papeis: ["suprimentos", "farmacia", "assistencial", "financeiro", "academico"], carregar: () => import("./compras.js") },
  { id: "recebimento", titulo: "Recebimento", grupo: "Suprimentos", icone: "caminhao", papeis: ["suprimentos", "farmacia"], carregar: () => import("./recebimento.js") },
  { id: "rh", titulo: "Pessoas", grupo: "Pessoas", icone: "pessoas", papeis: ["rh", "assistencial"], carregar: () => import("./rh.js") },
  { id: "escala", titulo: "Escala de plantão", curto: "Escala", grupo: "Pessoas", icone: "relogio", papeis: ["rh", "assistencial"], carregar: () => import("./escala.js") },
  { id: "folha", titulo: "Folha de pagamento", curto: "Folha", grupo: "Pessoas", icone: "recibo", papeis: ["rh", "financeiro"], carregar: () => import("./folha.js") },
  { id: "financeiro", titulo: "Financeiro", grupo: "Administrativo", icone: "moeda", papeis: ["financeiro"], carregar: () => import("./financeiro.js") },
  { id: "contabil", titulo: "Contabilidade", curto: "Contábil", grupo: "Administrativo", icone: "balanca", papeis: ["financeiro"], carregar: () => import("./contabil.js") },
  { id: "custos", titulo: "Custos", grupo: "Administrativo", icone: "grafico", papeis: ["financeiro", "suprimentos"], carregar: () => import("./custos.js") },
  { id: "patrimonio", titulo: "Patrimônio", grupo: "Administrativo", icone: "equipamento", papeis: ["financeiro", "suprimentos", "assistencial"], carregar: () => import("./patrimonio.js") },
  { id: "ensino", titulo: "Ensino", grupo: "Acadêmico", icone: "capelo", papeis: ["academico"], carregar: () => import("./ensino.js") },
  { id: "pesquisa", titulo: "Pesquisa", grupo: "Acadêmico", icone: "lupa", papeis: ["academico", "financeiro"], carregar: () => import("./pesquisa.js") },
  { id: "alertas", titulo: "Alertas", grupo: "Sistema", icone: "alerta", papeis: null, carregar: () => import("./alertas.js") },
  { id: "auditoria", titulo: "Auditoria", grupo: "Sistema", icone: "olho", papeis: ["financeiro"], carregar: () => import("./auditoria.js") },
  { id: "sobre", titulo: "Sobre e conexão", curto: "Sobre", grupo: "Sistema", icone: "info", papeis: null, carregar: () => import("./sobre.js") }
];
