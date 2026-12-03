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
| SB2, `SaldoSB2`, MV_TPSALDO | 🟡 | `SaldoSB2()` com a SB2 posicionada | [p. 284351960](https://tdn.totvs.com/pages/viewpage.action?pageId=284351960) |
| `RetCodUsr`, `UsrRetName`, `RecLock`, `SuperGetMV` | ✅ | | [p. 6814860](https://tdn.totvs.com/pages/viewpage.action?pageId=6814860) · [p. 6814861](https://tdn.totvs.com/pages/viewpage.action?pageId=6814861) · [p. 24347041](https://tdn.totvs.com/pages/viewpage.action?pageId=24347041) · [p. 24347112](https://tdn.totvs.com/pages/viewpage.action?pageId=24347112) |
| CTT_CLASSE / CTT_BLOQ | ✅ | Classe 1 = sintético, 2 = analítico; bloqueio 1 = sim | [p. 682452916](https://tdn.totvs.com/pages/viewpage.action?pageId=682452916) |
| Parâmetros do cliente no SX6 | ✅ | Na customização no cliente, "o prefixo em geral segue com ES" | [p. 22479594](https://tdn.totvs.com/pages/viewpage.action?pageId=22479594) |
| Nome da variável do centro de custo no cabeçalho da MATA241 (dentro do MT241TOK) | ❌ | `TODO` | |
| `D3_DTVALID` no ExecAuto | ❌ | `TODO`: não aparece no exemplo oficial | |
| Fórmula oficial de saldo por lote (`SaldoLote`) | ❌ | `TODO` | |

## Sprint 4: relatório e API

| Item | Status | O que a página diz | Fonte |
|---|---|---|---|
| `TReport` / `TRSection` / `TRCell` / `TRFunction` / `TRBreak` | ✅ | Assinaturas e esqueleto oficial (ReportDef + PrintDialog) | [p. 417696190](https://tdn.totvs.com/pages/viewpage.action?pageId=417696190) · [p. 420551310](https://tdn.totvs.com/pages/viewpage.action?pageId=420551310) · [p. 421389113](https://tdn.totvs.com/pages/viewpage.action?pageId=421389113) · [p. 421390964](https://tdn.totvs.com/pages/viewpage.action?pageId=421390964) · [p. 421393315](https://tdn.totvs.com/pages/viewpage.action?pageId=421393315) · [p. 22480605](https://tdn.totvs.com/pages/viewpage.action?pageId=22480605) |
| `Pergunte` / SX1 | 🟡 | Carrega as MV_PAR; grupo próprio do cliente; PutSX1 descontinuada | [p. 22479552](https://tdn.totvs.com/pages/viewpage.action?pageId=22479552) · [p. 1113839126](https://tdn.totvs.com/pages/viewpage.action?pageId=1113839126) |
| Embedded SQL | ✅ | `%table%`, `%xfilial%`, `%notDel%`, `%exp%`, `Column ... As Date`; **EndSql na coluna 1** | [p. 360455438](https://tdn.totvs.com/pages/viewpage.action?pageId=360455438) |
| REST em TLPP (annotations, `oRest`) | ✅ | Includes `tlpp-core.th` e `tlpp-rest.th`; @Get/@Post; getQueryRequest, getBodyRequest, setStatusCode, setResponse | [p. 553334698](https://tdn.totvs.com/pages/viewpage.action?pageId=553334698) · [p. 553333507](https://tdn.totvs.com/pages/viewpage.action?pageId=553333507) · [p. 553336167](https://tdn.totvs.com/pages/viewpage.action?pageId=553336167) |
| JSON de query e path é referência | ✅ | Não alterar | [p. 786548156](https://tdn.totvs.com/pages/viewpage.action?pageId=786548156) |
| `JsonObject` (FromJson, toJson, HasProperty) | ✅ | FromJson devolve NIL quando dá certo | [p. 274315174](https://tdn.totvs.com/pages/viewpage.action?pageId=274315174) |
| Configuração do REST e `tenantId` | 🟡 | `[HTTPREST]`, `[HTTPURI]`, PrepareIn; header `tenantId` escolhe empresa e filial | [p. 185747842](https://tdn.totvs.com/pages/viewpage.action?pageId=185747842) · [p. 560642665](https://tdn.totvs.com/pages/viewpage.action?pageId=560642665) |
| TLPP recomendado para fontes novos | ✅ | | [p. 786562405](https://tdn.totvs.com/pages/viewpage.action?pageId=786562405) |
| Encoding | ✅ | Compiladores aceitam apenas CP1252 | [p. 56132455](https://tdn.totvs.com/pages/viewpage.action?pageId=56132455) |
| Chamar User Function ADVPL de dentro de TLPP | ❌ | `TODO`: o TDN diz que as linguagens "conversam naturalmente" | |

## Sprint 5: job e alerta

| Item | Status | O que a página diz | Fonte |
|---|---|---|---|
| `RpcSetEnv` | ✅ | Não chamar quando o ambiente já está aberto (Schedule com SchedDef, REST) | [p. 6814927](https://tdn.totvs.com/pages/viewpage.action?pageId=6814927) |
| `RpcSetType(3)` | 🟡 | Só em exemplos, com o comentário "não consome licenças" | [p. 793194716](https://tdn.totvs.com/pages/viewpage.action?pageId=793194716) |
| `SchedDef` | ✅ | {"P" ou "R", pergunte, alias, ordem, título...}; com SchedDef o ambiente já vem pronto | [p. 36800166](https://tdn.totvs.com/pages/viewpage.action?pageId=36800166) · [p. 271167961](https://tdn.totvs.com/pages/viewpage.action?pageId=271167961) |
| Jobs no appserver.ini | ✅ | `[OnStart] Jobs=`, seção com `Main=` e `Environment=`, `RefreshRate` | [p. 6064859](https://tdn.totvs.com/pages/viewpage.action?pageId=6064859) |
| `LockByName` / `UnLockByName` | ✅ | | [p. 6814894](https://tdn.totvs.com/pages/viewpage.action?pageId=6814894) · [p. 6814897](https://tdn.totvs.com/pages/viewpage.action?pageId=6814897) |
| `FWLogMsg` | ✅ | Substitui o ConOut | [p. 161352574](https://tdn.totvs.com/pages/viewpage.action?pageId=161352574) |
| `TMailManager` / `TMailMessage` | ✅ | `Send` devolve 0 quando dá certo | [p. 89621139](https://tdn.totvs.com/pages/viewpage.action?pageId=89621139) · [p. 84541548](https://tdn.totvs.com/pages/viewpage.action?pageId=84541548) |
| MV_RELSERV / MV_RELACNT / MV_RELPSW / MV_RELAUTH / MV_RELFROM | ✅ | | [p. 895612149](https://tdn.totvs.com/pages/viewpage.action?pageId=895612149) · [p. 873202758](https://tdn.totvs.com/pages/viewpage.action?pageId=873202758) |
| B1_EMIN = ponto de pedido; SBZ; MV_ARQPROD | ✅ | | [p. 341220072](https://tdn.totvs.com/pages/viewpage.action?pageId=341220072) · [p. 342315569](https://tdn.totvs.com/pages/viewpage.action?pageId=342315569) · [p. 227541353](https://tdn.totvs.com/pages/viewpage.action?pageId=227541353) |
| Evento padrão "produtos em ponto de pedido" | ✅ | EventViewer | [p. 6087909](https://tdn.totvs.com/pages/viewpage.action?pageId=6087909) |
| Fluig + Protheus | ✅ | Workflow de aprovação, por exemplo de solicitações de compra | [p. 185737244](https://tdn.totvs.com/pages/viewpage.action?pageId=185737244) |
| Job do [OnStart] começar sem ambiente | ❌ | `TODO` (provável) | |
| Assinatura de `RetFldProd` | ❌ | `TODO` | |
