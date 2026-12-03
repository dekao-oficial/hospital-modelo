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
