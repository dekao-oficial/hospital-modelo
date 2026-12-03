# Pendências: o que eu confirmaria primeiro num ambiente

Tudo que está marcado com `TODO: confirmar no TDN` no código, em ordem de prioridade.
O critério de prioridade é **o que quebra se a suposição estiver errada**.

## Prioridade alta: afeta a gravação

| # | Onde | Suposição | Se estiver errada | Como eu confirmaria |
|---|---|---|---|---|
| 1 | `HMEST002.prw` (HMEST02Lin) | A MATA241 preenche a validade (`D3_DTVALID`) a partir do lote informado | O movimento grava sem validade, ou a rotina recusa | Incluir uma requisição em homologação por ExecAuto e conferir a SD3 e a SB8 |
| 2 | `HMEST002.prw` e `HMESTAPI.tlpp` | `SaldoSB2()` devolve o saldo disponível com a SB2 posicionada | A conferência prévia aprova ou recusa errado (a MATA241 ainda recusaria uma falta real) | Comparar `SaldoSB2()` com a consulta de saldo padrão para o mesmo produto |
| 3 | `HMESTAPI.tlpp` | Um fonte .tlpp chama `U_HMRQKIT` de um .prw sem nada especial | O POST não compila ou não encontra a função | Compilar os dois no mesmo RPO e chamar o endpoint |
| 4 | `HMEST001.prw` | O commit padrão do MVC confirma a numeração reservada com `GetSXENum` | O código do kit pode repetir ou pular | Incluir dois kits seguidos e cancelar um terceiro |
| 5 | `HMEST002.prw` (HMEST02Grv) | A trava `HMRQKIT_DOC` basta para o `D3_DOC` não repetir | Ela só organiza as chamadas deste projeto (tela HMEST002 e API). Uma inclusão pela tela padrão MATA241 no mesmo instante ainda poderia pegar o mesmo número | Ver como a MATA241 trata documento repetido; se recusar, basta repetir a chamada |

## Prioridade média: afeta o resultado, não a gravação

| # | Onde | Suposição | Se estiver errada | Como eu confirmaria |
|---|---|---|---|---|
| 6 | `HMESTLIB.prw` (HMLOTES) | Disponível do lote = `B8_SALDO - B8_EMPENHO` | O FEFO oferece quantidade que já está comprometida (a MATA241 recusaria) | Conferir com a consulta de saldo por lote do padrão; avaliar `B8_QEMPPRE` e `B8_QACLASS` |
| 7 | `HMESTLIB.prw` (HMALEMIN) | Saldo para o ponto de pedido = soma de `B2_QATU` | O alerta dispara cedo ou tarde demais | Comparar com o evento padrão de ponto de pedido do EventViewer |
| 8 | `HMEST003.prw` | Consumo = só saídas manuais (TM 501 a 998); devoluções não são descontadas | O consumo do setor aparece maior | Perguntar ao time como o hospital trata devolução ao almoxarifado |
| 9 | `HMEST001.prw` | O grid posiciona a ZZ2 em cada registro ao carregar o campo virtual | A descrição aparece errada ao alterar um kit | Abrir um kit com vários itens em alteração |

## Prioridade baixa: configuração e desempenho

| # | Onde | Suposição | Como eu confirmaria |
|---|---|---|---|
| 10 | `HMEST004.prw` | Forma de passar empresa e filial ao job do `[OnStart]` | Documentação do appserver.ini da versão do cliente |
| 11 | `HMEST004.prw` | SSL/TLS do servidor de e-mail | Parâmetros de e-mail já usados pelo hospital |
| 12 | `HMESTAPI.tlpp` | Autenticação do REST e uso do retorno da função anotada | Configuração do REST do ambiente |
| 13 | `HMESTLIB.prw` (HMALEMIN) | Percorrer todos os produtos ativos é rápido o bastante | Medir a API de alertas com a base real; se demorar, filtrar por tipo ou grupo de produto |
| 14 | App ([06-app.md](06-app.md)) | O REST do Protheus aceita chamadas do endereço do app (CORS) em `https` | Configuração do REST do ambiente |
| 15 | App, estoque ([07-sistema-app.md](07-sistema-app.md)) | Ponto de pedido por unidade = indicadores de produto por filial, que sobrepõem o `B1_EMIN` (tabela SBZ) | TDN da SBZ e do parâmetro que liga os indicadores por filial |
| 16 | App, demais módulos ([06-app.md](06-app.md)) | Compras, nota de entrada, financeiro e ativo fixo seriam as rotinas padrão chamadas por MsExecAuto, não código novo | TDN de cada rotina (nome e versão) e das alçadas de aprovação de compras |

## Sprint 9: o que ficou sem confirmação

| # | Onde | Suposição | Como eu confirmaria |
|---|---|---|---|
| 17 | RH ([04-fontes-tdn.md](04-fontes-tdn.md)) | Letras do `RA_SITFOLH` (situação na folha): o app não usa, mas eu as citaria numa conversa | Tabela 31 do SX5 no ambiente |
| 18 | Contabilidade (`js/dominios/contabil.js`) | Códigos dos lançamentos padrão (650 nota de entrada, 666 consumo, 500/510 títulos, 520/530 baixas, 911 a 922 folha e ativo) | CT5 do ambiente: cada rotina tem os seus códigos |
| 19 | Ambulatório (`js/dominios/agenda.js`) | Tabelas e rotinas da agenda do SIGAHSP (Gestão Hospitalar) | TDN do SIGAHSP, se o hospital usar o módulo |
| 20 | RH, licença-maternidade | A Lei 15.371/2026 aparece na página da Lei 11.770 e eu não li o conteúdo | Ler a lei no planalto.gov.br antes de falar de prorrogação de licença |
| 21 | Contabilidade | Rateio do custo de equipamento por setor seria por rateio contábil (citei o CTBA270 sem conferir) | TDN: qual rotina do SIGACTB faz o rateio; e como o hospital rateia hoje |

## O que já foi confirmado de forma indireta

- **Variáveis do cabeçalho da MATA241 no PE** (`cTM`, `cCC`): um log de MsExecAuto da MATA241 no TDN mostra esses nomes, e o exemplo do PE MTA241PCO altera `cTm`. Mesmo assim, o PE testa com `Type()` e não bloqueia se não achar.
- **`TamSX3`, `Pergunte` e `CRLF`**: sem página própria; confirmados pelo uso em exemplos oficiais.
- **`SchedDef` sem perguntas** (antiga pendência): o exemplo oficial manda passar `"PARAMDEF"` no grupo de perguntas. O fonte foi corrigido para `{"P", "PARAMDEF", "", {}, ""}`.

## Como falar disso na entrevista

> "Deixei marcado tudo que eu não consegui confirmar, em ordem do que quebra primeiro. Num ambiente, eu começaria pelos cinco primeiros, que afetam a gravação, com uma requisição de teste em homologação."
