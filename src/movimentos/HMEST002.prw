#Include "PROTHEUS.CH"

/*/{Protheus.doc} HMEST002
Requisicao de kit cirurgico.
A tela so coleta os dados (perguntas do SX1) e mostra o resultado.
Toda a regra esta em U_HMRQKIT, que a API (Sprint 4) tambem chama.

Projeto de estudo "Hospital Modelo" (hospital ficticio). Nao compilado:
cada funcao foi conferida no TDN (links em docs/04-fontes-tdn.md).
Fonte sem acentos de proposito: o compilador aceita apenas CP1252.

@type    User Function
@author  Hospital Modelo (projeto de estudo)
@since   04/12/2026
/*/
User Function HMEST002()
    Local aRet := {}

    // Pergunte com .T. abre a tela do grupo HMEST002 (SX1) e carrega MV_PAR01 a MV_PAR04.
    // Se o usuario cancelar, nada acontece.
    If Pergunte("HMEST002", .T.)
        // MV_PAR01 = kit | MV_PAR02 = quantidade de kits | MV_PAR03 = centro de custo | MV_PAR04 = cirurgia
        aRet := U_HMRQKIT(MV_PAR01, MV_PAR02, MV_PAR03, MV_PAR04)

        If aRet[1]
            MsgInfo("Requisicao " + aRet[2] + " gerada." + CRLF + ;
                    "Documento de estoque (SD3): " + aRet[3], "Hospital Modelo")
        Else
            MsgStop(aRet[4], "Requisicao nao gerada")
        EndIf
    EndIf
Return Nil

/*/{Protheus.doc} HMRQKIT
Regra de negocio da requisicao de kit. Usada pela tela (HMEST002) e pela API (HMESTAPI).
Nao abre tela: devolve o resultado e quem chamou decide como mostrar.

Passos:
 1. valida (quantidade, cirurgia, kit, centro de custo);
 2. explode o kit nos materiais (ZZ2) e multiplica pela quantidade de kits;
 3. para material com lote, escolhe os lotes por FEFO (U_HMLOTES);
 4. confere o saldo de TUDO antes de gravar e junta as faltas numa mensagem so;
 5. grava numa transacao: SD3 pela rotina padrao MATA241 (MsExecAuto) + ZZ3.
Se qualquer parte da gravacao falhar, nada fica gravado.

@type   User Function
@param  cKit       codigo do kit (ZZ1_COD)
@param  nQtdKit    quantos kits
@param  cCC        centro de custo; vazio = usa o do kit (ZZ1_CC)
@param  cCirurgia  numero da cirurgia (vem do sistema assistencial)
@return aRet       {lOk, cNumZZ3, cDocSD3, cMsg, aDet}
                   aDet = o que saiu, linha a linha: {{cProduto, cLocal, cLote, dValidade, nQtd}, ...}
                   (a API devolve isso ao app, para o enfermeiro ver qual lote pegar)
/*/
User Function HMRQKIT(cKit, nQtdKit, cCC, cCirurgia)
    // Guarda as areas que esta funcao mexe; a area atual (GetArea) fica em primeiro
    // porque sera devolvida por ultimo.
    Local aAreas := {GetArea(), ZZ1->(GetArea()), ZZ2->(GetArea()), SB1->(GetArea()), SB2->(GetArea())}
    Local aRet   := {.F., "", "", "", {}}
    Local aItens := {}    // linhas que vao para a MATA241
    Local aDet   := {}    // as mesmas linhas, num formato simples para quem chamou
    Local aVldCC := {}
    Local cMsg   := ""    // vazio = tudo certo ate aqui
    Local nI     := 0

    Default cKit      := ""
    Default nQtdKit   := 0
    Default cCC       := ""
    Default cCirurgia := ""

    // ---- 1. Validacoes de entrada ----
    // O texto maior que o campo eh RECUSADO antes do PadR: o PadR cortaria "0000012" em "000001"
    // e a requisicao sairia para o kit errado.
    // O limite de 999 kits vem do campo ZZ3_QTDKIT (N 3); fracao de kit nao existe.
    If nQtdKit <= 0
        cMsg := "Informe a quantidade de kits (maior que zero)."
    ElseIf nQtdKit <> Int(nQtdKit)
        cMsg := "A quantidade de kits deve ser um numero inteiro."
    ElseIf nQtdKit > 999
        cMsg := "A quantidade de kits passa do limite (999)."
    ElseIf Empty(cCirurgia)
        cMsg := "Informe o numero da cirurgia."
    ElseIf Len(AllTrim(cCirurgia)) > TamSX3("ZZ3_CIRURG")[1]
        cMsg := "O numero da cirurgia passa de " + cValToChar(TamSX3("ZZ3_CIRURG")[1]) + " caracteres."
    ElseIf Len(AllTrim(cKit)) > TamSX3("ZZ1_COD")[1]
        cMsg := "Kit " + AllTrim(cKit) + " nao encontrado."
    Else
        // Chaves com o tamanho exato do campo (DbSeek com chave curta acha o primeiro que COMECA igual)
        cKit      := PadR(AllTrim(cKit), TamSX3("ZZ1_COD")[1])
        cCirurgia := PadR(AllTrim(cCirurgia), TamSX3("ZZ3_CIRURG")[1])

        ZZ1->(DbSetOrder(1))   // ZZ1_FILIAL + ZZ1_COD
        If !ZZ1->(DbSeek(xFilial("ZZ1") + cKit))
            cMsg := "Kit " + AllTrim(cKit) + " nao encontrado."
        ElseIf ZZ1->ZZ1_MSBLQL == "1"
            cMsg := "Kit " + AllTrim(cKit) + " esta bloqueado."
        Else
            If Empty(cCC)
                cCC := ZZ1->ZZ1_CC   // centro de custo padrao do kit
            EndIf
            aVldCC := U_HMVLDCC(cCC)   // a mesma regra do ponto de entrada MT241TOK (confere tambem o tamanho)
            If !aVldCC[1]
                cMsg := aVldCC[2]
            Else
                cCC := PadR(AllTrim(cCC), TamSX3("D3_CC")[1])
            EndIf
        EndIf
    EndIf

    // ---- 2 a 4. Explosao do kit, FEFO e saldo ----
    If Empty(cMsg)
        cMsg := HMEST02Itn(cKit, nQtdKit, aItens, aDet)   // arrays vao por referencia: a funcao preenche os dois
    EndIf

    // ---- 5. Gravacao ----
    If Empty(cMsg)
        aRet := HMEST02Grv(cKit, nQtdKit, cCC, cCirurgia, aItens)
        If aRet[1]
            AAdd(aRet, aDet)   // 5o elemento: o detalhe do que saiu
        Else
            AAdd(aRet, {})
        EndIf
    Else
        aRet[4] := cMsg
    EndIf

    // Devolve as areas na ordem inversa: a de quem chamou fica por ultimo
    For nI := Len(aAreas) To 1 Step -1
        RestArea(aAreas[nI])
    Next nI
Return aRet

/*/{Protheus.doc} HMEST02Itn
Explode o kit nos materiais e monta as linhas da MATA241.
- Material com lote: divide a quantidade pelos lotes, do que vence antes para o que vence depois (FEFO).
- Material sem lote: confere o saldo do armazem (SB2).
Nao para na primeira falta: junta todas, para a farmacia resolver de uma vez.
@param  cKit     codigo do kit (ZZ1 ja validada)
@param  nQtdKit  quantos kits
@param  aItens   (saida) linhas da MATA241
@param  aDet     (saida) as mesmas linhas: {cProduto, cLocal, cLote, dValidade, nQtd}
@return cMsg     vazio = tudo certo; senao, o motivo
/*/
Static Function HMEST02Itn(cKit, nQtdKit, aItens, aDet)
    Local cMsg    := ""
    Local cFaltas := ""
    Local lRastro := SuperGetMV("MV_RASTRO", .F., "N") == "S"   // rastreabilidade ligada no ambiente?
    Local nDec    := TamSX3("D3_QUANT")[2]   // casas decimais da quantidade na SD3
    Local nQtd    := 0     // quanto ainda falta atender deste material
    Local nUsar   := 0     // quanto sai do lote da vez
    Local nDispon := 0
    Local aLotes  := {}
    Local nL      := 0

    SB1->(DbSetOrder(1))   // B1_FILIAL + B1_COD
    SB2->(DbSetOrder(1))   // B2_FILIAL + B2_COD + B2_LOCAL
    ZZ2->(DbSetOrder(1))   // ZZ2_FILIAL + ZZ2_COD + ZZ2_ITEM
    ZZ2->(DbSeek(xFilial("ZZ2") + cKit))

    // Percorre os itens do kit enquanto for o mesmo kit e nao houver erro de cadastro
    While Empty(cMsg) .And. !ZZ2->(Eof()) .And. ZZ2->(ZZ2_FILIAL + ZZ2_COD) == xFilial("ZZ2") + cKit
        // Round: numero com casas decimais eh guardado em binario e a conta pode deixar "sobra"
        // (0.1 * 3 = 0.30000000000000004). Sem arredondar, sobraria uma falta de quase zero.
        nQtd := Round(ZZ2->ZZ2_QUANT * nQtdKit, nDec)

        If !SB1->(DbSeek(xFilial("SB1") + ZZ2->ZZ2_PRODUT))
            cMsg := "Material " + AllTrim(ZZ2->ZZ2_PRODUT) + " do kit nao existe no cadastro de produtos."
        ElseIf SB1->B1_MSBLQL == "1"
            cMsg := "Material " + AllTrim(ZZ2->ZZ2_PRODUT) + " esta bloqueado."
        ElseIf lRastro .And. SB1->B1_RASTRO == "S"
            cMsg := "Material " + AllTrim(ZZ2->ZZ2_PRODUT) + " controla sublote, que esta versao nao trata."

        ElseIf lRastro .And. SB1->B1_RASTRO == "L"
            // FEFO: percorre os lotes validos, do que vence antes para o que vence depois
            aLotes := U_HMLOTES(ZZ2->ZZ2_PRODUT, ZZ2->ZZ2_LOCAL)
            For nL := 1 To Len(aLotes)
                If nQtd > 0
                    nUsar := Min(nQtd, aLotes[nL][3])   // tudo o que falta ou tudo o que o lote tem
                    AAdd(aItens, HMEST02Lin(ZZ2->ZZ2_PRODUT, SB1->B1_UM, ZZ2->ZZ2_LOCAL, nUsar, aLotes[nL][1]))
                    AAdd(aDet, {ZZ2->ZZ2_PRODUT, ZZ2->ZZ2_LOCAL, aLotes[nL][1], aLotes[nL][2], nUsar})
                    nQtd := Round(nQtd - nUsar, nDec)
                EndIf
            Next nL
            If nQtd > 0
                cFaltas += "- " + AllTrim(ZZ2->ZZ2_PRODUT) + " " + AllTrim(SB1->B1_DESC) + ;
                           ": faltam " + cValToChar(nQtd) + " em lotes dentro da validade" + CRLF
            EndIf

        Else
            // Sem lote: saldo disponivel do armazem
            nDispon := 0
            If SB2->(DbSeek(xFilial("SB2") + ZZ2->ZZ2_PRODUT + ZZ2->ZZ2_LOCAL))
                // TODO: confirmar no TDN a assinatura do SaldoSB2 (saldo disponivel, com a SB2 posicionada)
                nDispon := SaldoSB2()
            EndIf
            If nDispon < nQtd
                cFaltas += "- " + AllTrim(ZZ2->ZZ2_PRODUT) + " " + AllTrim(SB1->B1_DESC) + ;
                           ": pede " + cValToChar(nQtd) + ", disponivel " + cValToChar(nDispon) + CRLF
            Else
                AAdd(aItens, HMEST02Lin(ZZ2->ZZ2_PRODUT, SB1->B1_UM, ZZ2->ZZ2_LOCAL, nQtd, ""))
                AAdd(aDet, {ZZ2->ZZ2_PRODUT, ZZ2->ZZ2_LOCAL, "", CToD(""), nQtd})   // CToD("") = data vazia
            EndIf
        EndIf

        ZZ2->(DbSkip())
    EndDo

    If Empty(cMsg)
        If !Empty(cFaltas)
            cMsg := "Saldo insuficiente:" + CRLF + cFaltas
        ElseIf Len(aItens) == 0
            cMsg := "O kit nao tem materiais."
        ElseIf Len(aItens) > 999
            cMsg := "A requisicao passa de 999 linhas (limite da MATA241). Divida em mais de uma."
        EndIf
    EndIf
Return cMsg

/*/{Protheus.doc} HMEST02Lin
Monta UMA linha da MATA241 no formato da rotina automatica: {campo, valor, Nil}.
@return aLinha
/*/
Static Function HMEST02Lin(cProduto, cUM, cLocal, nQtd, cLote)
    Local aLinha := {}

    AAdd(aLinha, {"D3_COD",   cProduto, Nil})
    AAdd(aLinha, {"D3_UM",    cUM,      Nil})
    AAdd(aLinha, {"D3_QUANT", nQtd,     Nil})
    AAdd(aLinha, {"D3_LOCAL", cLocal,   Nil})
    If !Empty(cLote)
        // TODO: confirmar no TDN se a MATA241 preenche sozinha a validade (D3_DTVALID) a partir do lote
        AAdd(aLinha, {"D3_LOTECTL", cLote, Nil})
    EndIf
Return aLinha

/*/{Protheus.doc} HMEST02Grv
Grava a requisicao: SD3 (rotina padrao MATA241) + ZZ3, tudo numa transacao.
Por que MsExecAuto e nao RecLock na SD3? Porque a MATA241 faz o que o estoque precisa:
atualiza saldo (SB2), saldo por lote (SB8), custo, e roda os pontos de entrada do cliente.
Gravar a SD3 "na mao" deixaria o estoque inconsistente.
@return aRet {lOk, cNumZZ3, cDocSD3, cMsg}
/*/
Static Function HMEST02Grv(cKit, nQtdKit, cCC, cCirurgia, aItens)
    Local aRet := {.F., "", "", ""}
    Local cTM  := SuperGetMV("ES_HMTMREQ", .F., "501")   // TM de requisicao (SF5): 501 a 998 = saida
    Local cNum := ""
    Local cDoc := ""
    Local cLog := ""
    Local aCab := {}

    // Variaveis que a rotina automatica le e altera: o TDN pede PRIVATE
    Private lMsErroAuto    := .F.   // a MATA241 devolve .T. aqui se der erro
    Private lMsHelpAuto    := .T.   // mensagens de Help vao para o log, sem abrir tela
    Private lAutoErrNoFile := .T.   // log em memoria (GetAutoGRLog), sem gravar arquivo

    // 999 tambem eh "maior que 500", mas eh o TM reservado dos movimentos automaticos
    // (transferencia, consumo de OP): nao serve para requisicao manual.
    If cTM < "501" .Or. cTM > "998"
        aRet[4] := "Parametro ES_HMTMREQ (" + cTM + ") nao eh um tipo de movimento de saida (501 a 998)."
    ElseIf !LockByName("HMRQKIT_DOC", .T., .T.)
        // NextNumero so LE o proximo D3_DOC; nao reserva. Duas gravacoes ao mesmo tempo (tela + API)
        // pegariam o mesmo documento. A trava faz uma esperar a outra terminar.
        // TODO: confirmar no TDN como a MATA241 trata D3_DOC repetido (a tela padrao nao usa esta trava).
        aRet[4] := "Outra requisicao esta sendo gravada agora nesta filial. Tente de novo em alguns segundos."
    Else
        cNum := GetSXENum("ZZ3", "ZZ3_NUM")           // RESERVA o numero da requisicao
        cDoc := NextNumero("SD3", 2, "D3_DOC", .T.)   // proximo documento da SD3 (exemplo oficial da MATA241)

        aCab := {{"D3_DOC",     cDoc,      Nil}, ;
                 {"D3_TM",      cTM,       Nil}, ;
                 {"D3_CC",      cCC,       Nil}, ;
                 {"D3_EMISSAO", dDataBase, Nil}}

        Begin Transaction
            MsExecAuto({|x, y, z| MATA241(x, y, z)}, aCab, aItens, 3)   // 3 = incluir

            If lMsErroAuto
                cLog := HMEST02Log()   // le o log ANTES de desfazer
                DisarmTransaction()    // desfaz tudo o que foi gravado dentro da transacao
                Break                  // sai do bloco; depois do Disarm, so cabe Break
            EndIf

            // A ZZ3 so eh gravada se a SD3 deu certo, e na MESMA transacao
            RecLock("ZZ3", .T.)   // .T. = registro novo
                ZZ3->ZZ3_FILIAL := xFilial("ZZ3")
                ZZ3->ZZ3_NUM    := cNum
                ZZ3->ZZ3_DATA   := dDataBase
                ZZ3->ZZ3_KIT    := cKit
                ZZ3->ZZ3_QTDKIT := nQtdKit
                ZZ3->ZZ3_CC     := cCC
                ZZ3->ZZ3_CIRURG := cCirurgia
                ZZ3->ZZ3_USER   := RetCodUsr()   // codigo do usuario logado
                ZZ3->ZZ3_DOC    := cDoc          // liga a ZZ3 ao documento da SD3
            ZZ3->(MsUnlock())
        End Transaction

        UnLockByName("HMRQKIT_DOC", .T., .T.)   // so depois do commit: ai o D3_DOC ja esta no banco

        If lMsErroAuto
            RollBackSX8()   // devolve o numero reservado da ZZ3: nao fica buraco na sequencia
            aRet := {.F., "", "", "A rotina padrao de estoque recusou a requisicao:" + CRLF + cLog}
        Else
            ConfirmSX8()    // confirma o numero reservado
            aRet := {.T., cNum, cDoc, "Requisicao gravada."}
        EndIf
    EndIf
Return aRet

/*/{Protheus.doc} HMEST02Log
Transforma o log da rotina automatica em texto.
GetAutoGRLog so vem preenchido com lAutoErrNoFile = .T.
@return cLog
/*/
Static Function HMEST02Log()
    Local aLog := GetAutoGRLog()
    Local cLog := ""
    Local nI   := 0

    For nI := 1 To Len(aLog)
        cLog += aLog[nI] + CRLF
    Next nI
Return cLog
