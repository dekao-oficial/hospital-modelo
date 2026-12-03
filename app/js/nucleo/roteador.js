/*
 * Roteador da API: o MESMO código atende o app no modo demonstração (no navegador)
 * e a API simulada (no Node). Cada domínio declara as suas rotas:
 *
 *   { rota: "POST /api/hm/v1/requisicoes", papeis: ["assistencial"], descricao: "...", fn: ctx => ({status, corpo}) }
 *
 * O roteador cuida do que é comum a todas:
 *   - 404 rota desconhecida, 405 método errado, 403 perfil sem permissão, 400 unidade inexistente;
 *   - "transação": numa gravação, se a função devolver erro (ou estourar), o estado volta
 *     a ser o de antes. É o mesmo papel do Begin Transaction + DisarmTransaction do ADVPL;
 *   - auditoria: toda gravação que deu certo fica registrada (quem, onde, o quê).
 */
import { registrar, semAcento } from "./util.js";

export const PAPEIS = {
  gestor: "Gestão (acesso total)",
  assistencial: "Assistencial (enfermagem e médicos)",
  farmacia: "Farmácia e almoxarifado",
  suprimentos: "Compras e suprimentos",
  financeiro: "Financeiro e custos",
  academico: "Ensino e pesquisa",
  rh: "Pessoas (RH e departamento pessoal)"
};

const LIMITE_AUDITORIA = 300;

export function criarRoteador(dominios) {
  const rotas = [];
  for (const d of dominios) {
    for (const r of d.rotas || []) {
      const [metodo, caminho] = r.rota.split(" ");
      const nomes = [];
      const re = new RegExp("^" + caminho.replace(/:(\w+)/g, (_, n) => { nomes.push(n); return "([^/]+)"; }) + "$");
      rotas.push({ metodo, caminho, re, nomes, papeis: r.papeis || null, fn: r.fn, descricao: r.descricao || "", dominio: d.id });
    }
  }

  /**
   * @param E      estado (as "tabelas")
   * @param pedido {metodo, url, corpo, papel, filial, hoje, agora}
   * @return {status, corpo}
   */
  function despachar(E, { metodo, url, corpo, papel = "gestor", filial = "01", hoje, agora }) {
    const u = new URL(url, "http://hm.local");
    const daRota = rotas.filter(r => r.re.test(u.pathname));
    if (!daRota.length) return { status: 404, corpo: { erro: "Rota nao encontrada." } };
    const r = daRota.find(x => x.metodo === metodo);
    if (!r) return { status: 405, corpo: { erro: `Metodo ${metodo} nao permitido nesta rota.` } };
    // Object.hasOwn: "constructor", "__proto__" e "toString" não são perfil nem unidade (vêm do header)
    if (!Object.hasOwn(PAPEIS, papel)) return { status: 403, corpo: { erro: `Perfil ${papel} nao existe.` } };
    if (r.papeis && papel !== "gestor" && !r.papeis.includes(papel))
      return { status: 403, corpo: { erro: `O perfil ${semAcento(PAPEIS[papel])} nao tem permissao para esta operacao.` } };
    if (!Object.hasOwn(E.filiais, filial)) return { status: 400, corpo: { erro: `Unidade ${filial} nao existe.` } };

    const achado = u.pathname.match(r.re);
    let params;
    try { params = Object.fromEntries(r.nomes.map((n, i) => [n, decodeURIComponent(achado[i + 1])])); }
    catch { return { status: 400, corpo: { erro: "Parametro da rota mal formado (codificacao %XX invalida)." } }; }
    // dominios vai no ctx para o painel juntar alertas e indicadores de todos, sem importar um por um
    const ctx = { E, hoje, agora, filial, papel, params, corpo, query: Object.fromEntries(u.searchParams),
                  registro: "", anonimo: false, catalogo, dominios };

    const executar = () => {
      try { return r.fn(ctx); }
      catch (e) { return { status: 500, corpo: { erro: "Erro interno: " + (e && e.message ? e.message : String(e)) } }; }
    };
    if (metodo === "GET") return executar();

    // Gravação: guarda uma cópia para desfazer (Begin Transaction ... DisarmTransaction)
    const antes = structuredClone(E);
    const resp = executar();
    if (resp.status >= 400) {
      for (const k of Object.keys(E)) delete E[k];
      Object.assign(E, antes);
      return resp;
    }
    registrar(E.auditoria, {
      // anonimo: a rota pede para não guardar quem gravou (notificação anônima ao NSP: cultura não punitiva)
      quando: agora, papel: ctx.anonimo ? "-" : papel, filial, rota: `${metodo} ${u.pathname}`, status: resp.status,
      resumo: ctx.registro || r.descricao
    }, LIMITE_AUDITORIA);
    return resp;
  }

  // Catálogo da API: a própria API se documenta (GET /api/hm/v1/rotas)
  const catalogo = () => rotas.map(({ metodo, caminho, papeis, descricao, dominio }) =>
    ({ metodo, caminho, papeis: papeis || ["todos"], descricao, dominio }));

  return { despachar, catalogo };
}
