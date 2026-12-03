#Include "PROTHEUS.CH"

/*/{Protheus.doc} MT241TOK
Ponto de entrada da MATA241 (movimentos internos multiplos): validacao final, no Confirmar.
Tambem roda quando a MATA241 eh chamada por MsExecAuto, como no U_HMRQKIT.

Como a TOTVS chama: dentro da MATA241 existe algo como
    If ExistBlock("MT241TOK")
        lRet := ExecBlock("MT241TOK", .F., .F.)
    EndIf
Ou seja: se existir no RPO uma User Function com esse nome, ela roda ali.
TDN: sem parametros; retorno logico (.T. deixa gravar, .F. bloqueia).

Regra do hospital: toda REQUISICAO (TM de saida, 501 a 998) precisa de um centro de
custo analitico e ativo, para o consumo cair no setor certo. Vale para QUALQUER
requisicao feita na MATA241, nao so as de kit. A regra eh a mesma do HMRQKIT:
os dois chamam U_HMVLDCC.

Cuidados:
- So pode existir UM MT241TOK no RPO. Se o cliente ja tiver um, a regra entra nele.
- Liga/desliga pelo parametro ES_HMVLDCC, sem recompilar.
- Se nao achar as variaveis do cabecalho, NAO bloqueia (so registra no log):
  o PE roda em toda requisicao do hospital, e um erro aqui pararia o almoxarifado.

Projeto de estudo "Hospital Modelo" (hospital ficticio). Nao compilado.
Fonte sem acentos de proposito: o compilador aceita apenas CP1252.

@type    User Function
@author  Hospital Modelo (projeto de estudo)
@since   04/12/2026
@return  lRet  .T. permite gravar; .F. bloqueia
/*/
User Function MT241TOK()
    Local lRet := .T.
    Local aVld := {}

    If SuperGetMV("ES_HMVLDCC", .F., .T.)
        // TM e centro de custo do CABECALHO da MATA241: variaveis cTM e cCC.
        // Conferido no TDN de forma indireta: um log de MsExecAuto da MATA241 mostra o cabecalho
        // como cDocumento, cTM, cCC e dA241Data, e o exemplo do PE MTA241PCO le e altera cTm.
        // O TDN nao diz que sao Private, por isso o Type(): devolve "U" se a variavel nao existir,
        // e o PE nao derruba a rotina.
        If Type("cTM") == "C" .And. Type("cCC") == "C"
            If cTM > "500"   // so saidas (requisicoes); entradas nao precisam desta regra
                aVld := U_HMVLDCC(cCC)
                If !aVld[1]
                    // Na tela, o usuario ve a mensagem; no MsExecAuto, ela vai para o log (GetAutoGRLog)
                    Help(,, "HMCCREQ",, aVld[2], 1, 0)
                    lRet := .F.
                EndIf
            EndIf
        Else
            // Nao bloqueia, mas deixa rastro para o suporte
            FWLogMsg("WARN", /*cTransactionId*/, "HOSPITALMODELO", "MT241TOK", "", "01", ;
                     "Variaveis do cabecalho nao encontradas: validacao de centro de custo nao executada.")
        EndIf
    EndIf
Return lRet
