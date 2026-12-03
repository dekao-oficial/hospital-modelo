/*
 * Busca global (botão da lupa ou atalho "/"): uma caixa que pergunta a todos os módulos de uma vez
 * (GET /api/hm/v1/busca). Cada módulo já devolve só o que o perfil pode ver; aqui ainda some o resultado
 * cuja tela o perfil não abre. Carregado só na primeira vez que a busca é aberta.
 */
import { esc } from "./ui.js";
import { podeAbrir } from "./telas/comum.js";

let dlg = null;

export function abrirBusca(app) {
  if (!dlg) dlg = montar(app);
  dlg.showModal();
  const input = dlg.querySelector("input");
  input.select();
  input.focus();
  // unidade ou perfil podem ter mudado desde a última vez: refaz a busca que estava na caixa
  if (input.value.trim().length >= 2) input.dispatchEvent(new Event("input"));
}

function montar(app) {
  const d = document.createElement("dialog");
  d.className = "dialogo busca";
  d.setAttribute("aria-label", "Busca global");
  // "Fechar" visível: no celular não há tecla Esc
  d.innerHTML = `<form method="dialog" role="search"><div class="busca-topo"><label for="busca-q">Buscar nesta unidade</label>
      <button type="button" class="link" data-fechar>Fechar</button></div>
      <input id="busca-q" name="q" type="search" autocomplete="off" maxlength="60" enterkeyhint="go"
        placeholder="Funcionário, paciente, material, consulta ou conta" aria-describedby="busca-dica">
    </form>
    <div class="busca-res" aria-live="polite"></div>
    <p class="mut" id="busca-dica">Pelo menos 2 letras. Enter abre o primeiro resultado; Esc fecha.</p>`;
  document.body.append(d);
  const input = d.querySelector("input"), res = d.querySelector(".busca-res");
  let espera = null, seq = 0;
  let mostrada = null; // o texto cuja resposta está na caixa (null = nenhuma, ou a caixa está esperando)

  const buscar = async () => {
    clearTimeout(espera);
    const q = input.value.trim();
    const minha = ++seq;
    mostrada = null;
    if (q.length < 2) { res.innerHTML = ""; mostrada = q; return; }
    res.innerHTML = `<p class="carregando" role="status">Buscando…</p>`;
    const r = await app.chamar("GET", `/api/hm/v1/busca?q=${encodeURIComponent(q)}`);
    if (minha !== seq) return; // chegou depois de outra busca mais nova
    mostrada = q;
    if (r.status !== 200) { res.innerHTML = `<p class="vazio">${esc((r.corpo && r.corpo.erro) || "Não foi possível buscar.")}</p>`; return; }
    const itens = r.corpo.resultados.filter(x => podeAbrir(app, x.link));
    if (!itens.length) { res.innerHTML = `<p class="vazio">Nada encontrado em ${esc(app.unidade.nome)} para “${esc(q)}”.</p>`; return; }
    const grupos = new Map();
    for (const x of itens) { if (!grupos.has(x.tipo)) grupos.set(x.tipo, []); grupos.get(x.tipo).push(x); }
    res.innerHTML = [...grupos].map(([tipo, xs]) => `<h3>${esc(tipo)}</h3><ul>${xs.map(x =>
      `<li><a href="${esc(x.link)}"><b>${esc(x.titulo)}</b>${x.detalhe ? `<small>${esc(x.detalhe)}</small>` : ""}</a></li>`).join("")}</ul>`).join("");
  };

  input.addEventListener("input", () => { clearTimeout(espera); mostrada = null; espera = setTimeout(buscar, 200); });
  // Campo type=search: o Esc do navegador só APAGA o texto (e precisava de um segundo Esc para fechar).
  // A dica promete "Esc fecha": fecha na primeira vez (o texto fica para a próxima abertura).
  input.addEventListener("keydown", e => { if (e.key === "Escape") { e.preventDefault(); d.close(); } });
  d.querySelector("form").addEventListener("submit", async e => {
    e.preventDefault();
    const q = input.value.trim();
    // Enter logo depois de digitar: a caixa ainda mostra a busca ANTERIOR (a nova espera os 200 ms ou a resposta).
    // Busca agora e só então abre o primeiro resultado, senão abriria o item da busca velha.
    if (mostrada !== q) {
      await buscar();
      if (input.value.trim() !== q || mostrada !== q) return; // digitou de novo enquanto buscava
    }
    const a = res.querySelector("a");
    if (a && d.open) { d.close(); app.navegar(a.getAttribute("href")); }
  });
  d.querySelector("[data-fechar]").addEventListener("click", () => d.close());
  res.addEventListener("click", e => { if (e.target.closest("a")) d.close(); });
  d.addEventListener("click", e => { if (e.target === d) d.close(); }); // clique fora da caixa fecha
  return d;
}
