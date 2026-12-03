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

## Prioridade média: afeta o resultado, não a gravação

| # | Onde | Suposição | Se estiver errada | Como eu confirmaria |
|---|---|---|---|---|
| 5 | `HMESTLIB.prw` (HMLOTES) | Disponível do lote = `B8_SALDO - B8_EMPENHO` | O FEFO oferece quantidade que já está comprometida (a MATA241 recusaria) | Conferir com a consulta de saldo por lote do padrão; avaliar `B8_QEMPPRE` e `B8_QACLASS` |
| 6 | `HMEST004.prw` | Saldo para o ponto de pedido = soma de `B2_QATU` | O alerta dispara cedo ou tarde demais | Comparar com o evento padrão de ponto de pedido do EventViewer |
| 7 | `HMEST003.prw` | Consumo = só saídas; devoluções não são descontadas | O consumo do setor aparece maior | Perguntar ao time como o hospital trata devolução ao almoxarifado |
| 8 | `HMEST001.prw` | O grid posiciona a ZZ2 em cada registro ao carregar o campo virtual | A descrição aparece errada ao alterar um kit | Abrir um kit com vários itens em alteração |

## Prioridade baixa: configuração

| # | Onde | Suposição | Como eu confirmaria |
|---|---|---|---|
| 9 | `HMEST004.prw` | `SchedDef` aceita grupo de perguntas vazio | Cadastrar o job no Schedule de homologação |
| 10 | `HMEST004.prw` | Forma de passar empresa e filial ao job do `[OnStart]` | Documentação do appserver.ini da versão do cliente |
| 11 | `HMEST004.prw` | SSL/TLS do servidor de e-mail | Parâmetros de e-mail já usados pelo hospital |
| 12 | `HMESTAPI.tlpp` | Autenticação do REST e uso do retorno da função anotada | Configuração do REST do ambiente |

## O que já foi confirmado de forma indireta

- **Variáveis do cabeçalho da MATA241 no PE** (`cTM`, `cCC`): um log de MsExecAuto da MATA241 no TDN mostra esses nomes, e o exemplo do PE MTA241PCO altera `cTm`. Mesmo assim, o PE testa com `Type()` e não bloqueia se não achar.
- **`TamSX3`, `Pergunte` e `CRLF`**: sem página própria; confirmados pelo uso em exemplos oficiais.

## Como falar disso na entrevista

> "Deixei marcado tudo que eu não consegui confirmar, em ordem do que quebra primeiro. Num ambiente, eu começaria pelos quatro primeiros, que afetam a gravação, com uma requisição de teste em homologação."
