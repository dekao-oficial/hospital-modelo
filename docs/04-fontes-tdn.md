# Fontes no TDN

Cada função, rotina, tabela ou regra usada no projeto, com a página do TDN (tdn.totvs.com) que a confirmou.

**Legenda de status:**
- ✅ confirmado na página;
- 🟡 confirmado só em parte ou de forma indireta;
- ❌ não confirmado (continua como `TODO` no projeto).

---

## Parte 1: Dicionário de dados (conferido em 02/12/2026)

### Dicionário em geral

| Assunto | Status | O que a página diz | Fonte |
|---|---|---|---|
| Guia do dicionário de dados | ✅ | Página-mãe com uma filha por tabela SX | [pageId 22479484](https://tdn.totvs.com/pages/viewpage.action?pageId=22479484) |
| SX2: tabelas | ✅ | X2_CHAVE, X2_NOME, X2_MODO ("C" compartilhado / "E" exclusivo), X2_UNICO (chave primária) | [pageId 22479554](https://tdn.totvs.com/pages/viewpage.action?pageId=22479554) |
| X2_MODOEMP / X2_MODOUN / X2_MODO | ✅ | Empresa, unidade de negócio e filial, cada um C ou E | [pageId 1012507660](https://tdn.totvs.com/pages/viewpage.action?pageId=1012507660) |
| Famílias de tabelas, filial em branco, X2_UNICO em tabela Z | ✅ | "Família reservada a customizações SZ e Zxx"; filial em branco só com os 3 níveis compartilhados; X2_UNICO em tabelas customizadas a partir do 12.1.2510 | [CFGX034, pageId 312158022](https://tdn.totvs.com/pages/viewpage.action?pageId=312158022) |
| SX3: campos | ✅ | Significado de cada coluna; X3_VALID (sistema) × X3_VLDUSER (usuário); nada de Static Function no dicionário; X3_INIBRW obrigatório em campo virtual | [SX3 - Campos das tabelas](https://tdn.totvs.com/display/framework/SX3+-+Campos+das+tabelas) |
| Limites de título e descrição | ✅ | Título até 12 caracteres; descrição até 25 | [pageId 312157805](https://tdn.totvs.com/pages/viewpage.action?pageId=312157805) |
| Rótulos do SX3 no Configurador | ✅ | Inic. Padrão, Inic. Browse, Cons. Padrão, Val. Sistema, Val. Usuário... | [pageId 753647768](https://tdn.totvs.com/pages/viewpage.action?pageId=753647768) |
| X3_USADO | 🟡 | Campo codificado; ler com X3Uso() | [pageId 172299841](https://tdn.totvs.com/pages/viewpage.action?pageId=172299841) |
| SIX: índices | ✅ | Ordem 1–9 e depois A; SHOWPESQ; NICKNAME para customizações | [pageId 22479575](https://tdn.totvs.com/pages/viewpage.action?pageId=22479575) |
| SX7: gatilhos | ✅ | X7_TIPO: P = Primário, E = Estrangeiro, X = Posicionamento; origem com X3_TRIGGER = "S" | [pageId 22479611](https://tdn.totvs.com/pages/viewpage.action?pageId=22479611) |
| SXB: consultas F3 | ✅ | Estrutura; XB_ALIAS é o código da consulta | [pageId 22479685](https://tdn.totvs.com/pages/viewpage.action?pageId=22479685) |
| Consultas SB1, CTT, NNR | 🟡 | Citadas em documentos técnicos da TOTVS | [SB1](https://tdn.totvs.com/pages/viewpage.action?pageId=644944009) · [CTT](https://tdn.totvs.com/pages/viewpage.action?pageId=562956466) · [NNR](https://tdn.totvs.com/pages/viewpage.action?pageId=1098655888) |
| SXG: grupos de campos | ✅ | Agrupa campos do mesmo conceito para que mudem de tamanho juntos | [pageId 22479865](https://tdn.totvs.com/pages/viewpage.action?pageId=22479865) |

### Grupos de campos (SXG)

| Grupo | Conceito | Status | Fonte |
|---|---|---|---|
| 030 | Tamanho do produto | ✅ | [pageId 678562212](https://tdn.totvs.com/pages/viewpage.action?pageId=678562212) |
| 024 | Código do armazém | 🟡 | [DT de inclusão do almoxarifado em grupo de campo](https://tdn.totvs.com/display/PROT/4072220+DNG-2813+DT+Inclusao+do+campo+de+Almoxarifado+em+Grupo+de+Campo) |
| 004 | Centro de custo (tamanho 9) | 🟡 | Indireto, por um campo padrão de centro de custo no grupo 004 ([pageId 763233391](https://tdn.totvs.com/pages/viewpage.action?pageId=763233391)) |
| Filial | — | ❌ | `TODO` |

### Nomes

| Assunto | Status | O que a página diz | Fonte |
|---|---|---|---|
| Prefixo do campo | ✅ | Alias + "_" (na família S, o S sai); ex.: PA1_CLIENT / E1_CLIENTE | [SX3](https://tdn.totvs.com/display/framework/SX3+-+Campos+das+tabelas) |
| Campo do cliente em tabela padrão com "X" | ✅ | Recomendação de usar o prefixo "X" em customizações | [pageId 1149184664](https://tdn.totvs.com/pages/viewpage.action?pageId=1149184664) |
| Nome de função em ADVPL: 10 caracteres | ✅ | Limite de 10 para funções, variáveis e métodos | [Nomes longos (framework)](https://tdn.totvs.com/display/framework/Nomes+longos) |
| `U_` conta nos 10 | ✅ | Duas User Functions com os mesmos 8 primeiros caracteres geram "Redefinition of function" | [pageId 160104855](https://tdn.totvs.com/pages/viewpage.action?pageId=160104855) |
| TLPP: nomes de até 255 caracteres | ✅ | Só em fontes .tlpp, versão 17.3.0.0 ou superior | [Nomes longos (TLPP)](https://tdn.totvs.com/display/tec/Nomes+longos) |

### Funções

| Função | Status | O que a página diz | Fonte |
|---|---|---|---|
| `xFilial()` | ✅ | Tabela compartilhada devolve brancos; compartilhada só em parte devolve a filial preenchida em parte | [pageId 27675626](https://tdn.totvs.com/pages/viewpage.action?pageId=27675626) |
| `ExistCpo(alias, chave [, índice])` | ✅ | Chave sem a filial; .T. se existe | [pageId 24346640](https://tdn.totvs.com/pages/viewpage.action?pageId=24346640) |
| `ExistChav(alias, chave [, índice])` | ✅ | .T. se **não** existe (impede duplicidade) | [pageId 24346638](https://tdn.totvs.com/pages/viewpage.action?pageId=24346638) |
| `Positivo()` | 🟡 | Sem parâmetro, usa o campo em edição. O comportamento com zero não está documentado | [pageId 24347027](https://tdn.totvs.com/pages/viewpage.action?pageId=24347027) |
| `Vazio()` / `NaoVazio()` | ✅ | Sem argumentos | [Vazio](https://tdn.totvs.com/pages/viewpage.action?pageId=24347164) · [NaoVazio](https://tdn.totvs.com/pages/viewpage.action?pageId=24347007) |
| `Pertence()` | ✅ | Ex.: `Pertence("01234")` | [pageId 24347025](https://tdn.totvs.com/pages/viewpage.action?pageId=24347025) |
| `Posicione(cAlias, nOrdem, cSeek, cField)` | ✅ | Posiciona e devolve o campo | [Posicione](https://tdn.totvs.com/display/framework/Posicione) |
| `GetSXENum(cAlias, cCampo, ...)` | ✅ | **Não recomendado direto no inicializador padrão** | [pageId 24346933](https://tdn.totvs.com/pages/viewpage.action?pageId=24346933) |
| `ConfirmSX8()` / `RollBackSX8()` | 🟡 | Citadas pelo nome; sem página de referência própria | [pageId 22479858](https://tdn.totvs.com/pages/viewpage.action?pageId=22479858) |
| `RegistroOk()` e campo `_MSBLQL` | 🟡 | "Para validar se o campo está bloqueado... utilizar a função RegistroOk"; "cabe às rotinas" tratar. Assinatura não documentada | [Campo reservado _MSBLQL](https://tdn.totvs.com/display/framework/Campo+Reservado+_MSBLQD+e+_MSBLQL) |
| Definição do campo `_MSBLQL` | ✅ | C 1, real, `1=Sim;2=Não`, inicializador "2", `pertence("12")` | [FAT0099](https://tdn.totvs.com/display/PROT/FAT0099_MSBLQL_Bloqueio_de_Registro_Cadastro) |
| Campos Reservados no Configurador | ✅ | Botão que cria os campos reservados | [pageId 306857891](https://tdn.totvs.com/pages/viewpage.action?pageId=306857891) |
| Campo virtual com `IIf(!Inclui, Posicione(...), "")` | ✅ | Mesmo padrão em campos virtuais da própria TOTVS | [pageId 763233391](https://tdn.totvs.com/pages/viewpage.action?pageId=763233391) |
| Posicione com campo virtual no browse | ✅ | Cuidados com xFilial na pesquisa | [Posicione com campo virtual](https://tdn.totvs.com/display/framework/Posicione+com+Campo+Virtual) |

### Implantação

| Assunto | Status | O que a página diz | Fonte |
|---|---|---|---|
| Configurador > Base de Dados > Dicionário | ✅ | O caminho varia por release | [CFGX034](https://tdn.totvs.com/pages/viewpage.action?pageId=312158022) |
| Gestão de Ambientes (pacote .mzp, MPUPDATEPACK) | ✅ | A partir do 12.1.27 | [pageId 528471986](https://tdn.totvs.com/pages/viewpage.action?pageId=528471986) |
| UPDDISTR | ✅ | "Atualizador de dicionário e base de dados"; lê o sdfbra.txt da Systemload | [pageId 181965468](https://tdn.totvs.com/pages/viewpage.action?pageId=181965468) · [pageId 274329438](https://tdn.totvs.com/pages/viewpage.action?pageId=274329438) |

### Tamanhos padrão de instalação

| Campo | Tamanho | Status |
|---|---|---|
| B1_COD | 15 | 🟡 |
| B1_DESC | 30 | 🟡 |
| CTT_CUSTO | 9 | 🟡 |
| NNR_CODIGO | 2 | 🟡 |
| B1_UM | — | ❌ |
| B1_LOCPAD | — | ❌ |
| D3_DOC | — | ❌ |

Todos podem ser alterados pelo cliente via SXG.

### Ainda não confirmado (TODO)

- Grupo SXG da filial e o número oficial do grupo de centro de custo.
- Assinaturas de `RegistroOk`, `ConfirmSX8` e `RollBackSX8`.
- `Positivo()` com valor zero.
- Tamanho de D3_DOC (ZZ3_DOC precisa ser igual).
- `RetCodUsr()` (será conferida na Parte 3).
- Comportamento de `M->` e do campo virtual no grid MVC (Parte 2).

> Observação: a Central de Atendimento TOTVS bloqueou a leitura automática. As confirmações acima vêm só do TDN.

---

> Se o tdn.totvs.com limitar o acesso (erro 429), o espelho tdn.totvs.com.br tem os mesmos números de página.
>
> Em todas as tabelas abaixo, o link **p. NNN** leva a `https://tdn.totvs.com/pages/viewpage.action?pageId=NNN`.

## Sprint 2: cadastro MVC (conferido em 02/12/2026)

| Item | Status | O que a página diz | Fonte |
|---|---|---|---|
| Includes `PROTHEUS.CH` e `FWMVCDEF.CH` | ✅ | Usados nos exemplos oficiais de MVC | [p. 544183102](https://tdn.totvs.com/pages/viewpage.action?pageId=544183102) |
| `SetProperty` + `MODEL_FIELD_INIT` / `WHEN` / `VALID` | ✅ | Propriedades da estrutura do modelo; exige `FWMVCDEF.CH` | [p. 161352552](https://tdn.totvs.com/pages/viewpage.action?pageId=161352552) |
| Operações do modelo | 🟡 | 1 = visualizar, 3 = incluir, 4 = alterar, 5 = excluir; os nomes `MODEL_OPERATION_*` aparecem nos exemplos | [p. 161351194](https://tdn.totvs.com/pages/viewpage.action?pageId=161351194) |
| `FWMBrowse` (New, AddLegend, Activate) / `SetAlias`, `SetDescription` | ✅ | | [p. 62390842](https://tdn.totvs.com/pages/viewpage.action?pageId=62390842) · [p. 223920871](https://tdn.totvs.com/pages/viewpage.action?pageId=223920871) |
| `ADD OPTION` no MenuDef | ✅ | No menu: 2 visualizar, 3 incluir, 4 alterar, 5 excluir, 8 imprimir, 9 copiar | [p. 977857968](https://tdn.totvs.com/pages/viewpage.action?pageId=977857968) |
| Regras do MenuDef | ✅ | Sem condicional, sem tela, sem ler dicionário | [p. 454831708](https://tdn.totvs.com/pages/viewpage.action?pageId=454831708) |
| `FWMVCMenu` | ✅ | Devolve o menu padrão | [p. 161352610](https://tdn.totvs.com/pages/viewpage.action?pageId=161352610) |
| `FWFormStruct(nTipo, cAlias)` | ✅ | 1 = modelo, 2 = visão | [p. 161352597](https://tdn.totvs.com/pages/viewpage.action?pageId=161352597) |
| `MPFormModel():New(cID, bPre, bPost, bCommit, bCancel)` | ✅ | Com bCancel próprio, a numeração automática deixa de ser tratada (a menos que chame `FWFormCancel`). Em User Function, o ID não pode ser o nome do fonte | [p. 161352571](https://tdn.totvs.com/pages/viewpage.action?pageId=161352571) |
| `AddFields` / `AddGrid` / `SetRelation` / `SetPrimaryKey` | ✅ | Ordem dos parâmetros; exemplo com `xFilial` e `IndexKey(1)` | [p. 161351194](https://tdn.totvs.com/pages/viewpage.action?pageId=161351194) · [p. 161352571](https://tdn.totvs.com/pages/viewpage.action?pageId=161352571) |
| `SetUniqueLine` | ✅ | | [p. 161352549](https://tdn.totvs.com/pages/viewpage.action?pageId=161352549) |
| `FWLoadModel` / `FWFormView` (AddField, AddGrid, CreateHorizontalBox, SetOwnerView, AddIncrementField, EnableTitleView) | ✅ | | [p. 161352591](https://tdn.totvs.com/pages/viewpage.action?pageId=161352591) · [p. 161352538](https://tdn.totvs.com/pages/viewpage.action?pageId=161352538) |
| `RemoveField` | ✅ | | [p. 161352560](https://tdn.totvs.com/pages/viewpage.action?pageId=161352560) |
| Gatilhos no MVC | ✅ | Executam em cascata | [p. 322154273](https://tdn.totvs.com/pages/viewpage.action?pageId=322154273) |
| ALTERA/INCLUI no MVC | ✅ | Erro "variable does not exist ALTERA" corrigido com `GetOperation` | [p. 361432236](https://tdn.totvs.com/pages/viewpage.action?pageId=361432236) |
| `FWModelActive` / `FWFldGet` | ✅ | `FWModelActive` pode devolver Nil, por isso o teste | [p. 161352500](https://tdn.totvs.com/pages/viewpage.action?pageId=161352500) · [p. 161352603](https://tdn.totvs.com/pages/viewpage.action?pageId=161352603) |
| Ponto de entrada MVC | ✅ | User Function com o nome do ID do modelo; PARAMIXB = {objeto, ID do ponto, ID do formulário} | [p. 6815175](https://tdn.totvs.com/pages/viewpage.action?pageId=6815175) |
| `Help()` | ✅ | O MVC captura o Help e o transforma em erro do modelo | [p. 345541359](https://tdn.totvs.com/pages/viewpage.action?pageId=345541359) |
| Exemplo oficial mestre/detalhe (COMP021_MVC) | ✅ | Base do esqueleto do HMEST001 | [p. 605858793](https://tdn.totvs.com/pages/viewpage.action?pageId=605858793) |
| `FWFormCommit` confirmar a numeração (ConfirmSX8) | ❌ | `TODO` | |
| Grid posicionar a ZZ2 em cada registro ao carregar o campo virtual | ❌ | `TODO` (indício: `FWLoadByAlias`, parâmetro cAliasReal) | |

## Sprint 3: requisição, lote e ponto de entrada

| Item | Status | O que a página diz | Fonte |
|---|---|---|---|
| ExecAuto da MATA241 | ✅ | aCab (D3_DOC via `NextNumero("SD3",2,"D3_DOC",.T.)`, D3_TM, D3_CC, D3_EMISSAO) e itens (D3_COD, D3_UM, D3_QUANT, D3_LOCAL, D3_LOTECTL); inclusão = 3, estorno = 6; máximo de 999 itens | [p. 558243639](https://tdn.totvs.com/pages/viewpage.action?pageId=558243639) |
| `lMsErroAuto`, `lMsHelpAuto`, `lAutoErrNoFile` | ✅ | Variáveis PRIVATE | [p. 566489232](https://tdn.totvs.com/pages/viewpage.action?pageId=566489232) |
| `GetAutoGRLog` / `MostraErro` | ✅ | `GetAutoGRLog` só é alimentado com `lAutoErrNoFile := .T.`; `MostraErro` sem caminho abre tela | [p. 6815090](https://tdn.totvs.com/pages/viewpage.action?pageId=6815090) · [p. 6815088](https://tdn.totvs.com/pages/viewpage.action?pageId=6815088) |
| Tela em job | ✅ | Erro "JOB threads doesn't support remote/visual components" | [p. 641166180](https://tdn.totvs.com/pages/viewpage.action?pageId=641166180) |
| Begin/End Transaction, `DisarmTransaction`, `Break` | ✅ | Aninhamento; depois do Disarm só cabe `Break`; BeginTran/EndTran proibidas | [p. 271843449](https://tdn.totvs.com/pages/viewpage.action?pageId=271843449) |
| PEs da MATA241: `MT241TOK`, `MT241LOK`, `MT241CAB`, `MT241GRV` | ✅ | TOK: sem parâmetros, retorna lógico. LOK: PARAMIXB[1] = linha. **MT241LIN não existe** | [p. 6087747](https://tdn.totvs.com/pages/viewpage.action?pageId=6087747) · [p. 6087743](https://tdn.totvs.com/pages/viewpage.action?pageId=6087743) · [p. 6085553](https://tdn.totvs.com/pages/viewpage.action?pageId=6085553) · [p. 6087742](https://tdn.totvs.com/pages/viewpage.action?pageId=6087742) |
| `l241Auto` / `IsBlind()` | 🟡 | `l241Auto` está documentada no PE M240BROW | [p. 6087563](https://tdn.totvs.com/pages/viewpage.action?pageId=6087563) · [p. 6814878](https://tdn.totvs.com/pages/viewpage.action?pageId=6814878) |
| `ExistBlock` / `ExecBlock` | ✅ | | [p. 6814882](https://tdn.totvs.com/pages/viewpage.action?pageId=6814882) · [p. 6814883](https://tdn.totvs.com/pages/viewpage.action?pageId=6814883) |
| SF5: faixas de TM | ✅ | 0 a 500 entrada (D devolução, P produção); 501 a 998 saída (R requisição) | [p. 436278257](https://tdn.totvs.com/pages/viewpage.action?pageId=436278257) |
| SB8 (campos), B1_RASTRO, MV_RASTRO, MV_LOTVENC | ✅ | Movimento com rastro exige lote | [p. 367232994](https://tdn.totvs.com/pages/viewpage.action?pageId=367232994) |
| `SaldoSB2()` | ❌ | `TODO`: página da função não encontrada (a p. 284351960, citada antes, é de outra rotina) | |
| `RetCodUsr`, `UsrRetName`, `RecLock`, `SuperGetMV` | ✅ | | [p. 6814860](https://tdn.totvs.com/pages/viewpage.action?pageId=6814860) · [p. 6814861](https://tdn.totvs.com/pages/viewpage.action?pageId=6814861) · [p. 24347041](https://tdn.totvs.com/pages/viewpage.action?pageId=24347041) · [p. 24347112](https://tdn.totvs.com/pages/viewpage.action?pageId=24347112) |
| CTT_CLASSE / CTT_BLOQ | ✅ | Classe 1 = sintético, 2 = analítico; bloqueio 1 = sim | [p. 682452916](https://tdn.totvs.com/pages/viewpage.action?pageId=682452916) |
| Parâmetros do cliente no SX6 | ✅ | Na customização no cliente, "o prefixo em geral segue com ES" | [p. 22479594](https://tdn.totvs.com/pages/viewpage.action?pageId=22479594) |
| Variáveis do cabeçalho da MATA241: `cDocumento`, `cTM`, `cCC`, `dA241Data` | 🟡 | Indireto: um log de MsExecAuto da MATA241 mostra o cabeçalho com esses nomes, e o exemplo do PE MTA241PCO lê e altera `cTm` sem declarar. O TDN não diz que são Private | [p. 579282222](https://tdn.totvs.com/pages/viewpage.action?pageId=579282222) · [p. 6087800](https://tdn.totvs.com/pages/viewpage.action?pageId=6087800) |
| `NextNumero(cAlias, nOrdem, cCampo, lSomar, cVar)` | ✅ | Com lSomar = .T., sempre devolve o próximo número do campo | [p. 6814928](https://tdn.totvs.com/pages/viewpage.action?pageId=6814928) |
| `TamSX3(cCampo)` | 🟡 | Sem página própria; [1] = tamanho e [2] = decimais confirmados pelo uso | [p. 6784043](https://tdn.totvs.com/pages/viewpage.action?pageId=6784043) |
| Índice 1 de CTT, SB2 e SB1 | ✅ | CTT_FILIAL+CTT_CUSTO; B2_FILIAL+B2_COD+B2_LOCAL; B1_FILIAL+B1_COD | [p. 6068550](https://tdn.totvs.com/pages/viewpage.action?pageId=6068550) · [p. 1024332005](https://tdn.totvs.com/pages/viewpage.action?pageId=1024332005) |
| `Default` | ✅ | "sempre utilizamos o comando DEFAULT" | [p. 1109023203](https://tdn.totvs.com/pages/viewpage.action?pageId=1109023203) |
| `CRLF` | 🟡 | O exemplo oficial do MT241TOK usa CRLF só com PROTHEUS.CH; em .tlpp há erro "variable does not exist CRLF" | [p. 977190885](https://tdn.totvs.com/pages/viewpage.action?pageId=977190885) · [p. 930789637](https://tdn.totvs.com/pages/viewpage.action?pageId=930789637) |
| `FWLogMsg(cSeverity, cTransactionId, cGroup, cCategory, cStep, cMsgId, cMessage, ...)` | ✅ | Obrigatórios: severidade e grupo. Severidades INFO, WARN, ERROR, FATAL, DEBUG | [p. 161352574](https://tdn.totvs.com/pages/viewpage.action?pageId=161352574) |
| B1_RASTRO, B1_MSBLQL | ✅ | Rastro: L lote, S sublote, N não. Campo MSBLQL: 1 = bloqueado | [p. 367232994](https://tdn.totvs.com/pages/viewpage.action?pageId=367232994) · [p. 243631527](https://tdn.totvs.com/pages/viewpage.action?pageId=243631527) |
| `D3_DTVALID` no ExecAuto | ❌ | `TODO`: não aparece no exemplo oficial | |
| Saldo do lote = soma dos registros da SB8 | 🟡 | A SB8 sempre grava lote e sublote; na rastreabilidade por lote, o saldo é do lote como um todo. Disponível = B8_SALDO - B8_EMPENHO | [p. 235593715](https://tdn.totvs.com/pages/viewpage.action?pageId=235593715) · [p. 367232994](https://tdn.totvs.com/pages/viewpage.action?pageId=367232994) |
| Função oficial de saldo por lote | ❌ | `TODO`: não documentada | |

## Sprint 4: relatório e API

| Item | Status | O que a página diz | Fonte |
|---|---|---|---|
| `TReport` / `TRSection` / `TRCell` / `TRFunction` / `TRBreak` | ✅ | Assinaturas e esqueleto oficial (ReportDef + PrintDialog) | [p. 417696190](https://tdn.totvs.com/pages/viewpage.action?pageId=417696190) · [p. 420551310](https://tdn.totvs.com/pages/viewpage.action?pageId=420551310) · [p. 421389113](https://tdn.totvs.com/pages/viewpage.action?pageId=421389113) · [p. 421390964](https://tdn.totvs.com/pages/viewpage.action?pageId=421390964) · [p. 421393315](https://tdn.totvs.com/pages/viewpage.action?pageId=421393315) · [p. 22480605](https://tdn.totvs.com/pages/viewpage.action?pageId=22480605) |
| `Pergunte` / SX1 | 🟡 | Sem página própria da função. "Funções relacionadas - SX1": carrega as MV_PAR e pode ou não mostrar tela. Retorno .F. ao cancelar só por exemplos. PutSX1 descontinuada | [p. 22479552](https://tdn.totvs.com/pages/viewpage.action?pageId=22479552) · [p. 1113839126](https://tdn.totvs.com/pages/viewpage.action?pageId=1113839126) |
| Embedded SQL | ✅ | `%table%`, `%xfilial%`, `%notDel%`, `%exp%`, `Column ... As Date`; **EndSql na coluna 1** | [p. 360455438](https://tdn.totvs.com/pages/viewpage.action?pageId=360455438) |
| REST em TLPP (annotations, `oRest`) | ✅ | Includes `tlpp-core.th` e `tlpp-rest.th`; @Get/@Post; getQueryRequest, getBodyRequest, setStatusCode, setResponse | [p. 553334698](https://tdn.totvs.com/pages/viewpage.action?pageId=553334698) · [p. 553333507](https://tdn.totvs.com/pages/viewpage.action?pageId=553333507) · [p. 553336167](https://tdn.totvs.com/pages/viewpage.action?pageId=553336167) |
| JSON de query e path é referência | ✅ | Não alterar | [p. 786548156](https://tdn.totvs.com/pages/viewpage.action?pageId=786548156) |
| `JsonObject` (FromJson, toJson, HasProperty) | ✅ | FromJson devolve NIL quando dá certo | [p. 274315174](https://tdn.totvs.com/pages/viewpage.action?pageId=274315174) |
| Configuração do REST e `tenantId` | 🟡 | `[HTTPREST]`, `[HTTPURI]`, PrepareIn; header `tenantId` escolhe empresa e filial | [p. 185747842](https://tdn.totvs.com/pages/viewpage.action?pageId=185747842) · [p. 560642665](https://tdn.totvs.com/pages/viewpage.action?pageId=560642665) |
| TLPP recomendado para fontes novos | ✅ | | [p. 786562405](https://tdn.totvs.com/pages/viewpage.action?pageId=786562405) |
| Encoding | ✅ | Compiladores aceitam apenas CP1252 | [p. 56132455](https://tdn.totvs.com/pages/viewpage.action?pageId=56132455) |
| TRSection `BeginQuery` / `EndQuery` / `Print` | ✅ | EndQuery já aplica células e filtro do usuário | [p. 420551310](https://tdn.totvs.com/pages/viewpage.action?pageId=420551310) · [p. 353277471](https://tdn.totvs.com/pages/viewpage.action?pageId=353277471) |
| D3_ESTORNO, D3_CUSTO1, CTT_DESC01 | ✅ | O estorno grava um registro invertido e marca os dois com D3_ESTORNO = S | [p. 270098455](https://tdn.totvs.com/pages/viewpage.action?pageId=270098455) · [p. 990743960](https://tdn.totvs.com/pages/viewpage.action?pageId=990743960) · [p. 579282222](https://tdn.totvs.com/pages/viewpage.action?pageId=579282222) · [p. 682452916](https://tdn.totvs.com/pages/viewpage.action?pageId=682452916) |
| Métodos do `oRest` | ✅ | getQueryRequest e getPathParamsRequest devolvem JsonObject; getBodyRequest devolve texto; **setResponse concatena**; **setKeyHeaderResponse duplica** (trocar: updateKeyHeaderResponse) | [p. 553346884](https://tdn.totvs.com/pages/viewpage.action?pageId=553346884) · [p. 553346851](https://tdn.totvs.com/pages/viewpage.action?pageId=553346851) · [p. 553351178](https://tdn.totvs.com/pages/viewpage.action?pageId=553351178) · [p. 553351175](https://tdn.totvs.com/pages/viewpage.action?pageId=553351175) · [p. 553351154](https://tdn.totvs.com/pages/viewpage.action?pageId=553351154) |
| Chamar User Function ADVPL de dentro de TLPP | ❌ | `TODO`: o TDN diz que as linguagens "conversam naturalmente" | |

## Sprint 5: job e alerta

| Item | Status | O que a página diz | Fonte |
|---|---|---|---|
| `RpcSetEnv` | ✅ | Não chamar quando o ambiente já está aberto (Schedule com SchedDef, REST) | [p. 6814927](https://tdn.totvs.com/pages/viewpage.action?pageId=6814927) |
| `RpcSetType(3)` | 🟡 | Só em exemplos, com o comentário "não consome licenças" | [p. 793194716](https://tdn.totvs.com/pages/viewpage.action?pageId=793194716) |
| `SchedDef` | ✅ | {"P" ou "R", pergunte, alias, ordem, título...}; com SchedDef o ambiente já vem pronto. Sem perguntas, o exemplo oficial passa `"PARAMDEF"` na posição 2 | [p. 36800166](https://tdn.totvs.com/pages/viewpage.action?pageId=36800166) · [p. 271167961](https://tdn.totvs.com/pages/viewpage.action?pageId=271167961) |
| Jobs no appserver.ini | ✅ | `[OnStart] Jobs=`, seção com `Main=` e `Environment=`, `RefreshRate` | [p. 6064859](https://tdn.totvs.com/pages/viewpage.action?pageId=6064859) |
| `LockByName` / `UnLockByName` | ✅ | | [p. 6814894](https://tdn.totvs.com/pages/viewpage.action?pageId=6814894) · [p. 6814897](https://tdn.totvs.com/pages/viewpage.action?pageId=6814897) |
| `FWLogMsg` | ✅ | Substitui o ConOut | [p. 161352574](https://tdn.totvs.com/pages/viewpage.action?pageId=161352574) |
| `TMailManager` / `TMailMessage` | ✅ | `Send` devolve 0 quando dá certo | [p. 89621139](https://tdn.totvs.com/pages/viewpage.action?pageId=89621139) · [p. 84541548](https://tdn.totvs.com/pages/viewpage.action?pageId=84541548) |
| MV_RELSERV / MV_RELACNT / MV_RELPSW / MV_RELAUTH / MV_RELFROM | ✅ | | [p. 895612149](https://tdn.totvs.com/pages/viewpage.action?pageId=895612149) · [p. 873202758](https://tdn.totvs.com/pages/viewpage.action?pageId=873202758) |
| B1_EMIN = ponto de pedido; SBZ; MV_ARQPROD | ✅ | | [p. 341220072](https://tdn.totvs.com/pages/viewpage.action?pageId=341220072) · [p. 342315569](https://tdn.totvs.com/pages/viewpage.action?pageId=342315569) · [p. 227541353](https://tdn.totvs.com/pages/viewpage.action?pageId=227541353) |
| Evento padrão "produtos em ponto de pedido" | ✅ | EventViewer | [p. 6087909](https://tdn.totvs.com/pages/viewpage.action?pageId=6087909) |
| Fluig + Protheus | ✅ | Workflow de aprovação, por exemplo de solicitações de compra | [p. 185737244](https://tdn.totvs.com/pages/viewpage.action?pageId=185737244) |
| Job do [OnStart] começar sem ambiente | ❌ | `TODO` (provável) | |
| `RetFldProd(cCodProd, cCampo)` | 🟡 | Sem página própria; usado em fonte padrão; devolve o valor da SB1 ou da SBZ conforme MV_ARQPROD | [p. 237392063](https://tdn.totvs.com/pages/viewpage.action?pageId=237392063) |
| `RpcSetEnv(cEmp, cFil, cUser, cPass, cModulo, cFunName, aTables, ...)` | ✅ | | [p. 6814927](https://tdn.totvs.com/pages/viewpage.action?pageId=6814927) |
| `LockByName(cNome, lEmpresa, lFilial)` | ✅ | Libera com UnLockByName e os mesmos parâmetros | [p. 6814894](https://tdn.totvs.com/pages/viewpage.action?pageId=6814894) |
| TMailManager: `Init`, `SetSMTPTimeout`, `SmtpConnect`, `SMTPAuth`, `SmtpDisconnect` | ✅ | Init(servidor POP/IMAP, servidor SMTP, conta, senha, porta POP, porta SMTP); para só enviar, o primeiro vai vazio. Todos devolvem 0 quando dá certo | [p. 89621231](https://tdn.totvs.com/pages/viewpage.action?pageId=89621231) · [p. 89621261](https://tdn.totvs.com/pages/viewpage.action?pageId=89621261) · [p. 89621240](https://tdn.totvs.com/pages/viewpage.action?pageId=89621240) · [p. 89621611](https://tdn.totvs.com/pages/viewpage.action?pageId=89621611) · [p. 89621243](https://tdn.totvs.com/pages/viewpage.action?pageId=89621243) |
| TMailMessage: `Clear`, `Send(oServer)` | ✅ | Send devolve 0 quando dá certo | [p. 85164060](https://tdn.totvs.com/pages/viewpage.action?pageId=85164060) · [p. 89620724](https://tdn.totvs.com/pages/viewpage.action?pageId=89620724) |

## Sprint 7: app rodando e revisão de código (conferido em 03/12/2026)

Nesta sprint o TDN recusou leitura automática (HTTP 403). O que está abaixo foi conferido pelos trechos das páginas que aparecem na busca, com o endereço de cada uma. Vale abrir no navegador para ler inteiro.

| Item | Status | O que a página diz | Fonte |
|---|---|---|---|
| `Round(nValor, nCasas)` | ✅ | Arredonda para o número de casas; o TDN recomenda Round/NoRound por causa da precisão de ponto flutuante | [Round](https://tdn.totvs.com/x/64Zc) · [ponto flutuante](https://tdn.totvs.com/x/2INc) |
| `FWFormGridModel:IsInserted([nLinha])` | ✅ | "Verifica se uma linha é nova no grid" (criada por AddLine); sem parâmetro, a linha atual | [FWFormGridModel](https://tdn.totvs.com/display/framework/FWFormGridModel) |
| `SchedDef` com `"PARAMDEF"` | ✅ | Comentário do exemplo oficial: sem pergunte, passar ParamDef | [p. 36800166](https://tdn.totvs.com/pages/viewpage.action?pageId=36800166) |
| `TamSX3(cCampo)` [1] tamanho, [2] decimais | 🟡 | Sem página própria; exemplo oficial monta o aHeader com [1], [2] e [3] | [p. 6087616](https://tdn.totvs.com/pages/releaseview.action?pageId=6087616) |
| `LockByName` para serializar o `D3_DOC` | ✅ | Mesma função do job (Sprint 5) | [p. 6814894](https://tdn.totvs.com/pages/viewpage.action?pageId=6814894) |
| TM 999 = movimento automático | 🟡 | Usado pelo padrão em transferências e consumo de OP; por isso o relatório e a requisição aceitam só 501 a 998 | revisão de código; conferir no SF5 do ambiente |
| `COALESCE` no `LEFT JOIN` | ✅ | SQL padrão (SQL Server, Oracle, PostgreSQL); não é função do Protheus | |
| Como a MATA241 trata `D3_DOC` repetido | ❌ | `TODO` | |


## Sprint 9: RH, contabilidade e regras legais (conferido em 03/12/2026)

O TDN recusa leitura automática (HTTP 403). Por isso, nomes de tabela e rotina foram conferidos numa
cópia pública do dicionário SX2/SX3 (sempreju.com.br, não oficial, mas é o próprio dicionário) e em
boletins técnicos da TOTVS citados pela busca. As regras legais foram conferidas em planalto.gov.br,
gov.br e stf.jus.br.

### Tabelas e rotinas do RH (SIGAGPE, SIGAPON, SIGAMDT)

| Item | Resultado | O que vale | Fonte |
|---|---|---|---|
| SRA Funcionários (RA_MAT, RA_NOME, RA_CC, RA_CODFUNC, RA_SALARIO, RA_ADMISSA) | confirmado | Rotina GPEA010; chave RA_FILIAL+RA_MAT | [SRA](https://sempreju.com.br/tabelas_protheus/tabelas/tabela_sra.html) |
| Valores do RA_SITFOLH | **não encontrado** | O campo existe (C 1, tabela 31 do SX5); a lista de letras não foi confirmada. O app não usa as letras | mesma |
| RA_CATFUNC | confirmado em parte | M mensalista, H horista, C comissionista, D diarista, S semanalista, T tarefeiro (tabela 28 do SX5) | [boletim GPE](https://tdn.totvs.com/download/attachments/396661364/GPE_BT_Horistas%20com%20Jornada%20Variavel_BRA_TIMBC9.pdf?api=v2) |
| SRJ Funções | confirmado | GPEA030 | [SRJ](https://sempreju.com.br/tabelas_protheus/tabelas/tabela_srj.html) |
| SQ3 Cargos | confirmado | Rotina CSAA120 (Cargos e Salários), não do GPE | [SQ3](https://sempreju.com.br/tabelas_protheus/tabelas/tabela_sq3.html) |
| SR8 afastamentos | confirmado | Nome oficial "Controle de Ausências", GPEA240 | [SR8](https://sempreju.com.br/tabelas_protheus/tabelas/tabela_sr8.html) |
| SRF dias de direito | confirmado | "Programação de Férias" (GPEA050) | [SRF](https://sempreju.com.br/tabelas_protheus/tabelas/tabela_srf.html) |
| SRH / SRG / SRR | **corrigido** | SRH é só o cabeçalho de **férias**; rescisão é **SRG** (GPEM040); SRR são os itens das duas | [SRG](https://sempreju.com.br/tabelas_protheus/tabelas/tabela_srg.html) |
| SRV Verbas | confirmado | GPEA040 | [SRV](https://sempreju.com.br/tabelas_protheus/tabelas/tabela_srv.html) |
| SRC / SRD | confirmado | SRC "Movimento do Período" (V12); SRD "Histórico de Movimentos" | [SRC](https://sempreju.com.br/tabelas_protheus/tabelas/tabela_src.html) |
| Tabelas de INSS e IRRF | confirmado | RCB/RCC (GPEA310/GPEA320); INSS = tabela auxiliar **S001**, IRRF = **S002** | [Tira-dúvidas RH](https://tdn.totvs.com.br/download/attachments/758499600/Tira%20Duvidas%20Suporte%20RH%20Protheus%20-%20Tema%20Orienta%C3%A7%C3%B5es%20de%20Confer%C3%AAncia%20Folha%20e%20eSocial.pdf?api=v2) |
| SR6, SPJ, SP8, SPC, SPI | confirmado | Turnos (GPEA080), Horário Padrão (PONA080), Marcações (PONA040), Apontamentos, Banco de Horas (PONA200) | [SPI](https://sempreju.com.br/tabelas_protheus/tabelas/tabela_spi.html) |
| GPEM020, GPEM030, GPEM040, GPEA240 | confirmado | Cálculo da folha, cálculo de férias, rescisão, ausências | [boletim GPE](https://tdn.totvs.com.br/download/attachments/185751306/GPE_BT_INSS_RATEIO_BRA_TQTRPY.pdf?api=v2) |
| GPEM110 | confirmado | Contabilização (Miscelânea > Fechamentos) | [boletim GPE](https://tdn.totvs.com.br/download/attachments/73082235/GPE_BT_Ajustes%20na%20Contabiliza%C3%A7%C3%A3o%20de%20Provis%C3%B5es%20Rateadas_BRA_TEUOTJ.pdf?api=v2) |
| Títulos da folha | **corrigido** | **GPEM650** gera os títulos, GPEM660 mantém, **GPEM670** integra com o Financeiro (FINA050) | [boletim GPE](https://tdn.totvs.com.br/download/attachments/59441800/GPE_BT_Criacao%20de%20parametro%20para%20impedir%20exclusao%20de%20titulos%20do%20SIGAGPE%20gerados%20no%20Financeiro_ALL_TEGYY0.pdf?api=v2) |
| PONM010 | confirmado | Leitura e apontamento das marcações | [Tira-dúvidas Ponto](https://tdn.totvs.com/download/attachments/550307175/Tira%20Duvidas%20Suporte%20Plataformas%20RH%20-%20Ponto%20Eletr%C3%B4nico%20-%20Leitura%20e%20Apontamento%2015082024.pdf.pdf?api=v2) |
| TMY / TM5 | confirmado | ASO (MDTA200) e exames do funcionário | [TM5](https://sempreju.com.br/tabelas_protheus/tabelas/tabela_tm5.html) |

### Contabilidade (SIGACTB)

| Item | Resultado | O que vale | Fonte |
|---|---|---|---|
| CT1, CT2, CT5, CTT | confirmado | Plano de contas (CTBA020), lançamentos, lançamento padrão (CTBA080), centro de custo | [CT5](https://sempreju.com.br/tabelas_protheus/tabelas/tabela_ct5.html) |
| CTBA102 | código certo, nome diferente | Título oficial "Lanç. Contab. Autom." | [boletim CTB](https://tdn.totvs.com.br/download/attachments/63276047/CTB_Historico%20Capa%20de%20Lote_TDOG88.pdf?api=v2) |
| CTBA190 | confirmado | Reprocessamento de saldos | mesma |
| DRE | **corrigido** | **CTBR510** é a DRE; CTBR500 é o Balanço Patrimonial. Visão gerencial: CTS, montada no CTBA161 | [boletim CTB](https://tdn.totvs.com/download/attachments/23200352/CTB_Personalizacao%20dos%20Relatorios%20Contabeis%20_BRA_TEWGFD.pdf?api=v2) |
| Códigos de LP por rotina (650, 666, 500, 510...) | **não confirmado** | O app usa códigos no estilo do padrão; cada um precisa ser conferido no CT5 do ambiente | — |

### Regras legais usadas no app

| Regra | Onde no app | Fonte |
|---|---|---|
| Férias em até 3 períodos (um ≥ 14 dias, os outros ≥ 5), com concordância (CLT 134 §1) | férias | [CLT](https://www.planalto.gov.br/ccivil_03/decreto-lei/del5452compilado.htm) |
| Férias não começam nos 2 dias antes de feriado ou DSR (CLT 134 §3): o app confere o DSR (domingo); feriado depende do calendário | férias | CLT |
| Pagamento das férias até 2 dias antes (CLT 145); fora do concessivo, em dobro (CLT 137) | férias, alertas | CLT |
| Interjornada de 11 horas (CLT 66); 12x36 por acordo escrito ou coletivo (CLT 59-A) | escala | CLT |
| Salário até o 5º dia útil (CLT 459 §1); sábado conta como dia útil (**IN MTP 2/2021 art. 14, I**; a IN SRT 1/1989 foi revogada) | folha | [IN MTP 2/2021](https://www.normasbrasil.com.br/norma/instrucao-normativa-2-2021_422781.html) |
| Rescisão paga em 10 dias (CLT 477 §6); aviso de 30 + 3 por ano, até 90 (Lei 12.506/2011) | desligamento | [Lei 12.506](https://www.planalto.gov.br/ccivil_03/_ato2011-2014/2011/lei/l12506.htm) |
| Empresa paga os 15 primeiros dias de afastamento; INSS a partir do 16º (Lei 8.213 art. 60) | afastamentos | [Lei 8.213](https://www.planalto.gov.br/ccivil_03/leis/l8213cons.htm) |
| CAT até o 1º dia útil seguinte; óbito, de imediato (Lei 8.213 art. 22) | afastamento por acidente | Lei 8.213 |
| FGTS 8% até o dia 20 (Lei 8.036 art. 15); FGTS, INSS e IRRF **antecipam** quando o dia 20 não é útil | folha | [Lei 8.036](https://www.planalto.gov.br/ccivil_03/leis/l8036consol.htm), [Lei 8.212 art. 30 §2](https://www.planalto.gov.br/ccivil_03/leis/l8212cons.htm), [Lei 11.196 art. 70](https://www.planalto.gov.br/ccivil_03/_ato2004-2006/2005/lei/l11196.htm) |
| INSS 2026 progressivo (7,5% até 1.621,00 · 9% · 12% · 14% até o teto de 8.475,55); salário mínimo R$ 1.621 | folha | [INSS](https://www.gov.br/inss/pt-br/direitos-e-deveres/inscricao-e-contribuicao/tabela-de-contribuicao-mensal) |
| IRRF 2026 com o redutor da Lei 15.270/2025 (zera até R$ 5.000, reduz até R$ 7.350) | folha | [Receita Federal](https://www.gov.br/receitafederal/pt-br/assuntos/meu-imposto-de-renda/tabelas/2026) |
| Vacinação gratuita (NR-32 item 32.2.4.17.1) | saúde ocupacional | [NR-32](https://www.gov.br/trabalho-e-emprego/pt-br/acesso-a-informacao/participacao-social/conselhos-e-orgaos-colegiados/comissao-tripartite-partitaria-permanente/normas-regulamentadora/normas-regulamentadoras-vigentes/norma-regulamentadora-no-32-nr-32) |
| Insalubridade 10/20/40% do salário mínimo (CLT 192), base em discussão (STF SV 4, Tema 25) | folha | [STF](https://portal.stf.jus.br/jurisprudencia/sumariosumulas.asp?base=26&sumula=1195) |
| Licença-maternidade de 120 dias (CLT 392); 180 só com adesão ao Empresa Cidadã (Lei 11.770/2008), decisão no checklist. A Lei 15.371/2026, citada na página, não foi lida | afastamentos | [Lei 11.770](https://www.planalto.gov.br/ccivil_03/_ato2007-2010/2008/lei/l11770.htm) |
| Óbito por incidente notificado em 72 h; demais, mensalmente até o 15º dia útil (RDC ANVISA 36/2013) | segurança do paciente | [RDC 36/2013](https://bvsms.saude.gov.br/bvs/saudelegis/anvisa/2013/rdc0036_25_07_2013.html) |
