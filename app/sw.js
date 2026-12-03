/*
 * Service worker do app: guarda a "casca" (HTML, CSS, módulos JS, ícones) para abrir sem internet.
 * Estratégia: rede primeiro, cache se estiver sem internet (o app muda muito; versão velha confunde).
 * Chamadas à API, /demo/ e o config.json vão SEMPRE para a rede: dado do hospital não pode vir de cache.
 * A lista CASCA é gerada por "npm run casca" (ferramentas/lista-casca.js); um teste confere se está em dia.
 * Ao mudar qualquer arquivo da casca, suba a VERSAO para o celular baixar de novo.
 */
const VERSAO = "hm-complexo-v8";
// CASCA:INICIO
const CASCA = [
  "./",
  "index.html",
  "manifest.webmanifest",
  "css/app.css",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "icons/icon.svg",
  "js/app.js",
  "js/busca.js",
  "js/demo.js",
  "js/dominios/academico.js",
  "js/dominios/agenda.js",
  "js/dominios/assistencial.js",
  "js/dominios/cadastros.js",
  "js/dominios/cirurgia.js",
  "js/dominios/contabil.js",
  "js/dominios/estoque.js",
  "js/dominios/financeiro.js",
  "js/dominios/painel.js",
  "js/dominios/patrimonio.js",
  "js/dominios/qualidade.js",
  "js/dominios/registro.js",
  "js/dominios/rh.js",
  "js/dominios/suprimentos.js",
  "js/icones.js",
  "js/nucleo/datas.js",
  "js/nucleo/estado.js",
  "js/nucleo/roteador.js",
  "js/nucleo/util.js",
  "js/telas/agenda.js",
  "js/telas/alertas.js",
  "js/telas/auditoria.js",
  "js/telas/cirurgias.js",
  "js/telas/compras.js",
  "js/telas/comum.js",
  "js/telas/contabil.js",
  "js/telas/custos.js",
  "js/telas/ensino.js",
  "js/telas/escala.js",
  "js/telas/estoque.js",
  "js/telas/farmacia.js",
  "js/telas/financeiro.js",
  "js/telas/folha.js",
  "js/telas/leitos.js",
  "js/telas/pacientes.js",
  "js/telas/painel.js",
  "js/telas/patrimonio.js",
  "js/telas/pesquisa.js",
  "js/telas/qualidade.js",
  "js/telas/recebimento.js",
  "js/telas/registro.js",
  "js/telas/rh.js",
  "js/telas/sobre.js",
  "js/ui.js"
];
// CASCA:FIM

// cache: "reload" e "no-cache": nunca aceitar do cache HTTP do navegador uma cópia velha (o GitHub Pages manda
// guardar por 10 minutos); sem isso a versão nova poderia nascer com arquivos da versão anterior.
self.addEventListener("install", evento => {
  evento.waitUntil(caches.open(VERSAO)
    .then(c => c.addAll(CASCA.map(a => new Request(a, { cache: "reload" }))))
    .then(() => self.skipWaiting()));
});

// Versão nova assumindo no lugar de uma antiga: recarrega as janelas abertas. A página aberta já tem os módulos
// da versão antiga na memória; a próxima tela (import() sob demanda) viria da nova e as duas não se misturam.
// Na primeira instalação não havia versão antiga: não recarrega.
// O recarregar fica FORA do waitUntil: a navegação passa por este service worker, que só atende depois de ativo;
// esperar por ela dentro da ativação seria um esperando o outro para sempre.
self.addEventListener("activate", evento => {
  const pronto = caches.keys().then(nomes => {
    const antigas = nomes.filter(n => n !== VERSAO);
    return Promise.all(antigas.map(n => caches.delete(n))).then(() => self.clients.claim()).then(() => antigas.length > 0);
  });
  evento.waitUntil(pronto);
  pronto.then(atualizou => atualizou && self.clients.matchAll({ type: "window" }))
    .then(janelas => (janelas || []).forEach(j => j.navigate(j.url).catch(() => null)));
});

self.addEventListener("fetch", evento => {
  const url = new URL(evento.request.url);
  const mesmaOrigem = url.origin === self.location.origin;
  const dinamico = url.pathname.includes("/api/") || url.pathname.includes("/demo/") || url.pathname.endsWith("config.json");
  if (evento.request.method !== "GET" || !mesmaOrigem || dinamico) return; // rede, sem cache

  // Casca: rede primeiro (com internet, sempre a versão nova, sem misturar módulos de versões diferentes);
  // sem internet, o que está guardado. A cópia guardada é renovada a cada resposta boa da rede.
  evento.respondWith(
    caches.open(VERSAO).then(cache =>
      fetch(evento.request.mode === "navigate" ? new Request(evento.request.url, { cache: "no-cache" })
                                               : new Request(evento.request, { cache: "no-cache" }))
        .then(resp => { if (resp.ok) cache.put(evento.request, resp.clone()); return resp; })
        .catch(() => cache.match(evento.request).then(guardado => guardado ||
          (evento.request.mode === "navigate" ? cache.match("index.html") : Response.error())))
    )
  );
});
