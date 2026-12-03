#Include "PROTHEUS.CH"

/*/{Protheus.doc} HMEST004
Job diario de alerta de estoque. Sem tela.
Avisa por e-mail:
 - materiais com saldo abaixo do ponto de pedido (B1_EMIN, ou BZ_EMIN conforme MV_ARQPROD);
 - lotes vencidos ainda com saldo e lotes que vencem nos proximos ES_HMDIASV dias.
So LE e AVISA: nao grava nada e nao gera compra (compra publica segue processo formal).
Por isso pode rodar duas vezes sem efeito colateral.

Duas formas de agendar:
 1. Schedule do Protheus (preferida): cadastrar U_HMEST004. Como o fonte tem SchedDef,
    o ambiente (empresa, filial, dicionario) ja chega aberto: NAO chamar RpcSetEnv.
 2. [OnStart] do appserver.ini, chamando U_HMEST04J: ai ninguem abriu o ambiente,
    e o proprio fonte abre (RpcSetEnv) e fecha (RpcClearEnv).

O padrao ja tem um evento de "produtos em ponto de pedido" no EventViewer. Este job
acrescenta os lotes perto de vencer e manda tudo num e-mail so, para quem compra.

Projeto de estudo "Hospital Modelo" (hospital ficticio). Nao compilado:
cada funcao foi conferida no TDN (links em docs/04-fontes-tdn.md).
Fonte sem acentos de proposito: o compilador aceita apenas CP1252.
(No e-mail, os acentos vao como entidades HTML: &aacute;, &ccedil;...)

@type    User Function
@author  Hospital Modelo (projeto de estudo)
@since   06/12/2026
/*/
User Function HMEST004()
    HMEST04Run()
Return Nil

/*/{Protheus.doc} SchedDef
Diz ao Schedule como tratar este fonte.
[1] "P" = processo (nao eh relatorio); [2] grupo de perguntas do SX1 (este job nao tem).
As posicoes 3 a 5 sao so para relatorio.
TODO: confirmar no TDN se o grupo de perguntas pode ir vazio.
/*/
Static Function SchedDef()
Return {"P", ""}

/*/{Protheus.doc} HMEST04J
Entrada para o [OnStart] do appserver.ini, onde o ambiente NAO esta aberto.
TODO: confirmar no TDN como a secao do job no appserver.ini passa parametros (empresa/filial).
@param cEmp empresa
@param cFil filial
/*/
User Function HMEST04J(cEmp, cFil)
    Default cEmp := "01"
    Default cFil := "01"

    RpcSetType(3)   // aparece nos exemplos do TDN antes do RpcSetEnv, com o comentario "nao consome licencas"
    If RpcSetEnv(cEmp, cFil, /*cUser*/, /*cPass*/, "EST", "HMEST04J")
        HMEST04Run()
        RpcClearEnv()   // sempre fechar o ambiente que este fonte abriu
    EndIf
Return Nil

/*/{Protheus.doc} HMEST04Run
O job em si: trava, consulta, avisa, registra, destrava.
/*/
Static Function HMEST04Run()
    Local cTrava    := "HMEST004"
    Local nDias     := 0
    Local aAbaixo   := {}
    Local aLotes    := {}
    Local lEnviou   := .F.

    // Trava por empresa E filial: se o job desta unidade ja estiver rodando, esta chamada sai
    If LockByName(cTrava, .T., .T.)
        nDias   := SuperGetMV("ES_HMDIASV", .F., 30)
        aAbaixo := HMEST04Min()
        aLotes  := HMEST04Ven(nDias)

        If Len(aAbaixo) > 0 .Or. Len(aLotes) > 0
            lEnviou := HMEST04Mail(HMEST04Htm(aAbaixo, aLotes, nDias))
        EndIf

        // FWLogMsg substitui o ConOut: severidade, transacao, grupo, categoria, passo, id, mensagem
        FWLogMsg("INFO", /*cTransactionId*/, "HOSPITALMODELO", "HMEST004", "", "01", ;
                 "Abaixo do ponto de pedido: " + cValToChar(Len(aAbaixo)) + ;
                 " | Lotes vencidos ou vencendo: " + cValToChar(Len(aLotes)) + ;
                 " | E-mail enviado: " + IIf(lEnviou, "sim", "nao"))

        UnLockByName(cTrava, .T., .T.)   // mesmos parametros do LockByName
    Else
        FWLogMsg("WARN", /*cTransactionId*/, "HOSPITALMODELO", "HMEST004", "", "02", ;
                 "Job ja em execucao nesta filial: esta chamada foi ignorada.")
    EndIf
Return Nil

/*/{Protheus.doc} HMEST04Min
Materiais com saldo abaixo do ponto de pedido.
O saldo eh somado de todos os armazens da filial; o ponto de pedido vem de RetFldProd,
que le a SB1 ou a SBZ conforme o MV_ARQPROD (assim o fonte serve aos dois cenarios).
TODO: confirmar no TDN o campo B2_QATU e se o ponto de pedido padrao desconta empenhos
      e soma pedidos de compra em aberto.
@return aRet {{cProduto, cDescricao, cUM, nSaldo, nPontoPedido}, ...}
/*/
Static Function HMEST04Min()
    Local aRet      := {}
    Local cAliasQry := GetNextAlias()
    Local nPonto    := 0

    BeginSql Alias cAliasQry
        SELECT SB2.B2_COD,
               SB1.B1_DESC,
               SB1.B1_UM,
               SUM(SB2.B2_QATU) AS SALDO
          FROM %table:SB2% SB2
         INNER JOIN %table:SB1% SB1
                 ON SB1.B1_FILIAL = %xfilial:SB1%
                AND SB1.B1_COD    = SB2.B2_COD
                AND SB1.B1_MSBLQL <> '1'
                AND SB1.%notDel%
         WHERE SB2.B2_FILIAL = %xfilial:SB2%
           AND SB2.%notDel%
         GROUP BY SB2.B2_COD, SB1.B1_DESC, SB1.B1_UM
         ORDER BY SB2.B2_COD
EndSql

    While !(cAliasQry)->(Eof())
        nPonto := RetFldProd((cAliasQry)->B2_COD, "B1_EMIN")   // SB1 ou SBZ, conforme MV_ARQPROD
        If nPonto > 0 .And. (cAliasQry)->SALDO < nPonto
            AAdd(aRet, {(cAliasQry)->B2_COD, (cAliasQry)->B1_DESC, (cAliasQry)->B1_UM, (cAliasQry)->SALDO, nPonto})
        EndIf
        (cAliasQry)->(DbSkip())
    EndDo
    (cAliasQry)->(DbCloseArea())
Return aRet

/*/{Protheus.doc} HMEST04Ven
Lotes com saldo que ja venceram ou vencem ate hoje + nDias.
Lote vencido com saldo tambem entra: ele precisa sair da prateleira.
O job usa a data do servidor (Date()), nao a data-base de um usuario.
@param  nDias  antecedencia do aviso (ES_HMDIASV)
@return aRet   {{cProduto, cDescricao, cLocal, cLote, dValidade, nSaldo}, ...}
/*/
Static Function HMEST04Ven(nDias)
    Local aRet      := {}
    Local cAliasQry := GetNextAlias()
    Local cLimite   := DToS(Date() + nDias)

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

/*/{Protheus.doc} HMEST04Htm
Monta o corpo do e-mail em HTML (tabelas simples, que qualquer leitor de e-mail mostra).
@return cHtml
/*/
Static Function HMEST04Htm(aAbaixo, aLotes, nDias)
    Local cHtml := ""
    Local cPic  := "@E 999,999,999.99"
    Local cSit  := ""
    Local nI    := 0

    cHtml += "<p>Alerta di&aacute;rio de estoque do Hospital Modelo (" + DToC(Date()) + ").</p>"
    cHtml += "<p>Este e-mail s&oacute; avisa. A compra segue o processo do hospital.</p>"

    If Len(aAbaixo) > 0
        cHtml += "<h3>Abaixo do ponto de pedido (" + cValToChar(Len(aAbaixo)) + ")</h3>"
        cHtml += '<table border="1" cellpadding="4" cellspacing="0">'
        cHtml += "<tr><th>Material</th><th>Descri&ccedil;&atilde;o</th><th>UM</th><th>Saldo</th><th>Ponto de pedido</th></tr>"
        For nI := 1 To Len(aAbaixo)
            cHtml += "<tr><td>" + AllTrim(aAbaixo[nI][1]) + "</td><td>" + AllTrim(aAbaixo[nI][2]) + ;
                     "</td><td>" + AllTrim(aAbaixo[nI][3]) + ;
                     '</td><td align="right">' + AllTrim(Transform(aAbaixo[nI][4], cPic)) + ;
                     '</td><td align="right">' + AllTrim(Transform(aAbaixo[nI][5], cPic)) + "</td></tr>"
        Next nI
        cHtml += "</table>"
    EndIf

    If Len(aLotes) > 0
        cHtml += "<h3>Lotes vencidos ou vencendo em at&eacute; " + cValToChar(nDias) + " dias (" + cValToChar(Len(aLotes)) + ")</h3>"
        cHtml += '<table border="1" cellpadding="4" cellspacing="0">'
        cHtml += "<tr><th>Material</th><th>Descri&ccedil;&atilde;o</th><th>Armaz&eacute;m</th><th>Lote</th><th>Validade</th><th>Saldo</th><th>Situa&ccedil;&atilde;o</th></tr>"
        For nI := 1 To Len(aLotes)
            cSit := IIf(aLotes[nI][5] < Date(), "<b>VENCIDO: retirar</b>", "vence em " + cValToChar(aLotes[nI][5] - Date()) + " dia(s)")
            cHtml += "<tr><td>" + AllTrim(aLotes[nI][1]) + "</td><td>" + AllTrim(aLotes[nI][2]) + ;
                     "</td><td>" + aLotes[nI][3] + "</td><td>" + AllTrim(aLotes[nI][4]) + ;
                     "</td><td>" + DToC(aLotes[nI][5]) + ;
                     '</td><td align="right">' + AllTrim(Transform(aLotes[nI][6], cPic)) + ;
                     "</td><td>" + cSit + "</td></tr>"
        Next nI
        cHtml += "</table>"
    EndIf
Return cHtml

/*/{Protheus.doc} HMEST04Mail
Envia o e-mail com o servidor configurado no padrao (parametros MV_REL*).
Destinatarios no ES_HMMAIL, separados por ponto e virgula.
TMailManager e TMailMessage devolvem 0 quando da certo.
TODO: confirmar no TDN o uso de SSL/TLS conforme o servidor de e-mail do hospital.
@param  cHtml corpo do e-mail
@return lOk   .T. se enviou
/*/
Static Function HMEST04Mail(cHtml)
    Local oServer := TMailManager():New()
    Local oMsg    := TMailMessage():New()
    Local cServ   := AllTrim(SuperGetMV("MV_RELSERV", .F., ""))   // servidor SMTP (pode trazer :porta)
    Local cConta  := AllTrim(SuperGetMV("MV_RELACNT", .F., ""))
    Local cSenha  := AllTrim(SuperGetMV("MV_RELPSW",  .F., ""))
    Local lAuth   := SuperGetMV("MV_RELAUTH", .F., .F.)           // servidor exige autenticacao?
    Local cDe     := AllTrim(SuperGetMV("MV_RELFROM", .F., cConta))
    Local cPara   := AllTrim(SuperGetMV("ES_HMMAIL",  .F., ""))
    Local nPorta  := 25
    Local nErro   := 0
    Local lConect := .F.
    Local lOk     := .F.

    If Empty(cServ) .Or. Empty(cPara)
        FWLogMsg("ERROR", /*cTransactionId*/, "HOSPITALMODELO", "HMEST004", "", "03", ;
                 "Servidor de e-mail (MV_RELSERV) ou destinatarios (ES_HMMAIL) nao configurados.")
    Else
        If ":" $ cServ   // "smtp.exemplo:587" -> servidor e porta separados
            nPorta := Val(SubStr(cServ, At(":", cServ) + 1))
            cServ  := Left(cServ, At(":", cServ) - 1)
        EndIf

        // Init(servidor POP/IMAP, servidor SMTP, conta, senha, porta POP, porta SMTP)
        // O primeiro vai vazio: este job so ENVIA.
        oServer:Init("", cServ, cConta, cSenha, 0, nPorta)
        oServer:SetSMTPTimeout(60)

        nErro   := oServer:SmtpConnect()
        lConect := (nErro == 0)
        If lConect .And. lAuth
            nErro := oServer:SMTPAuth(cConta, cSenha)
        EndIf

        If nErro == 0
            oMsg:Clear()
            oMsg:cFrom    := cDe
            oMsg:cTo      := cPara
            oMsg:cSubject := "Hospital Modelo - alerta de estoque " + DToC(Date())
            oMsg:cBody    := cHtml
            nErro := oMsg:Send(oServer)
            lOk   := (nErro == 0)
        EndIf

        If lConect
            oServer:SmtpDisconnect()
        EndIf

        If !lOk
            FWLogMsg("ERROR", /*cTransactionId*/, "HOSPITALMODELO", "HMEST004", "", "04", ;
                     "Falha no envio do e-mail. Codigo de retorno: " + cValToChar(nErro))
        EndIf
    EndIf
Return lOk
