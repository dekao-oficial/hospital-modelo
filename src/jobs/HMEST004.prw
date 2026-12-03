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
Diz ao Schedule como tratar este fonte (TDN, pageId 36800166):
[1] "P" = processo ("R" seria relatorio);
[2] grupo de perguntas do SX1: sem perguntas, o exemplo oficial manda passar "PARAMDEF";
[3] alias, [4] ordens e [5] titulo: so para relatorio, vao vazios.
/*/
Static Function SchedDef()
Return {"P", "PARAMDEF", "", {}, ""}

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
        aAbaixo := U_HMALEMIN()        // consultas na HMESTLIB: as mesmas da API de alertas
        aLotes  := U_HMALEVEN(nDias)

        If Len(aAbaixo) > 0 .Or. Len(aLotes) > 0
            lEnviou := HMEST04Eml(HMEST04Htm(aAbaixo, aLotes, nDias))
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

/*/{Protheus.doc} HMEST04Eml
Envia o e-mail com o servidor configurado no padrao (parametros MV_REL*).
Destinatarios no ES_HMMAIL, separados por ponto e virgula.
TMailManager e TMailMessage devolvem 0 quando da certo.
TODO: confirmar no TDN o uso de SSL/TLS conforme o servidor de e-mail do hospital.
@param  cHtml corpo do e-mail
@return lOk   .T. se enviou
/*/
Static Function HMEST04Eml(cHtml)
    Local oServer := TMailManager():New()
    Local oMsg    := TMailMessage():New()
    Local cServ   := AllTrim(SuperGetMV("MV_RELSERV", .F., ""))   // servidor SMTP (pode trazer :porta)
    Local cConta  := AllTrim(SuperGetMV("MV_RELACNT", .F., ""))
    Local cSenha  := AllTrim(SuperGetMV("MV_RELPSW",  .F., ""))
    Local lAuth   := SuperGetMV("MV_RELAUTH", .F., .F.)           // servidor exige autenticacao?
    Local cDe     := AllTrim(SuperGetMV("MV_RELFROM", .F., ""))
    Local cPara   := AllTrim(SuperGetMV("ES_HMMAIL",  .F., ""))
    Local nPorta  := 25
    Local nErro   := 0
    Local lConect := .F.
    Local lOk     := .F.

    // O padrao do SuperGetMV so vale quando o parametro NAO existe. O MV_RELFROM costuma
    // existir em branco: sem este teste, o remetente iria vazio e o envio falharia todo dia.
    If Empty(cDe)
        cDe := cConta
    EndIf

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
