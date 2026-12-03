# Decisões de projeto

Cada decisão tem a escolha, o porquê e a alternativa que eu descartei. É o material para responder "por que você fez assim?".

## 1. Padrão primeiro, customização só no que falta

| Necessidade | O que usei | Por quê |
|---|---|---|
| Baixar estoque | Rotina padrão **MATA241** via `MsExecAuto` | Ela atualiza SB2, SB8 e custo, e roda os pontos de entrada do cliente. Gravar a SD3 na mão deixaria o estoque inconsistente |
| Centro de custo | Tabela padrão **CTT** | O setor já existe na contabilidade; criar outro cadastro duplicaria |
| Lote e validade | Tabela padrão **SB8** e `B1_RASTRO` | O padrão já controla lote; eu só escolho qual lote sai (FEFO) |
| Ponto de pedido | Campo padrão **B1_EMIN** (ou BZ_EMIN) | O job usa o que o hospital já cadastra |
| Kit cirúrgico | Tabelas **ZZ1/ZZ2** (família Z, do cliente) | Não há no padrão um cadastro de "receita de materiais por procedimento" para estoque |

## 2. Kit em tabela Z, e não como estrutura de produto (SG1)

- **Escolha:** ZZ1 (capa) e ZZ2 (itens).
- **Alternativa descartada:** cadastrar o kit como produto com estrutura (SG1).
- **Por quê:** a SG1 é a estrutura de **produção**. Usá-la faria o kit entrar em cálculos de produção e de necessidade de materiais, sem que o hospital fabrique kits. Com tabela Z, nada do padrão muda de comportamento.

## 3. Movimento interno (SD3) direto, e não solicitação ao armazém

- **Escolha:** a requisição de kit gera direto o movimento interno (MATA241, tabela SD3).
- **Alternativa:** o fluxo de **solicitação ao armazém** (o setor pede e o almoxarifado atende depois). `TODO: confirmar no TDN` as rotinas e tabelas desse fluxo antes de citar nomes.
- **Por quê:** no projeto, o kit sai no momento da cirurgia, já separado. Se o hospital usar solicitação ao armazém, a `U_HMRQKIT` passaria a gerar a solicitação em vez do movimento, e o resto (validação, FEFO, ZZ3) continuaria igual. É a primeira pergunta que eu faria ao time.

## 4. Nenhum campo novo em tabela padrão

- **Escolha:** a ZZ3 aponta para a SD3 pelo documento (`ZZ3_DOC = D3_DOC`).
- **Alternativa:** criar `D3_XKIT` e `D3_XCIRURG` na SD3.
- **Por quê:** tabela padrão intocada facilita atualização de release e não mexe numa tabela muito movimentada. O custo é um JOIN a mais no relatório, se precisar.

## 5. Uma regra só para tela e API

- **Escolha:** a regra está em `U_HMRQKIT`, sem tela, devolvendo `{lOk, cNum, cDoc, cMsg}`. Regras comuns (centro de custo, lotes) ficam em `HMESTLIB.prw`.
- **Por quê:** a mesma requisição pode chegar pela tela ou por outro sistema. As duas portas recebem as mesmas validações. Se a regra muda, muda em um lugar.

## 6. Escolha explícita de lote (FEFO)

- **Escolha:** o código escolhe os lotes (o que vence primeiro) e manda o lote em cada linha.
- **Por quê:** no hospital, saber **qual lote foi para qual cirurgia** é rastreabilidade (recolhimento de lote, investigação de evento adverso). Lote vencido nunca sai.
- **Limite assumido:** produto com sublote é recusado com mensagem clara.

## 7. Ponto de entrada que não derruba a rotina padrão

- **Escolha:** o MT241TOK só age em TM de saída, tem chave de liga/desliga (`ES_HMVLDCC`) e, se não achar as variáveis do cabeçalho, não bloqueia (registra no log).
- **Por quê:** o PE roda em **toda** requisição do hospital. Um erro técnico ali pararia o almoxarifado.

## 8. Compras: só alerta

- **Escolha:** o job **avisa** quem compra; não gera solicitação nem pedido.
- **Por quê:** compra pública segue licitação (pregão, ata de registro de preços). Gerar pedido automático não respeitaria o processo. O próximo passo natural seria abrir uma solicitação de compra com aprovação no Fluig, que a TOTVS integra ao Protheus.

## 9. Tecnologia

| Tema | Escolha | Por quê |
|---|---|---|
| Cadastro | MVC | É o padrão atual; o modelo funciona com e sem tela |
| API | REST em **TLPP** com annotations | O TDN recomenda TLPP para fontes novos |
| Job | **Schedule** (com `SchedDef`) e, como alternativa, `[OnStart]` no appserver.ini | Com Schedule, o ambiente já vem aberto e o usuário controla horário e parâmetros pela tela |
| Log | `FWLogMsg` | Substitui o `ConOut` |
| Parâmetros | SX6 com prefixo `ES_`, lidos com `SuperGetMV` e valor padrão | Muda comportamento sem recompilar |
| Encoding | Fontes só em ASCII (sem acento) | O compilador aceita apenas CP1252; sem acento, não há risco |
| App | PWA (uma página, sem framework) com um **adaptador** que troca a fonte dos dados | O mesmo app roda em demonstração (no aparelho), contra a API simulada ou contra o Protheus, sem mudar as telas |
| API simulada | Node puro, **sem dependências**, com as mesmas regras do app (`regras.js`) | Qualquer pessoa roda com `npm start`; nada para instalar e nada para atualizar |
| Qualidade | GitHub Actions: testes do app + verificador dos fontes ADVPL | Sem Protheus não dá para compilar; dá para conferir as boas práticas que se conferem lendo o texto |

## 10. Contexto público (entidade não confirmada)

O texto evita citar regime jurídico ou sistemas internos de qualquer instituição real. O que vale para qualquer hospital público com Protheus:
- compras por processo formal;
- vários sistemas convivendo (assistencial, ERP, BI), por isso a integração por API;
- rastreabilidade de lote como exigência sanitária.
