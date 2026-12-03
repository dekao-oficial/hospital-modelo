#Include "PROTHEUS.CH"
#Include "FWMVCDEF.CH"

/*/{Protheus.doc} HMEST001
Cadastro de kits cirurgicos em MVC.
Capa (ZZ1) + itens (ZZ2), ligados pelo codigo do kit.

Projeto de estudo "Hospital Modelo" (hospital ficticio). Nao compilado:
cada funcao foi conferida no TDN (links em docs/04-fontes-tdn.md).
Fonte sem acentos de proposito: o compilador aceita apenas CP1252.

@type    User Function
@author  Hospital Modelo (projeto de estudo)
@since   03/12/2026
/*/
User Function HMEST001()
    Local oBrowse := FWMBrowse():New()   // browse = a lista de registros da tela inicial

    oBrowse:SetAlias("ZZ1")              // a lista mostra a CAPA dos kits
    oBrowse:SetDescription("Kits cirurgicos")

    // Legenda: bolinha vermelha para kit bloqueado (campo reservado _MSBLQL: 1=Sim, 2=Nao)
    oBrowse:AddLegend("ZZ1_MSBLQL == '1'", "RED",   "Bloqueado")
    oBrowse:AddLegend("ZZ1_MSBLQL <> '1'", "GREEN", "Ativo")

    oBrowse:Activate()                   // desenha a tela; o menu vem do MenuDef deste fonte
Return Nil

/*/{Protheus.doc} MenuDef
Botoes do browse. Cada botao abre a ViewDef deste fonte em uma operacao.
No MENU: 2=Visualizar, 3=Incluir, 4=Alterar, 5=Excluir (no MODELO, visualizar eh 1).
O TDN pede MenuDef simples: sem condicional, sem tela e sem ler dicionario.
Alternativa de uma linha: Return FWMVCMenu("HMEST001")
/*/
Static Function MenuDef()
    Local aRotina := {}

    ADD OPTION aRotina TITLE "Visualizar" ACTION "VIEWDEF.HMEST001" OPERATION 2 ACCESS 0
    ADD OPTION aRotina TITLE "Incluir"    ACTION "VIEWDEF.HMEST001" OPERATION 3 ACCESS 0
    ADD OPTION aRotina TITLE "Alterar"    ACTION "VIEWDEF.HMEST001" OPERATION 4 ACCESS 0
    ADD OPTION aRotina TITLE "Excluir"    ACTION "VIEWDEF.HMEST001" OPERATION 5 ACCESS 0
Return aRotina

/*/{Protheus.doc} ModelDef
MODELO = os dados e as regras (nao tem tela).
- ZZ1MASTER: formulario da capa (um registro).
- ZZ2DETAIL: grid dos itens (varias linhas), "filho" da capa.
O ID do modelo (HMEST01M) eh diferente do nome do fonte, como o TDN exige
para User Function. Um ponto de entrada MVC deste cadastro teria o nome HMEST01M.
/*/
Static Function ModelDef()
    Local oStruZZ1 := FWFormStruct(1, "ZZ1")   // 1 = estrutura de MODELO (campos, validacoes, inicializadores)
    Local oStruZZ2 := FWFormStruct(1, "ZZ2")
    Local oModel   := Nil

    // Codigo do kit: numeracao automatica, definida no MODELO e nao no dicionario.
    // O TDN nao recomenda GetSXENum direto no inicializador padrao (X3_RELACAO).
    // Aqui o bloco so roda quando ESTE modelo cria um registro novo (inclusao).
    // Nao passamos bCancel proprio: o padrao (FWFormCancel) devolve o numero se o usuario cancelar.
    // TODO: confirmar no TDN que o FWFormCommit confirma a reserva (ConfirmSX8) ao gravar.
    oStruZZ1:SetProperty("ZZ1_COD", MODEL_FIELD_INIT, {|| GetSXENum("ZZ1", "ZZ1_COD")})
    oStruZZ1:SetProperty("ZZ1_COD", MODEL_FIELD_WHEN, {|| .F.})   // ninguem digita o codigo

    // Descricao do produto (campo virtual): inicializador definido no modelo.
    // A variavel INCLUI nao eh garantida no MVC (o TDN mostra erro "variable does not exist"),
    // entao a funcao usa a operacao do modelo.
    oStruZZ2:SetProperty("ZZ2_DESC", MODEL_FIELD_INIT, {|| HMEST01Des()})

    // cID, bPre, bPos (validacao final), bCommit (padrao), bCancel (padrao)
    oModel := MPFormModel():New("HMEST01M", /*bPre*/, {|oMdl| HMEST01Pos(oMdl)})

    oModel:AddFields("ZZ1MASTER", /*cOwner*/, oStruZZ1)

    // Grid dos itens: dono = ZZ1MASTER; bLinePost valida cada linha ao sair dela
    oModel:AddGrid("ZZ2DETAIL", "ZZ1MASTER", oStruZZ2, /*bLinePre*/, {|oGrid, nLinha| HMEST01Lin(oGrid, nLinha)})

    // Relacao capa x itens: ZZ2_FILIAL = xFilial("ZZ2") e ZZ2_COD = ZZ1_COD.
    // O MVC usa isso para LER os itens do kit e para GRAVAR o codigo do kit em cada item.
    oModel:SetRelation("ZZ2DETAIL", {{"ZZ2_FILIAL", 'xFilial("ZZ2")'}, {"ZZ2_COD", "ZZ1_COD"}}, ZZ2->(IndexKey(1)))

    // O mesmo material nao pode aparecer em duas linhas do mesmo kit
    oModel:GetModel("ZZ2DETAIL"):SetUniqueLine({"ZZ2_PRODUT"})

    // Chave primaria (necessaria quando o X2_UNICO nao estiver preenchido no SX2)
    oModel:SetPrimaryKey({"ZZ1_FILIAL", "ZZ1_COD"})

    oModel:SetDescription("Kits cirurgicos")
    oModel:GetModel("ZZ1MASTER"):SetDescription("Kit")
    oModel:GetModel("ZZ2DETAIL"):SetDescription("Materiais do kit")
Return oModel

/*/{Protheus.doc} ViewDef
VISAO = a tela. Nao tem regra: so diz o que aparece e onde.
Carrega o MODELO deste mesmo fonte e desenha capa em cima (30%) e grid embaixo (70%).
/*/
Static Function ViewDef()
    Local oModel   := FWLoadModel("HMEST001")   // reaproveita o ModelDef: regra em um lugar so
    Local oStruZZ1 := FWFormStruct(2, "ZZ1")    // 2 = estrutura de VISAO (ordem, pastas, titulos)
    Local oStruZZ2 := FWFormStruct(2, "ZZ2")
    Local oView    := FWFormView():New()

    oStruZZ2:RemoveField("ZZ2_COD")   // o codigo do kit ja aparece na capa; no grid seria repeticao

    oView:SetModel(oModel)
    oView:AddField("VIEW_ZZ1", oStruZZ1, "ZZ1MASTER")   // formulario ligado ao submodelo da capa
    oView:AddGrid("VIEW_ZZ2",  oStruZZ2, "ZZ2DETAIL")   // grid ligado ao submodelo dos itens

    oView:CreateHorizontalBox("SUPERIOR", 30)
    oView:CreateHorizontalBox("INFERIOR", 70)
    oView:SetOwnerView("VIEW_ZZ1", "SUPERIOR")
    oView:SetOwnerView("VIEW_ZZ2", "INFERIOR")

    oView:AddIncrementField("VIEW_ZZ2", "ZZ2_ITEM")     // item 001, 002... automatico
    oView:EnableTitleView("VIEW_ZZ2", "Materiais do kit")
Return oView

/*/{Protheus.doc} HMEST01Lin
Validacao de LINHA do grid (bLinePost): roda quando o usuario sai da linha.
@param oGrid  submodelo do grid (FWFormGridModel)
@param nLinha numero da linha
@return lOk   .T. libera a linha; .F. segura o usuario nela
/*/
Static Function HMEST01Lin(oGrid, nLinha)
    Local lOk := .T.

    // Linha apagada nao precisa de validacao
    If !oGrid:IsDeleted() .And. oGrid:GetValue("ZZ2_QUANT") <= 0
        // Help eh capturado pelo MVC e vira erro do modelo (tambem funciona sem tela)
        Help(,, "HMQTDZERO",, "Informe uma quantidade maior que zero para o material.", 1, 0)
        lOk := .F.
    EndIf
Return lOk

/*/{Protheus.doc} HMEST01Pos
Validacao FINAL do modelo (bPos): roda no botao Confirmar.
- Inclusao/alteracao: o kit precisa de pelo menos um material.
- Exclusao: kit ja usado em requisicao nao pode ser excluido (deve ser BLOQUEADO).
@param  oModel modelo inteiro
@return lOk
/*/
Static Function HMEST01Pos(oModel)
    Local lOk       := .T.
    Local nOper     := oModel:GetOperation()
    Local oGrid     := oModel:GetModel("ZZ2DETAIL")
    Local aSaveRows := FWSaveRows()   // guarda a linha posicionada dos grids
    Local nLinha    := 0
    Local nAtivas   := 0

    If nOper == MODEL_OPERATION_INSERT .Or. nOper == MODEL_OPERATION_UPDATE
        For nLinha := 1 To oGrid:Length()
            oGrid:GoLine(nLinha)
            If !oGrid:IsDeleted()
                nAtivas++
            EndIf
        Next nLinha

        If nAtivas == 0
            Help(,, "HMKITVAZIO",, "O kit precisa ter pelo menos um material.", 1, 0)
            lOk := .F.
        EndIf

    ElseIf nOper == MODEL_OPERATION_DELETE
        If HMEST01Uso(oModel:GetValue("ZZ1MASTER", "ZZ1_COD"))
            Help(,, "HMKITUSADO",, "Kit ja usado em requisicoes. Bloqueie o kit em vez de excluir.", 1, 0)
            lOk := .F.
        EndIf
    EndIf

    FWRestRows(aSaveRows)   // devolve o grid para a linha em que estava
Return lOk

/*/{Protheus.doc} HMEST01Uso
O kit ja foi requisitado em alguma unidade?
@param  cKit codigo do kit
@return lUsado
/*/
Static Function HMEST01Uso(cKit)
    Local lUsado    := .F.
    Local cAliasQry := GetNextAlias()   // alias temporario com nome unico

    // SEM filtro de filial de proposito: a ZZ1 eh compartilhada (vale para todas as
    // unidades) e a ZZ3 eh exclusiva, entao o kit pode ter sido usado em qualquer filial.
    BeginSql Alias cAliasQry
        SELECT COUNT(*) AS QTD
          FROM %table:ZZ3% ZZ3
         WHERE ZZ3.ZZ3_KIT = %exp:cKit%
           AND ZZ3.%notDel%
EndSql
    // EndSql na coluna 1: exigencia do pre-processador (TDN, Embedded SQL)

    lUsado := (cAliasQry)->QTD > 0
    (cAliasQry)->(DbCloseArea())   // sempre fechar o alias da query
Return lUsado

/*/{Protheus.doc} HMEST01Des
Inicializador do campo virtual ZZ2_DESC (descricao do produto).
Na inclusao ainda nao ha produto: a descricao chega pelo gatilho (SX7) do ZZ2_PRODUT.
Nas outras operacoes, busca o nome atual na SB1 (nao duplica dado).
Linha NOVA numa alteracao tambem comeca vazia: a ZZ2 posicionada eh a de outra linha,
e a descricao sairia errada ate o produto ser digitado.
TODO: confirmar no TDN que o grid posiciona a ZZ2 em cada registro ao carregar
      (indicio: parametro cAliasReal de FWLoadByAlias, "para uso real de inicializadores padrao").
@return cDesc
/*/
Static Function HMEST01Des()
    Local cDesc  := ""
    Local oModel := FWModelActive()   // modelo ativo; pode vir Nil, por isso o teste abaixo
    Local oGrid  := Nil

    If oModel <> Nil .And. oModel:GetOperation() <> MODEL_OPERATION_INSERT
        oGrid := oModel:GetModel("ZZ2DETAIL")
        // IsInserted() = a linha atual do grid foi criada agora (AddLine), ainda nao esta no banco
        If oGrid == Nil .Or. !oGrid:IsInserted()
            cDesc := Posicione("SB1", 1, xFilial("SB1") + ZZ2->ZZ2_PRODUT, "B1_DESC")
        EndIf
    EndIf
Return cDesc
