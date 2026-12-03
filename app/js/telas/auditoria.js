// Auditoria: quem gravou o quê, quando e em qual unidade (o roteador registra toda gravação que deu certo).
import { esc, brDH, tabela, chip } from "../ui.js";
import { montarAbas, carregar } from "./comum.js";

const PAPEL = { gestor: "Gestão", assistencial: "Assistencial", farmacia: "Farmácia", suprimentos: "Suprimentos", financeiro: "Financeiro", academico: "Acadêmico" };

export async function render(el, app, sub) {
  const { ativa, corpo } = montarAbas(el, app, { id: "auditoria", titulo: "Auditoria", sub,
    lead: "Toda gravação que deu certo fica registrada: quando, quem (perfil), onde (unidade) e o quê. Gravação recusada não entra: foi desfeita.",
    abas: [{ id: "unidade", rotulo: "Esta unidade" }, { id: "complexo", rotulo: "Complexo inteiro" }] });
  await carregar(corpo, app, `/api/hm/v1/auditoria?escopo=${ativa}`, d => {
    corpo.innerHTML = tabela({ vazio: "Nenhuma gravação ainda. Faça uma requisição ou um lançamento e volte aqui.", legenda: `${d.registros.length} registro(s), do mais recente para o mais antigo`, colunas: [
      { rotulo: "Quando", f: a => brDH(a.quando) },
      { rotulo: "Perfil", f: a => esc(PAPEL[a.papel] || a.papel) },
      { rotulo: "Unidade", f: a => esc(app.cad.filiais[a.filial] ? app.cad.filiais[a.filial].sigla : a.filial) },
      { rotulo: "O quê", f: a => `${esc(a.resumo)}<span class="mut">${esc(a.rota)} ${chip(String(a.status), "ok")}</span>` }], linhas: d.registros });
  });
}
