/*
 * Sobre e conexão: de onde vêm os dados (demonstração no aparelho ou API por HTTP),
 * o catálogo da API (a própria API se documenta) e o reinício da demonstração.
 */
import { esc, cabecalho, cartao, tabela, campo, botao } from "../ui.js";
import { carregar, deuCerto } from "./comum.js";

const PAPEL = { todos: "todos", gestor: "Gestão", assistencial: "Assistencial", farmacia: "Farmácia", suprimentos: "Suprimentos", financeiro: "Financeiro", academico: "Acadêmico", rh: "RH" };
const TEMA = [["auto", "Igual ao aparelho"], ["claro", "Claro"], ["escuro", "Escuro"]];

export async function render(el, app) {
  const c = app.conexao;
  el.innerHTML = cabecalho("Sobre e conexão", "Projeto de estudo: um complexo <b>fictício</b> com três hospitais e uma faculdade de saúde. Nomes, dados e números são inventados.") +
    `<div class="grade">` +
    cartao(`<form id="f-con">
      <fieldset style="border:0;padding:0;margin:0"><legend class="sr">Fonte dos dados</legend>
      <label class="check"><input type="radio" name="modo" value="demo"${c.modo !== "api" ? " checked" : ""}> Demonstração neste aparelho</label>
      <p class="mut">As regras rodam no próprio app (o mesmo código da API simulada), com dados guardados só aqui.</p>
      <label class="check"><input type="radio" name="modo" value="api"${c.modo === "api" ? " checked" : ""}> API por HTTP</label>
      <p class="mut">O app chama a API: a simulada do projeto (<code>npm start</code>) ou um Protheus com o mesmo contrato.</p></fieldset>
      ${campo({ id: "base", rotulo: "Endereço da API", valor: c.base, placeholder: "vazio = este mesmo endereço", ajuda: "Ex.: http://localhost:8080. O header tenantId vai como 01,<unidade>." })}
      <div class="acoes">${botao("Salvar conexão", { tipo: "submit" })}${botao("Reiniciar dados", { acao: "reiniciar", classe: "sec" })}</div></form>`,
      { titulo: "Conexão" }) +
    cartao(`<form id="f-tema"><fieldset style="border:0;padding:0;margin:0"><legend class="sr">Tema</legend>` +
      TEMA.map(([v, r]) => `<label class="check"><input type="radio" name="tema" value="${v}"${app.tema === v ? " checked" : ""}> ${r}</label>`).join("") +
      `</fieldset><p class="mut">Fica guardado só neste aparelho.</p></form>`, { titulo: "Aparência" }) +
    cartao(`<p>Um sistema para o complexo inteiro: <b>assistencial</b> (pacientes, leitos, centro cirúrgico, farmácia), <b>suprimentos</b> (estoque, compras, recebimento), ` +
      `<b>administrativo</b> (financeiro, custos, patrimônio) e <b>acadêmico</b> (ensino, estágios, pesquisa).</p>` +
      `<p>Cada unidade é uma <b>filial</b>, como no Protheus: produtos e fornecedores são compartilhados; centros de custo, estoque e financeiro são de cada unidade.</p>` +
      `<p>Troque a <b>unidade</b> e o <b>perfil</b> no alto da tela para ver o sistema como cada área vê. O perfil é simulado: num Protheus, ele viria do login.</p>` +
      `<p class="mut">Código: <a href="https://github.com/dekao-oficial/hospital-modelo" rel="noopener">github.com/dekao-oficial/hospital-modelo</a></p>`, { titulo: "O que é" }) +
    `</div><div id="r-cat"></div>`;

  el.querySelector("#f-tema").addEventListener("change", e => app.definirTema(e.target.value));
  const f = el.querySelector("#f-con");
  f.addEventListener("submit", async e => {
    e.preventDefault();
    const modo = f.modo.value;
    await app.definirConexao({ modo, base: f.base.value.trim() });
    // definirConexao recarrega os cadastros: sem eles, a API não respondeu (a tela já mostra o erro)
    if (!app.cad) app.toast("A API não respondeu. Confira o endereço.", "critico");
    else app.toast(modo === "api" ? "Conectado à API" : "Modo demonstração");
  });
  f.querySelector("[data-acao=reiniciar]").addEventListener("click", async () => {
    if (!await app.confirmar("Voltar todos os dados ao início?\nRequisições, internações, pedidos e lançamentos feitos aqui serão apagados.", { ok: "Reiniciar", perigo: true })) return;
    const r = await app.reiniciarDemo();
    if (deuCerto(r)) { await app.recarregarCadastros(); app.toast("Dados reiniciados"); app.navegar("#/painel"); }
    else app.toast((r.corpo && r.corpo.erro) || "Não foi possível reiniciar", "critico");
  });

  const alvo = el.querySelector("#r-cat");
  await carregar(alvo, app, "/api/hm/v1/rotas", d => {
    alvo.innerHTML = cartao(`<p class="mut">${d.rotas.length} rotas. Todas recebem o header <code>tenantId</code> (empresa,filial). Gravação que falha é desfeita inteira; gravação que dá certo vai para a auditoria.</p>` +
      tabela({ colunas: [
        { rotulo: "Rota", f: r => `<b>${esc(r.metodo)}</b> <code>${esc(r.caminho)}</code><span class="mut">${esc(r.descricao)}</span>` },
        { rotulo: "Quem pode", f: r => esc(r.papeis.map(p => PAPEL[p] || p).join(", ")) }], linhas: d.rotas }),
      { titulo: "Catálogo da API" });
  });
}
