/*
 * Registro dos domínios: a ordem é a ordem das sementes (quem depende de quem).
 * Para acrescentar um domínio: criar o arquivo com id, rotas, semente, alertas e indicadores, e incluir aqui.
 */
import * as cadastros from "./cadastros.js";
import * as estoque from "./estoque.js";
import * as assistencial from "./assistencial.js";
import * as cirurgia from "./cirurgia.js";
import * as suprimentos from "./suprimentos.js";
import * as financeiro from "./financeiro.js";
import * as patrimonio from "./patrimonio.js";
import * as academico from "./academico.js";
import * as rh from "./rh.js";
import * as agenda from "./agenda.js";
import * as qualidade from "./qualidade.js";
import * as contabil from "./contabil.js";
import * as painel from "./painel.js";

export const DOMINIOS = [cadastros, estoque, academico, assistencial, cirurgia, suprimentos, financeiro, patrimonio, rh, agenda, qualidade, contabil, painel];
