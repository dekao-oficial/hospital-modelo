#Include "PROTHEUS.CH"

/*/{Protheus.doc} HMESTLIB
Biblioteca do projeto: regras usadas por mais de um fonte.
- U_HMVLDCC: o centro de custo pode receber consumo?
  Usada pela requisicao (HMRQKIT), pela API e pelo ponto de entrada MT241TOK.
- U_HMLOTES: lotes disponiveis de um produto, em ordem FEFO.
  Usada pela requisicao (para escolher os lotes) e pela API (para mostrar os lotes).
- U_HMALEMIN e U_HMALEVEN: as consultas de alerta (ponto de pedido e validade).
  Usadas pelo job HMEST004 (e-mail) e pela API (tela de alertas do app).

Regra em um lugar so: se a regra mudar, muda aqui e vale para todos.

Projeto de estudo "Hospital Modelo" (hospital ficticio). Nao compilado:
cada funcao foi conferida no TDN (links em docs/04-fontes-tdn.md).
Fonte sem acentos de proposito: o compilador aceita apenas CP1252.

@author  Hospital Modelo (projeto de estudo)
@since   04/12/2026
/*/

/*/{Protheus.doc} HMVLDCC
O centro de custo pode receber consumo?
Regra do hospital: existe na CTT, eh ANALITICO (CTT_CLASSE = 2) e nao esta bloqueado (CTT_BLOQ = 1).
Centro de custo SINTETICO eh so um agrupador (ex.: "Centro Cirurgico" somando as salas)
e nao recebe lancamento.
@type   User Function
@param  cCC   codigo do centro de custo
@return aRet  {lOk, cMsg}: lOk .T. = pode usar; cMsg = motivo quando nao pode
/*/
User Function HMVLDCC(cCC)
    Local aArea    := GetArea()          // area (tabela) em uso por quem chamou
    Local aAreaCTT := CTT->(GetArea())   // posicao atual da CTT
    Local lOk      := .F.
    Local cMsg     := ""

    Default cCC := ""                    // se vier Nil, vira texto vazio

    If Empty(cCC)
        cMsg := "Informe o centro de custo do setor."
    ElseIf Len(AllTrim(cCC)) > TamSX3("CTT_CUSTO")[1]
        // Maior que o campo: nao existe. (O PadR abaixo cortaria o texto e poderia achar OUTRO centro de custo.)
        cMsg := "Centro de custo " + AllTrim(cCC) + " nao existe."
    Else
        // Chave com o tamanho exato do campo. Sem isso, o DbSeek de "1103" acharia o
        // primeiro centro de custo que COMECA com 1103 (ex.: 110301).
        cCC := PadR(AllTrim(cCC), TamSX3("CTT_CUSTO")[1])

        CTT->(DbSetOrder(1))   // indice 1: CTT_FILIAL + CTT_CUSTO
        If !CTT->(DbSeek(xFilial("CTT") + cCC))
            cMsg := "Centro de custo " + AllTrim(cCC) + " nao existe."
        ElseIf CTT->CTT_CLASSE <> "2"
            cMsg := "Centro de custo " + AllTrim(cCC) + " eh sintetico (agrupador). Use um centro de custo analitico."
        ElseIf CTT->CTT_BLOQ == "1"
            cMsg := "Centro de custo " + AllTrim(cCC) + " esta bloqueado."
        Else
            lOk := .T.
        EndIf
    EndIf

    // Devolve tudo como estava: primeiro a CTT, por ultimo a area de quem chamou
    RestArea(aAreaCTT)
    RestArea(aArea)
Return {lOk, cMsg}

/*/{Protheus.doc} HMLOTES
Lotes disponiveis de um produto num armazem, em ordem FEFO
(First Expired, First Out: o que vence primeiro sai primeiro).
Lote VENCIDO nao entra: material vencido nao pode chegar ao paciente.
@type   User Function
@param  cProduto  codigo do produto (B1_COD)
@param  cLocal    armazem
@return aLotes    {{cLote, dValidade, nDisponivel}, ...}, do que vence antes para o que vence depois
/*/
User Function HMLOTES(cProduto, cLocal)
    Local aLotes    := {}
    Local cAliasQry := GetNextAlias()      // alias temporario com nome unico
    // Data no formato do banco (AAAAMMDD): a MAIOR entre a data-base e a do servidor.
    // A data-base pode estar no passado (fechamento do mes): com ela, um lote que venceu
    // ONTEM ainda pareceria valido, e o FEFO o ofereceria primeiro.
    Local cHoje     := DToS(IIf(dDataBase > Date(), dDataBase, Date()))

    // Disponivel = saldo - empenho (empenho = o que ja esta reservado para outra saida).
    // A soma por lote eh por seguranca, caso o lote tenha mais de um registro na SB8.
    // TODO: confirmar no TDN a formula oficial de saldo por lote (B8_QEMPPRE, B8_QACLASS).
    BeginSql Alias cAliasQry
        Column B8_DTVALID As Date
        SELECT SB8.B8_LOTECTL,
               SB8.B8_DTVALID,
               SUM(SB8.B8_SALDO - SB8.B8_EMPENHO) AS DISPON
          FROM %table:SB8% SB8
         WHERE SB8.B8_FILIAL  = %xfilial:SB8%
           AND SB8.B8_PRODUTO = %exp:cProduto%
           AND SB8.B8_LOCAL   = %exp:cLocal%
           AND SB8.B8_DTVALID >= %exp:cHoje%
           AND SB8.%notDel%
         GROUP BY SB8.B8_LOTECTL, SB8.B8_DTVALID
        HAVING SUM(SB8.B8_SALDO - SB8.B8_EMPENHO) > 0
         ORDER BY SB8.B8_DTVALID, SB8.B8_LOTECTL
EndSql
    // EndSql na coluna 1: exigencia do pre-processador (TDN, Embedded SQL)
    // Column ... As Date converte o texto AAAAMMDD do banco em data do ADVPL

    While !(cAliasQry)->(Eof())
        AAdd(aLotes, {(cAliasQry)->B8_LOTECTL, (cAliasQry)->B8_DTVALID, (cAliasQry)->DISPON})
        (cAliasQry)->(DbSkip())
    EndDo
    (cAliasQry)->(DbCloseArea())   // sempre fechar o alias da query
Return aLotes

/*/{Protheus.doc} HMALEMIN
Materiais com saldo abaixo do ponto de pedido.
O saldo eh somado de todos os armazens da filial; o ponto de pedido vem de RetFldProd,
que le a SB1 ou a SBZ conforme o MV_ARQPROD (assim o fonte serve aos dois cenarios).
A consulta COMECA pela SB1 (LEFT JOIN na SB2): material que nunca teve entrada nao tem
SB2, e eh justamente o que mais precisa de alerta (saldo zero).
Percorre todos os produtos ativos; para muitos produtos, filtrar por grupo ou tipo.
TODO: confirmar no TDN o campo B2_QATU e se o ponto de pedido padrao desconta empenhos
      e soma pedidos de compra em aberto.
@type   User Function
@return aRet {{cProduto, cDescricao, cUM, nSaldo, nPontoPedido}, ...}
/*/
User Function HMALEMIN()
    Local aRet      := {}
    Local aAreaSB1  := SB1->(GetArea())
    Local cAliasQry := GetNextAlias()
    Local nPonto    := 0

    BeginSql Alias cAliasQry
        SELECT SB1.B1_COD,
               SB1.B1_DESC,
               SB1.B1_UM,
               COALESCE(SUM(SB2.B2_QATU), 0) AS SALDO
          FROM %table:SB1% SB1
          LEFT JOIN %table:SB2% SB2
                 ON SB2.B2_FILIAL = %xfilial:SB2%
                AND SB2.B2_COD    = SB1.B1_COD
                AND SB2.%notDel%
         WHERE SB1.B1_FILIAL = %xfilial:SB1%
           AND SB1.B1_MSBLQL <> '1'
           AND SB1.%notDel%
         GROUP BY SB1.B1_COD, SB1.B1_DESC, SB1.B1_UM
         ORDER BY SB1.B1_COD
EndSql
    // A condicao da SB2 (filial e D_E_L_E_T_) fica no ON, nao no WHERE:
    // no WHERE, ela descartaria as linhas sem SB2 e o LEFT JOIN viraria INNER JOIN.

    SB1->(DbSetOrder(1))   // B1_FILIAL + B1_COD
    While !(cAliasQry)->(Eof())
        // Posiciona a SB1 antes do RetFldProd, por garantia (caso ele leia o registro posicionado)
        SB1->(DbSeek(xFilial("SB1") + (cAliasQry)->B1_COD))
        nPonto := RetFldProd((cAliasQry)->B1_COD, "B1_EMIN")   // SB1 ou SBZ, conforme MV_ARQPROD
        If nPonto > 0 .And. (cAliasQry)->SALDO < nPonto
            AAdd(aRet, {(cAliasQry)->B1_COD, (cAliasQry)->B1_DESC, (cAliasQry)->B1_UM, (cAliasQry)->SALDO, nPonto})
        EndIf
        (cAliasQry)->(DbSkip())
    EndDo
    (cAliasQry)->(DbCloseArea())
    RestArea(aAreaSB1)
Return aRet

/*/{Protheus.doc} HMALEVEN
Lotes com saldo que ja venceram ou vencem ate hoje + nDias.
Lote vencido com saldo tambem entra: ele precisa sair da prateleira.
Usa a data do servidor (Date()), nao a data-base de um usuario.
@type   User Function
@param  nDias  antecedencia do aviso (ES_HMDIASV)
@return aRet   {{cProduto, cDescricao, cLocal, cLote, dValidade, nSaldo}, ...}
/*/
User Function HMALEVEN(nDias)
    Local aRet      := {}
    Local cAliasQry := GetNextAlias()
    Local cLimite   := ""

    Default nDias := SuperGetMV("ES_HMDIASV", .F., 30)
    cLimite := DToS(Date() + nDias)

    BeginSql Alias cAliasQry
        Column B8_DTVALID As Date
        SELECT SB8.B8_PRODUTO,
               SB1.B1_DESC,
               SB8.B8_LOCAL,
               SB8.B8_LOTECTL,
               SB8.B8_DTVALID,
               SUM(SB8.B8_SALDO) AS SALDO
          FROM %table:SB8% SB8
         INNER JOIN %table:SB1% SB1
                 ON SB1.B1_FILIAL = %xfilial:SB1%
                AND SB1.B1_COD    = SB8.B8_PRODUTO
                AND SB1.%notDel%
         WHERE SB8.B8_FILIAL  = %xfilial:SB8%
           AND SB8.B8_DTVALID <= %exp:cLimite%
           AND SB8.%notDel%
         GROUP BY SB8.B8_PRODUTO, SB1.B1_DESC, SB8.B8_LOCAL, SB8.B8_LOTECTL, SB8.B8_DTVALID
        HAVING SUM(SB8.B8_SALDO) > 0
         ORDER BY SB8.B8_DTVALID, SB8.B8_PRODUTO
EndSql
    // Soma por lote: o lote pode ter mais de um registro na SB8 (TDN)

    While !(cAliasQry)->(Eof())
        AAdd(aRet, {(cAliasQry)->B8_PRODUTO, (cAliasQry)->B1_DESC, (cAliasQry)->B8_LOCAL, ;
                    (cAliasQry)->B8_LOTECTL, (cAliasQry)->B8_DTVALID, (cAliasQry)->SALDO})
        (cAliasQry)->(DbSkip())
    EndDo
    (cAliasQry)->(DbCloseArea())
Return aRet
