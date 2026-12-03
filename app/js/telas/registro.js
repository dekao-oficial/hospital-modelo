/*
 * Telas do sistema. Cada tela é um módulo carregado só quando aberto (import dinâmico):
 * o celular baixa o que usa. papeis = quem vê no menu (null = todos; o perfil Gestão vê tudo).
 * A API confere a permissão de novo: esconder do menu é conforto, não segurança.
 */
export const GRUPOS = ["Início", "Assistencial", "Suprimentos", "Administrativo", "Acadêmico", "Sistema"];

export const TELAS = [
  { id: "painel", titulo: "Painel", grupo: "Início", icone: "painel", papeis: null, carregar: () => import("./painel.js") },
  { id: "pacientes", titulo: "Pacientes", grupo: "Assistencial", icone: "paciente", papeis: ["assistencial", "farmacia", "financeiro"], carregar: () => import("./pacientes.js") },
  { id: "leitos", titulo: "Leitos e internação", grupo: "Assistencial", icone: "leito", papeis: ["assistencial", "financeiro"], carregar: () => import("./leitos.js") },
  { id: "cirurgias", titulo: "Centro cirúrgico", grupo: "Assistencial", icone: "bisturi", papeis: ["assistencial", "farmacia"], carregar: () => import("./cirurgias.js") },
  { id: "farmacia", titulo: "Farmácia", grupo: "Assistencial", icone: "pilula", papeis: ["assistencial", "farmacia"], carregar: () => import("./farmacia.js") },
  { id: "estoque", titulo: "Estoque", grupo: "Suprimentos", icone: "caixa", papeis: ["assistencial", "farmacia", "suprimentos", "academico"], carregar: () => import("./estoque.js") },
  { id: "compras", titulo: "Compras", grupo: "Suprimentos", icone: "carrinho", papeis: ["suprimentos", "farmacia", "assistencial", "financeiro", "academico"], carregar: () => import("./compras.js") },
  { id: "recebimento", titulo: "Recebimento", grupo: "Suprimentos", icone: "caminhao", papeis: ["suprimentos", "farmacia"], carregar: () => import("./recebimento.js") },
  { id: "financeiro", titulo: "Financeiro", grupo: "Administrativo", icone: "moeda", papeis: ["financeiro"], carregar: () => import("./financeiro.js") },
  { id: "custos", titulo: "Custos", grupo: "Administrativo", icone: "grafico", papeis: ["financeiro", "suprimentos"], carregar: () => import("./custos.js") },
  { id: "patrimonio", titulo: "Patrimônio", grupo: "Administrativo", icone: "equipamento", papeis: ["financeiro", "suprimentos", "assistencial"], carregar: () => import("./patrimonio.js") },
  { id: "ensino", titulo: "Ensino", grupo: "Acadêmico", icone: "capelo", papeis: ["academico"], carregar: () => import("./ensino.js") },
  { id: "pesquisa", titulo: "Pesquisa", grupo: "Acadêmico", icone: "lupa", papeis: ["academico", "financeiro"], carregar: () => import("./pesquisa.js") },
  { id: "alertas", titulo: "Alertas", grupo: "Sistema", icone: "alerta", papeis: null, carregar: () => import("./alertas.js") },
  { id: "auditoria", titulo: "Auditoria", grupo: "Sistema", icone: "olho", papeis: ["financeiro"], carregar: () => import("./auditoria.js") },
  { id: "sobre", titulo: "Sobre e conexão", grupo: "Sistema", icone: "info", papeis: null, carregar: () => import("./sobre.js") }
];
