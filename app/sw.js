/*
 * Service worker do app: guarda a "casca" (HTML, regras, ícones) para abrir sem internet.
 * Chamadas à API e o config.json vão SEMPRE para a rede: dado de estoque não pode vir de cache.
 * Ao mudar qualquer arquivo da casca, suba a versão abaixo para o celular baixar de novo.
 */
const VERSAO = "hm-estoque-v2";
const CASCA = ["./", "index.html", "regras.js", "manifest.webmanifest", "icons/icon.svg", "icons/icon-192.png", "icons/icon-512.png"];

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
