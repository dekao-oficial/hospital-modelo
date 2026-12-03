# Parte 1: Dicionário de dados

> Tabelas customizadas do Hospital Modelo: **ZZ1** (kit, capa), **ZZ2** (itens do kit) e **ZZ3** (requisições de kit).
> Tudo conferido no TDN; os links estão em [04-fontes-tdn.md](04-fontes-tdn.md). O que não foi confirmado está marcado com `TODO: confirmar no TDN`.

## 1. A ideia em uma frase

No Protheus, a tabela **não é criada direto no banco**. Ela é **descrita** no dicionário de dados (os arquivos SX), e o próprio sistema cria ou ajusta a tabela física a partir dessa descrição.
Mudou o dicionário, mudou o sistema, sem recompilar fonte.

**Por que não fazer `CREATE TABLE` no banco?** Porque o Protheus não "enxergaria" a tabela: ele precisa do dicionário para saber filial, índices, validações e telas.
O TDN avisa inclusive que mudar a chave de um índice por fora do Configurador não chega ao banco.

Toda tabela do Protheus também tem colunas de controle, como `R_E_C_N_O_` (número do registro) e `D_E_L_E_T_`, que recebe `*` quando o registro é excluído.
**É por isso que toda query leva `%notDel%`:** a exclusão é lógica, e a linha continua no banco, só que marcada.

## 2. Cada SX guarda uma pergunta

| Dicionário | Guarda | Pergunta que ele responde |
|---|---|---|
| **SX2** | Tabelas | "Que tabela é essa? Ela é compartilhada entre filiais?" |
| **SX3** | Campos | "Quais campos ela tem? Tipo, tamanho, validação, valor inicial?" |
| **SIX** | Índices | "Por quais chaves eu consigo buscar rápido?" |
| **SX7** | Gatilhos | "Quando eu preencho este campo, o que mais deve ser preenchido sozinho?" |
| **SXB** | Consultas (F3) | "Que lista aparece quando o usuário aperta F3?" |
| **SXG** | Grupos de campos | "Quais campos precisam ter sempre o mesmo tamanho?" |

## 3. O modelo: três tabelas

```mermaid
erDiagram
    ZZ1 ||--|{ ZZ2 : "tem itens"
    SB1 ||--o{ ZZ2 : "produto do item"
    ZZ1 ||--o{ ZZ3 : "é requisitado em"
    CTT ||--o{ ZZ3 : "centro de custo"
    ZZ3 ||--|{ SD3 : "gera movimentos (ZZ3_DOC = D3_DOC)"
    ZZ1 {
        C ZZ1_COD "código do kit"
        C ZZ1_DESC "descrição"
    }
    ZZ2 {
        C ZZ2_COD "código do kit"
        C ZZ2_ITEM "item"
        C ZZ2_PRODUT "material"
        N ZZ2_QUANT "qtd por cirurgia"
    }
    ZZ3 {
        C ZZ3_NUM "número da requisição"
        C ZZ3_KIT "kit"
        C ZZ3_CIRURG "cirurgia"
        C ZZ3_DOC "documento na SD3"
    }
```

**Capa × itens (mesma lógica de SC5/SC6 e SF1/SD1):**
- a **capa** guarda o que vale para o documento inteiro: o kit "Cesariana", da Obstetrícia;
- os **itens** guardam uma linha por material: 6 pares de luvas, 5 pacotes de gaze...

O que liga um ao outro é o **código do kit**, presente nos dois: `ZZ1_COD` = `ZZ2_COD`.

**Por que três tabelas, e não duas?**
- A ZZ1 e a ZZ2 são **a receita**: o que um kit deve conter.
- A ZZ3 é **o acontecimento**: o kit X foi para a cirurgia Y, no centro de custo Z, e gerou o documento W no estoque.

Receita e acontecimento são coisas diferentes, por isso ficam em tabelas diferentes.

## 4. SX2: as tabelas

| X2_CHAVE | X2_NOME | X2_MODOEMP | X2_MODOUN | X2_MODO | X2_UNICO (chave única) |
|---|---|---|---|---|---|
| ZZ1 | Kits cirúrgicos (capa) | C | C | C | `ZZ1_FILIAL+ZZ1_COD` |
| ZZ2 | Itens do kit cirúrgico | C | C | C | `ZZ2_FILIAL+ZZ2_COD+ZZ2_ITEM` |
| ZZ3 | Requisições de kit | E | E | E | `ZZ3_FILIAL+ZZ3_NUM` |

**A lógica do nome:**
- O TDN reserva para customizações as famílias **SZ?** e **Z??**. As famílias A?? a Y?? e SA? a SY? são da TOTVS.
- Na família S, o S sai do prefixo do campo (SB1 → `B1_`). Nas outras, o campo leva o alias inteiro (ZZ1 → `ZZ1_COD`).
- Como o nome do campo tem 10 posições no total, sobram 6 letras depois do `ZZ1_`. Por isso `ZZ2_PRODUT`, e não `ZZ2_PRODUTO`.

**Compartilhado (C) × exclusivo (E), em três níveis:**
- Na Gestão Corporativa, o código da filial é formado por **empresa + unidade de negócio + filial**, e cada nível tem o seu modo: `X2_MODOEMP`, `X2_MODOUN` e `X2_MODO`.
- **C** num nível significa que aquele pedaço da filial fica em branco: o registro vale para todos daquele nível.
- O campo filial só fica **inteiro em branco** quando os **três** níveis são C. É o caso da ZZ1 e da ZZ2.
- **E** significa que cada um tem o seu: na ZZ3, a filial vem preenchida.

**É por isso que se usa `xFilial()` em toda busca:** ela olha o modo da tabela e devolve a filial certa (em branco, parcial ou completa). O código funciona em qualquer configuração sem que o programador precise saber qual é.

**Por que essas escolhas:**
- **ZZ1 e ZZ2 compartilhadas:** um protocolo de kit padronizado vale para todas as unidades. É decisão de negócio, não técnica: num caso real eu perguntaria ao usuário-chave se cada unidade monta o seu kit.
- **ZZ1 e ZZ2 sempre com o mesmo modo:** capa e itens andam juntos. Com a capa compartilhada e os itens exclusivos, uma filial veria o kit sem itens.
- **ZZ3 exclusiva:** estoque é por filial (SB2 e SD3 são exclusivas). A requisição acontece numa unidade e baixa o estoque dela.

**X2_UNICO** é a chave primária da tabela: o sistema impede dois registros com a mesma chave.
O TDN indica que, para tabelas customizadas, o X2_UNICO pode ser informado a partir do release 12.1.2510. Em releases anteriores, a chave única vem do índice 1 e da validação `ExistChav`. `TODO: confirmar o release usado no ambiente real`

## 5. SX3: os campos

**Regras que o TDN confirma:**
1. **X3_VALID** ("Val. Sistema") é da TOTVS: o cliente não altera. A validação do cliente vai no **X3_VLDUSER** ("Val. Usuário"). Neste projeto, todas as validações estão no X3_VLDUSER.
2. Nos campos que executam código (validação, inicializador, modo de edição, inicializador do browse), a função tem de ser **Function ou User Function**, **nunca Static Function**. Uma Static só é visível dentro do próprio fonte, e o dicionário não "mora" em fonte nenhum.
3. **Título (X3_TITULO) até 12 caracteres**; descrição (X3_DESCRIC) até 25.
4. **Campo virtual precisa de X3_INIBRW** (inicializador do browse).
5. Os tamanhos abaixo são os **padrão de instalação**: o cliente pode mudar via grupo de campos (SXG). Por isso os campos que guardam produto, armazém ou centro de custo são ligados ao grupo correspondente: se o hospital aumentar o código do produto, o campo da ZZ2 cresce junto.

**Legenda:**
- **Ctx:** R = real (gravado no banco) / V = virtual (só existe na tela);
- **Val. Usuário:** X3_VLDUSER;
- **Inic. Padrão:** X3_RELACAO;
- **F3:** consulta padrão;
- **SXG:** grupo de campos.

### ZZ1: Kits cirúrgicos (capa)

| Campo | Tipo/Tam | Título | Ctx | Obr | Val. Usuário | Inic. Padrão | F3 | SXG | Para quê |
|---|---|---|---|---|---|---|---|---|---|
| ZZ1_FILIAL | C / filial | Filial | R | | | | | filial `TODO` | Sempre o primeiro campo; não aparece na tela |
| ZZ1_COD | C 6 | Código | R | Sim | `ExistChav("ZZ1", M->ZZ1_COD, 1)` | *(no código; ver abaixo)* | | | Código do kit. `ExistChav` impede código repetido |
| ZZ1_DESC | C 40 | Descrição | R | Sim | | | | | Ex.: "Kit cesariana" |
| ZZ1_ESPEC | C 30 | Especialid. | R | | | | | | Ex.: "Obstetrícia" |
| ZZ1_CC | C 9 | C.Custo Pad. | R | | `Vazio() .Or. ExistCpo("CTT", M->ZZ1_CC, 1)` | | CTT | 004 `TODO` | Sugerido na requisição (gatilho da ZZ3) |
| ZZ1_MSBLQL | C 1 | Bloqueado? | R | | *(Val. Sistema `Pertence("12")`)* | `"2"` | | | Lista `1=Sim;2=Não`. Kit fora de uso |

**ZZ1_MSBLQL é um "campo reservado":**
- o Configurador o cria pelo botão *Campos Reservados*, já com a lista de opções, o inicializador `"2"` e a validação;
- o TDN diz que a forma padrão de testar o bloqueio é a função `RegistroOk`, e que "cabe às rotinas" tratar o bloqueio;
- por isso **a Parte 3 checa o bloqueio no código** e não confia que a validação do campo faça isso sozinha. `TODO: confirmar a assinatura de RegistroOk`

### ZZ2: Itens do kit

| Campo | Tipo/Tam | Título | Ctx | Obr | Val. Usuário | Inic. Padrão | F3 | SXG | Para quê |
|---|---|---|---|---|---|---|---|---|---|
| ZZ2_FILIAL | C / filial | Filial | R | | | | | filial `TODO` | |
| ZZ2_COD | C 6 | Cód. Kit | R | Sim | | | | | Liga o item à capa; o MVC preenche (SetRelation, Parte 2) |
| ZZ2_ITEM | C 3 | Item | R | Sim | | | | | "001", "002"...; o MVC numera (Parte 2) |
| ZZ2_PRODUT | C 15 | Produto | R | Sim | `ExistCpo("SB1", M->ZZ2_PRODUT, 1)` | | SB1 | **030** | O material. `X3_TRIGGER = "S"` (dispara gatilhos) |
| ZZ2_DESC | C 30 | Descrição | **V** | | | ver abaixo | | | Mostra a B1_DESC; não grava; `X3_VISUAL = "V"` (só visualiza) |
| ZZ2_LOCAL | C 2 | Armazém | R | Sim | `ExistCpo("NNR", M->ZZ2_LOCAL, 1)` | | NNR | **024** | De onde sai (farmácia, almoxarifado...) |
| ZZ2_QUANT | N 12,2 | Qtd.Cirurgia | R | Sim | `Positivo()` | | | | Quantos saem para **uma** cirurgia |

**A descrição é virtual porque** uma descrição gravada seria uma **cópia** da SB1: se alguém corrigisse o produto, o kit continuaria mostrando o nome antigo. Virtual não ocupa banco e mostra sempre o valor atual.

O inicializador segue o mesmo padrão que a própria TOTVS usa em campos virtuais:
```
Inic. Padrão (X3_RELACAO):  IIf(!INCLUI, Posicione("SB1", 1, xFilial("SB1") + ZZ2->ZZ2_PRODUT, "B1_DESC"), "")
Inic. Browse (X3_INIBRW):   Posicione("SB1", 1, xFilial("SB1") + ZZ2->ZZ2_PRODUT, "B1_DESC")
```

**Lendo pela lógica:**
- Se **não** estou incluindo (alterando ou visualizando), a ZZ2 está posicionada num registro que existe. Então posiciono na SB1, pelo índice 1, com a chave filial + produto, e trago a B1_DESC.
- Se estou incluindo, ainda não há produto: fica vazio, e o **gatilho** preenche quando o produto for digitado.
- No browse não há inclusão, então o `Posicione` é direto.

**Os parâmetros do `Posicione`** (nomes do TDN): `Posicione(cAlias, nOrdem, cSeek, cField)` = tabela, índice, chave de busca, campo que quero de volta.

`TODO: confirmar` como o grid MVC posiciona a ZZ2 a cada linha ao carregar o campo virtual. Vamos testar a lógica na Parte 2.

**O armazém é do item, e não do kit, porque** o mesmo kit pode ter medicamento (sai da farmácia) e material (sai do almoxarifado). O gatilho sugere o armazém padrão do produto (B1_LOCPAD), e o usuário pode trocar.

### ZZ3: Requisições de kit

| Campo | Tipo/Tam | Título | Ctx | Obr | Val. Usuário | Inic. Padrão | F3 | SXG | Para quê |
|---|---|---|---|---|---|---|---|---|---|
| ZZ3_FILIAL | C / filial | Filial | R | | | | | filial `TODO` | |
| ZZ3_NUM | C 6 | Número | R | Sim | | *(no código; ver abaixo)* | | | Número da requisição |
| ZZ3_DATA | D 8 | Data | R | Sim | | `dDataBase` | | | Data em que o usuário está trabalhando no sistema |
| ZZ3_KIT | C 6 | Kit | R | Sim | `ExistCpo("ZZ1", M->ZZ3_KIT, 1)` | | ZZ1 | | Consulta F3 nova (seção 8); dispara gatilho do CC |
| ZZ3_QTDKIT | N 3 | Qtd. de kits | R | Sim | `Positivo()` | `1` | | | Normalmente 1 por cirurgia |
| ZZ3_CC | C 9 | Centro Custo | R | Sim | `ExistCpo("CTT", M->ZZ3_CC, 1)` | | CTT | 004 `TODO` | Onde o custo cai (ex.: Centro Obstétrico) |
| ZZ3_CIRURG | C 15 | Nº Cirurgia | R | Sim | `NaoVazio()` | | | | Nº do aviso de cirurgia / atendimento no sistema assistencial |
| ZZ3_USER | C 6 | Usuário | R | | | `RetCodUsr()` `TODO` | | | Quem pediu (rastreabilidade) |
| ZZ3_DOC | C 9 `TODO` | Doc. estoque | R | | | | | | D3_DOC gerado; mesmo tamanho do D3_DOC; `X3_VISUAL = "V"` |

**A ZZ3 não guarda lote nem quantidade por material porque** isso já está na **SD3**: cada linha tem produto, quantidade, lote (D3_LOTECTL) e validade (D3_DTVALID). A ZZ3 guarda só o número do documento para chegar lá, sem duplicar dado.

**A validação do dicionário não basta porque** ela protege **a tela**. A API (Parte 6) não passa por tela nenhuma. Por isso a função de negócio da Parte 3 valida de novo, no código: kit existe? está bloqueado? CC existe? quantidade > 0?

### Numeração automática: por que não está no dicionário

O jeito "óbvio" seria `GetSXENum("ZZ1","ZZ1_COD")` no inicializador padrão, mas **o TDN não recomenda usar essa função direto no inicializador**. Por isso a numeração fica no código, onde eu controlo o ciclo inteiro:

| Momento | Função | O que acontece |
|---|---|---|
| Pegar o próximo número | `GetSXENum(cAlias, cCampo)` | O número é **reservado** para esta sessão |
| Gravou com sucesso | `ConfirmSX8()` | A reserva é confirmada |
| Deu erro ou o usuário cancelou | `RollBackSX8()` | O número é **devolvido**, sem buraco na sequência |

- Na **Parte 2** (MVC), o inicializador do código do kit é definido no próprio modelo.
- Na **Parte 3**, o número da ZZ3 só é confirmado se a transação inteira der certo.

`TODO: confirmar` as assinaturas de ConfirmSX8/RollBackSX8: o TDN as cita pelo nome, mas não tem página de referência própria.

## 6. SIX: os índices

| Tabela | Ordem | Chave | Descrição | Mostra na pesquisa | Para quê |
|---|---|---|---|---|---|
| ZZ1 | 1 | `ZZ1_FILIAL+ZZ1_COD` | Código | S | Chave primária |
| ZZ1 | 2 | `ZZ1_FILIAL+ZZ1_DESC` | Descrição | S | Pesquisa por nome no browse |
| ZZ2 | 1 | `ZZ2_FILIAL+ZZ2_COD+ZZ2_ITEM` | Kit + Item | S | Chave primária; ler os itens de um kit em ordem |
| ZZ2 | 2 | `ZZ2_FILIAL+ZZ2_PRODUT+ZZ2_COD` | Produto + Kit | S | "Em quais kits este material aparece?" |
| ZZ3 | 1 | `ZZ3_FILIAL+ZZ3_NUM` | Número | S | Chave primária |
| ZZ3 | 2 | `ZZ3_FILIAL+ZZ3_CIRURG` | Cirurgia | S | "O que foi requisitado para esta cirurgia?" |
| ZZ3 | 3 | `ZZ3_FILIAL+DTOS(ZZ3_DATA)+ZZ3_CC` | Data + C. Custo | N | Consultas por período |

**Quatro regras de lógica:**
1. **Todo índice começa pela filial.** A busca é `DbSeek(xFilial("ZZ1") + cCodigo)`, e a chave montada precisa ter a mesma ordem do índice.
2. **O índice 1 é a chave primária**, o "RG" do registro.
3. **Data entra com `DTOS()`**, que transforma a data em texto "AAAAMMDD". Assim "20261203" vem antes de "20261204" na ordem certa. No formato "DD/MM/AAAA", 03/01 viria antes de 04/12, mesmo sendo depois.
4. **Ordem vai de 1 a 9 e depois A, B...** Pelo menos um índice precisa aparecer na pesquisa (SHOWPESQ = "S").

**Apelido (NICKNAME):**
- Se eu criasse um índice numa **tabela padrão** (ex.: SD3), daria um apelido a ele e usaria `DbOrderNickName()` no código.
- Motivo: atualizações da TOTVS podem acrescentar índices e mudar a numeração, e o apelido não muda.
- Nas tabelas Z a numeração é minha, então uso o número direto.

## 7. SX7: os gatilhos

| Campo origem | Seq | Preenche (X7_CDOMIN) | Regra (X7_REGRA) | Tipo | Posiciona (X7_SEEK) | Alias | Ordem | Chave (X7_CHAVE) |
|---|---|---|---|---|---|---|---|---|
| ZZ2_PRODUT | 001 | ZZ2_DESC | `SB1->B1_DESC` | P | S | SB1 | 1 | `xFilial("SB1")+M->ZZ2_PRODUT` |
| ZZ2_PRODUT | 002 | ZZ2_LOCAL | `SB1->B1_LOCPAD` | P | S | SB1 | 1 | `xFilial("SB1")+M->ZZ2_PRODUT` |
| ZZ3_KIT | 001 | ZZ3_CC | `ZZ1->ZZ1_CC` | P | S | ZZ1 | 1 | `xFilial("ZZ1")+M->ZZ3_KIT` |

**Lendo o primeiro gatilho pela lógica:** "Quando o usuário preencher ZZ2_PRODUT, posicione na SB1 pelo índice 1, com a chave filial + o produto **digitado na tela**, e jogue a B1_DESC no campo ZZ2_DESC."

**Tipos (X7_TIPO), confirmados no TDN:**
- **P (Primário):** preenche um campo da própria tela. É o nosso caso.
- **E (Estrangeiro):** grava em **outra tabela**, direto no banco, quando a tela é confirmada.
- **X (Posicionamento):** só posiciona.

**Para o gatilho funcionar**, o campo de origem precisa ter `X3_TRIGGER = "S"`.

**`M->` × `ZZ2->`:**
- `M->ZZ2_PRODUT` é o que está **na tela agora**: a variável de memória, ainda não gravada.
- `ZZ2->ZZ2_PRODUT` é o que está **gravado na tabela**, no registro posicionado.

No gatilho, o produto acabou de ser digitado e ainda não foi gravado. Por isso é `M->`.

**Sequência:** o mesmo campo pode disparar vários gatilhos, e eles rodam na ordem 001, 002...

`TODO: confirmar` o uso de `M->` em gatilhos dentro do grid MVC. Vamos tratar na Parte 2.

## 8. SXB: consultas F3

| Código | Tipo | Origem | Retorno |
|---|---|---|---|
| SB1 | padrão do sistema | Produtos | B1_COD |
| CTT | padrão do sistema | Centros de custo | CTT_CUSTO |
| NNR | padrão do sistema | Locais de estoque (armazéns) | NNR_CODIGO |
| **ZZ1** | **nova** | Kits cirúrgicos | ZZ1_COD |

A consulta ZZ1 é criada no Configurador: tabela ZZ1, índice 1, colunas código e descrição, retorno `ZZ1->ZZ1_COD`. O código da consulta (XB_ALIAS) é o que vai no campo `X3_F3` do ZZ3_KIT.

**Reuso:** só crio o que não existe. Produto, centro de custo e armazém já têm consulta pronta.

## 9. Lote e validade (decisão B)

**As tabelas Z não precisam de nada novo**, porque o lote é escolhido **na hora da requisição** (Parte 3), não no cadastro do kit. O kit diz "3 seringas"; qual lote de seringa sai é decidido no dia.

Isso depende do padrão:
- o produto que controla lote tem `B1_RASTRO = "L"`;
- os saldos por lote ficam na **SB8**.

Na Sprint 3, a função `U_HMLOTES` ([HMESTLIB.prw](../src/funcoes/HMESTLIB.prw)) lê a SB8 e devolve os lotes por **FEFO** (First Expired, First Out: sai primeiro o que vence primeiro):
- só lotes com `B8_DTVALID` a partir de hoje (lote vencido não vai para o paciente);
- disponível = `B8_SALDO - B8_EMPENHO`, somado por lote;
- ordem: `B8_DTVALID`, depois `B8_LOTECTL`.

Os campos da SB8, o `B1_RASTRO` e o `MV_RASTRO` foram conferidos no TDN. A fórmula oficial de saldo por lote ficou como `TODO`.

## 10. Como seria criado num ambiente real

1. **Em homologação, pelo Configurador (SIGACFG):**
   - menu *Base de Dados > Dicionário > Arquivos* (o caminho exato varia por release);
   - tabelas, campos, índices, gatilhos e a consulta F3;
   - o ZZ1_MSBLQL, pelo botão *Campos Reservados*.
2. **Testar** o cadastro (Parte 2) em homologação.
3. **Levar para produção sem refazer à mão** (refazer à mão gera diferença entre ambientes):
   - **Gestão de Ambientes** (*Configurador > Base de Dados > Gestão de Ambientes > Cadastro de Projetos*, a partir do 12.1.27): gera um **pacote** (.mzp), aplicado com o **MPUPDATEPACK**, ou um **arquivo diferencial**, aplicado pelo **UPDDISTR**;
   - o **UPDDISTR** é o atualizador de dicionário padrão da TOTVS: ele lê o `sdfbra.txt` da pasta Systemload.
4. **Nunca** criar ou alterar a tabela direto no banco.

## 11. Exemplo com dados simulados

> Dados **fictícios** do Hospital Modelo: códigos, centros de custo e números inventados; materiais genéricos, comuns em qualquer centro cirúrgico.

**Armazéns (NNR):** `01` Almoxarifado central · `02` Farmácia
**Centros de custo (CTT):** `110201` Centro Cirúrgico Geral · `110301` Centro Obstétrico

**ZZ1: capa**

| ZZ1_FILIAL | ZZ1_COD | ZZ1_DESC | ZZ1_ESPEC | ZZ1_CC | ZZ1_MSBLQL |
|---|---|---|---|---|---|
| *(branco: compartilhada nos 3 níveis)* | 000001 | Kit cesariana | Obstetrícia | 110301 | 2 (não) |

**ZZ2: itens**

| ZZ2_COD | ZZ2_ITEM | ZZ2_PRODUT | ZZ2_DESC *(virtual)* | ZZ2_LOCAL | ZZ2_QUANT |
|---|---|---|---|---|---|
| 000001 | 001 | MAT000101 | Luva cirúrgica estéril nº 7,5 (par) | 01 | 6 |
| 000001 | 002 | MAT000102 | Compressa cirúrgica 45 x 50 cm | 01 | 10 |
| 000001 | 003 | MAT000103 | Gaze estéril 7,5 x 7,5 cm (pacote com 10) | 01 | 5 |
| 000001 | 004 | MAT000104 | Fio de sutura absorvível 1-0 | 01 | 3 |
| 000001 | 005 | MAT000105 | Lâmina de bisturi nº 22 | 01 | 2 |
| 000001 | 006 | MAT000106 | Sonda vesical de demora 2 vias nº 14 | 01 | 1 |
| 000001 | 007 | MED000201 | Clorexidina degermante 2% 100 mL | 02 | 1 |

**ZZ3: uma requisição**

| ZZ3_FILIAL | ZZ3_NUM | ZZ3_DATA | ZZ3_KIT | ZZ3_QTDKIT | ZZ3_CC | ZZ3_CIRURG | ZZ3_USER | ZZ3_DOC |
|---|---|---|---|---|---|---|---|---|
| 01 | 000001 | 03/12/2026 | 000001 | 1 | 110301 | CIR2026004512 | 000123 | 000004512 |

**Lendo pela lógica:**
- O kit 000001 diz o que **deve** sair para uma cesariana: as 7 linhas da ZZ2.
- A requisição 000001 diz o que **aconteceu**: em 03/12, um kit foi para a cirurgia CIR2026004512, com custo no Centro Obstétrico, e gerou o documento 000004512 na SD3.
- Cada linha dessa SD3 terá produto, quantidade, lote e validade.

## 12. Perguntas (SX1) e parâmetros (SX6)

Também criados pelo Configurador e levados no mesmo pacote do dicionário.

### SX1: grupos de perguntas

O nome do grupo é o nome do fonte. As respostas chegam ao código em `MV_PAR01`, `MV_PAR02`...

**HMEST002 (requisição de kit, Sprint 3)**

| Ordem | Pergunta | Tipo | Tam. | Variável | F3 |
|---|---|---|---|---|---|
| 01 | Kit? | C | 6 | MV_PAR01 | ZZ1 |
| 02 | Quantidade de kits? | N | 3 | MV_PAR02 | |
| 03 | Centro de custo? | C | 9 | MV_PAR03 | CTT |
| 04 | Cirurgia? | C | 15 | MV_PAR04 | |

Se o centro de custo ficar em branco, o `U_HMRQKIT` usa o do kit (`ZZ1_CC`).

**HMEST003 (relatório de consumo, Sprint 4)**

| Ordem | Pergunta | Tipo | Tam. | Variável | F3 |
|---|---|---|---|---|---|
| 01 | Data de? | D | 8 | MV_PAR01 | |
| 02 | Data até? | D | 8 | MV_PAR02 | |
| 03 | Centro de custo de? | C | 9 | MV_PAR03 | CTT |
| 04 | Centro de custo até? | C | 9 | MV_PAR04 | CTT |

### SX6: parâmetros do cliente

O TDN diz que, na customização do cliente, o prefixo em geral é `ES`. O nome tem no máximo 10 caracteres. Todos com filial em branco (valem para todas as unidades).

| Parâmetro | Tipo | Conteúdo padrão | Para que serve | Usado em |
|---|---|---|---|---|
| `ES_HMTMREQ` | C | `501` | Tipo de movimento (SF5) da requisição de kit. Tem que ser de saída (501 a 998) | `U_HMRQKIT` |
| `ES_HMVLDCC` | L | `.T.` | Liga/desliga a validação de centro de custo no ponto de entrada, sem recompilar | `MT241TOK` |
| `ES_HMMAIL` | C | `almoxarifado@hospitalmodelo.example` | Destinatários do alerta, separados por `;` | job `HMEST004` |
| `ES_HMDIASV` | N | `30` | Com quantos dias de antecedência avisar lote perto de vencer | job `HMEST004` |

O código sempre lê com `SuperGetMV("ES_...", .F., <padrão>)`: se o parâmetro não existir, usa o padrão em vez de parar.

### Configuração do padrão que o projeto pressupõe

- **SF5:** a TM `501` (ou a do `ES_HMTMREQ`) cadastrada como requisição (`R`).
- **CTT:** centros de custo dos setores como **analíticos** (`CTT_CLASSE = 2`).
- **Rastreabilidade:** `MV_RASTRO = S` e os produtos com lote com `B1_RASTRO = L`.

## Resumo para a banca (em 30 segundos)

> "Criei três tabelas na família Z, que o TDN reserva para o cliente.
> A ZZ1 e a ZZ2 são a receita do kit, em capa e itens, compartilhadas nos três níveis porque o protocolo é único no hospital.
> A ZZ3 é o registro do que foi requisitado para cada cirurgia; é exclusiva porque estoque é por filial.
> A descrição do produto no item é virtual, para não duplicar a SB1.
> As validações estão no Val. Usuário, porque o Val. Sistema é da TOTVS.
> A numeração fica no código, com GetSXENum, ConfirmSX8 e RollBackSX8, porque o TDN não recomenda GetSXENum no inicializador.
> Lote e validade ficam na SD3, e a ZZ3 só aponta para o documento.
> Tudo pelo dicionário, levado para produção com pacote, nunca direto no banco."
