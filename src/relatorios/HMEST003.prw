#Include "PROTHEUS.CH"

/*/{Protheus.doc} HMEST003
Relatorio de consumo de materiais por centro de custo (setor), em TReport.
Pergunta ao usuario o periodo e a faixa de centros de custo (grupo HMEST003 no SX1),
soma as requisicoes da SD3 por centro de custo e produto, e totaliza o custo
por centro de custo e no fim do relatorio.

Por que SD3 e nao ZZ3? Porque o consumo REAL esta na SD3: ela tem tudo o que saiu,
inclusive requisicoes feitas fora do kit. A ZZ3 so diz qual kit foi para qual cirurgia.

Projeto de estudo "Hospital Modelo" (hospital ficticio). Nao compilado:
cada funcao foi conferida no TDN (links em docs/04-fontes-tdn.md).
Fonte sem acentos de proposito: o compilador aceita apenas CP1252.

@type    User Function
@author  Hospital Modelo (projeto de estudo)
@since   05/12/2026
/*/
User Function HMEST003()
    Local oReport := Nil

    Pergunte("HMEST003", .F.)   // .F. = so carrega MV_PAR01..04, sem abrir a tela
                                // (a tela de parametros abre pelo botao do PrintDialog)
    oReport := HMEST03Def()
    oReport:PrintDialog()       // tela padrao do TReport: impressora, planilha, PDF, parametros
Return Nil

/*/{Protheus.doc} HMEST03Def
Define o relatorio: secao, colunas, quebra e totais. Nao le dados.
@return oReport
/*/
Static Function HMEST03Def()
    Local oReport  := Nil
    Local oSection := Nil
    Local oBreak   := Nil
    Local cPicQtd  := "@E 9,999,999.99"
    Local cPicVal  := "@E 999,999,999.99"

    // cNome, cTitulo, cPergunta (vira o botao Parametros), bloco de impressao, descricao
    oReport := TReport():New("HMEST003", "Consumo de materiais por centro de custo", "HMEST003", ;
                             {|oRep| HMEST03Prt(oRep)}, ;
                             "Soma as requisicoes de materiais (SD3) por centro de custo e produto, no periodo informado.")

    // Uma secao, alimentada pela query; as tabelas listadas ajudam a personalizacao pelo usuario
    oSection := TRSection():New(oReport, "Consumo", {"SD3", "SB1", "CTT"})

    // TRCell: secao, nome da coluna (o mesmo nome da coluna da query), alias, titulo, mascara, tamanho
    TRCell():New(oSection, "D3_CC",      "SD3", "C. custo")
    TRCell():New(oSection, "CTT_DESC01", "CTT", "Setor")
    TRCell():New(oSection, "D3_COD",     "SD3", "Material")
    TRCell():New(oSection, "B1_DESC",    "SB1", "Descricao")
    TRCell():New(oSection, "B1_UM",      "SB1", "UM")
    TRCell():New(oSection, "QUANT",      "",    "Quantidade", cPicQtd, 14)
    TRCell():New(oSection, "CUSTO",      "",    "Custo (R$)", cPicVal, 16)

    // Quebra: toda vez que o centro de custo muda, imprime o subtotal
    oBreak := TRBreak():New(oSection, oSection:Cell("D3_CC"), "Total do centro de custo", .F.)

    // Soma do custo: na quebra (por centro de custo) e no fim do relatorio.
    // Quantidade NAO soma: somar luvas com gazes nao significa nada.
    // celula, nome, funcao, quebra, titulo, mascara, formula, total da secao?, total do relatorio?
    TRFunction():New(oSection:Cell("CUSTO"), Nil, "SUM", oBreak, , cPicVal, , .F., .T.)
Return oReport

/*/{Protheus.doc} HMEST03Prt
Le os dados e imprime. O TReport chama este bloco quando o usuario confirma.
@param oReport objeto do relatorio
/*/
Static Function HMEST03Prt(oReport)
    Local oSection  := oReport:Section(1)
    Local cAliasQry := GetNextAlias()
    // Saida manual = TM de 501 a 998 (SF5). O 999 fica de fora: eh o TM reservado dos
    // movimentos automaticos (transferencia entre armazens, consumo de OP), que nao sao consumo do setor.
    Local cTMDe     := "501"
    Local cTMAte    := "998"

    // BeginQuery/EndQuery: a secao passa a ler direto do alias da query
    oSection:BeginQuery()

    BeginSql Alias cAliasQry
        SELECT SD3.D3_CC,
               CTT.CTT_DESC01,
               SD3.D3_COD,
               SB1.B1_DESC,
               SB1.B1_UM,
               SUM(SD3.D3_QUANT)  AS QUANT,
               SUM(SD3.D3_CUSTO1) AS CUSTO
          FROM %table:SD3% SD3
         INNER JOIN %table:SB1% SB1
                 ON SB1.B1_FILIAL = %xfilial:SB1%
                AND SB1.B1_COD    = SD3.D3_COD
                AND SB1.%notDel%
          LEFT JOIN %table:CTT% CTT
                 ON CTT.CTT_FILIAL = %xfilial:CTT%
                AND CTT.CTT_CUSTO  = SD3.D3_CC
                AND CTT.%notDel%
         WHERE SD3.D3_FILIAL  = %xfilial:SD3%
           AND SD3.D3_EMISSAO BETWEEN %exp:DToS(MV_PAR01)% AND %exp:DToS(MV_PAR02)%
           AND SD3.D3_CC      BETWEEN %exp:MV_PAR03% AND %exp:MV_PAR04%
           AND SD3.D3_TM      BETWEEN %exp:cTMDe% AND %exp:cTMAte%
           AND SD3.D3_ESTORNO <> 'S'
           AND SD3.%notDel%
         GROUP BY SD3.D3_CC, CTT.CTT_DESC01, SD3.D3_COD, SB1.B1_DESC, SB1.B1_UM
         ORDER BY SD3.D3_CC, SD3.D3_COD
EndSql
    // EndSql na coluna 1: exigencia do pre-processador (TDN, Embedded SQL)
    // LEFT JOIN na CTT: se o centro de custo nao existir mais, a linha aparece mesmo assim
    // D3_ESTORNO <> 'S': o estorno grava um registro INVERTIDO e marca os DOIS (original e
    // estorno) com D3_ESTORNO = 'S'. O filtro tira o par inteiro: nao foi consumo.
    // TODO: confirmar no TDN se ha devolucoes (TM <= 500) que devam ser descontadas do consumo

    oSection:EndQuery()

    oSection:Print()   // percorre o alias, imprime as linhas, as quebras e os totais
Return Nil
