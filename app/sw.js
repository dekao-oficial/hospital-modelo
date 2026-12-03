/*
 * Service worker do app: guarda a "casca" (HTML, CSS, módulos JS, ícones) para abrir sem internet.
 * Chamadas à API, /demo/ e o config.json vão SEMPRE para a rede: dado do hospital não pode vir de cache.
 * A lista CASCA é gerada por "npm run casca" (ferramentas/lista-casca.js); um teste confere se está em dia.
 * Ao mudar qualquer arquivo da casca, suba a VERSAO para o celular baixar de novo.
 */
const VERSAO = "hm-complexo-v3";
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
  "js/demo.js",
  "js/dominios/academico.js",
  "js/dominios/assistencial.js",
  "js/dominios/cadastros.js",
  "js/dominios/cirurgia.js",
  "js/dominios/estoque.js",
  "js/dominios/financeiro.js",
  "js/dominios/painel.js",
  "js/dominios/patrimonio.js",
  "js/dominios/registro.js",
  "js/dominios/suprimentos.js",
  "js/icones.js",
  "js/nucleo/datas.js",
  "js/nucleo/estado.js",
  "js/nucleo/roteador.js",
  "js/nucleo/util.js",
  "js/telas/alertas.js",
  "js/telas/auditoria.js",
  "js/telas/cirurgias.js",
  "js/telas/compras.js",
  "js/telas/comum.js",
  "js/telas/custos.js",
  "js/telas/ensino.js",
  "js/telas/estoque.js",
  "js/telas/farmacia.js",
  "js/telas/financeiro.js",
  "js/telas/leitos.js",
  "js/telas/pacientes.js",
  "js/telas/painel.js",
  "js/telas/patrimonio.js",
  "js/telas/pesquisa.js",
  "js/telas/recebimento.js",
  "js/telas/registro.js",
  "js/telas/sobre.js",
  "js/ui.js"
];
// CASCA:FIM

self.addEventListener("install", evento => {
  evento.waitUntil(caches.open(VERSAO).then(c => c.addAll(CASCA)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", evento => {
  evento.waitUntil(
    caches.keys()
      .then(nomes => Promise.all(nomes.filter(n => n !== VERSAO).map(n => caches.delete(n))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", evento => {
  const url = new URL(evento.request.url);
  const mesmaOrigem = url.origin === self.location.origin;
  const dinamico = url.pathname.includes("/api/") || url.pathname.includes("/demo/") || url.pathname.endsWith("config.json");
  if (evento.request.method !== "GET" || !mesmaOrigem || dinamico) return; // rede, sem cache

  // Casca: responde do cache e atualiza em segundo plano (stale-while-revalidate)
  evento.respondWith(
    caches.open(VERSAO).then(cache =>
      cache.match(evento.request).then(guardado => {
        const daRede = fetch(evento.request)
          .then(resp => { if (resp.ok) cache.put(evento.request, resp.clone()); return resp; })
          .catch(() => guardado);
        return guardado || daRede;
      })
    )
  );
});
