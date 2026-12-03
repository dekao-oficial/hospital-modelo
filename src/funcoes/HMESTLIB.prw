#Include "PROTHEUS.CH"

/*/{Protheus.doc} HMESTLIB
Biblioteca do projeto: regras usadas por mais de um fonte.
- U_HMVLDCC: o centro de custo pode receber consumo?
  Usada pela requisicao (HMRQKIT), pela API e pelo ponto de entrada MT241TOK.
- U_HMLOTES: lotes disponiveis de um produto, em ordem FEFO.
  Usada pela requisicao (para escolher os lotes) e pela API (para mostrar os lotes).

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
    Else
        // Chave com o tamanho exato do campo. Sem isso, o DbSeek de "1103" acharia o
        // primeiro centro de custo que COMECA com 1103 (ex.: 110301).
        cCC := PadR(cCC, TamSX3("CTT_CUSTO")[1])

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
    Local cHoje     := DToS(dDataBase)     // data no formato do banco: AAAAMMDD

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
