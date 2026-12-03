# Sprints do projeto

O projeto é organizado em **sprints curtas**, de um dia ou menos. Cada sprint tem objetivo, entregas e **critério de pronto**.

## Critério de pronto (vale para toda sprint)

1. Código e documentação comentados em português, seguindo as boas práticas TOTVS: notação húngara, `Local`, `xFilial`, `GetArea`/`RestArea`, `RecLock` + `MsUnlock`, `%notDel%`.
2. Cada função, rotina, tabela e ponto de entrada conferido no TDN, com o link em [04-fontes-tdn.md](04-fontes-tdn.md). O que não foi confirmado fica marcado com `TODO: confirmar no TDN`.
3. Entrada no [diário de bordo](diario.md).
4. Guia de estudo atualizado com os aprendizados e as perguntas de treino da sprint.
5. Commit e push no GitHub.

## Visão geral

| Sprint | Nome | Data | Objetivo | Entregas | Status |
|---|---|---|---|---|---|
| 0 | Fundação | qua 02/12 | Definir problema, escopo e o que não vamos assumir | Estrutura, plano, decisões, contexto público, repositório | ✅ |
| 1 | Dados | qua 02/12 | Descrever as tabelas no dicionário | [01-dicionario-dados.md](01-dicionario-dados.md) (ZZ1, ZZ2, ZZ3) | ✅ |
| 2 | Cadastro MVC | qui 03/12 | Tela de cadastro de kits com capa e itens | `src/cadastros/HMEST001.prw` | ✅ |
| 3 | Requisição integrada ao estoque | sex 04/12 | Pedir um kit para uma cirurgia e baixar o estoque com lote e validade (FEFO) | `src/movimentos/HMEST002.prw` + ponto de entrada | ✅ |
| 4 | Consultas e integração | sáb 05/12 | Ver o consumo por centro de custo e abrir o Protheus para outros sistemas | `src/relatorios/HMEST003.prw` (TReport + BeginSql) e `src/api/HMESTAPI.tlpp` (GET saldo, POST requisição) | ✅ |
| 5 | Automação e celular | dom 06/12 | Avisar antes de faltar material e mostrar a API no celular | `src/jobs/HMEST004.prw`, docs de fluxo e decisões, app em modo demonstração (opcional) | ✅ |
| 6 | Defesa | seg 07/12 | Chegar na entrevista sabendo contar e defender o projeto | Roteiro de 10 min, banco de perguntas, revisão dos TODO | ✅ |
| 7 | App rodando | qui 03/12 | Ver o app funcionando de verdade, no celular, chamando HTTP | App PWA, API simulada, testes, CI, GitHub Pages, revisão de código dos fontes ([06-app.md](06-app.md)) | ✅ |
| 8 | Sistema do complexo | qui 03/12 | O app controlar o complexo inteiro: 3 hospitais e 1 faculdade | Núcleo com transação e auditoria, 9 módulos, 6 perfis, 15 telas ([07-sistema-app.md](07-sistema-app.md)) | ✅ |
| 9 | Pessoas, ambulatório, qualidade e contabilidade | qui 03/12 | Fechar o ciclo do complexo: quem trabalha, quanto custa e como isso vira contabilidade | RH, escala, folha, ambulatório, segurança do paciente, contabilidade, busca global, tabelas no celular, checklist de decisões ([08-checklist.md](08-checklist.md)) | ✅ |

## Detalhe

### Sprint 2: Cadastro MVC
- **Backlog:**
  - browse (FWMBrowse);
  - MenuDef;
  - ModelDef com capa (ZZ1) e grid (ZZ2), ligados por SetRelation;
  - ViewDef com dois boxes;
  - numeração do kit no modelo;
  - item numerado automaticamente;
  - linha sem produto repetido e quantidade maior que zero.
- **Pronto quando:** cada bloco do fonte estiver comentado e conferido no TDN.

### Sprint 3: Requisição integrada ao estoque
- **Backlog:**
  - função de negócio única (usada pela tela e pela API);
  - validações (kit existe, não está bloqueado, centro de custo válido, quantidade > 0);
  - explosão do kit em materiais;
  - escolha de lotes por FEFO na SB8;
  - MsExecAuto na MATA241;
  - Begin/End Transaction com gravação da ZZ3;
  - ConfirmSX8 / RollBackSX8;
  - mensagem de erro clara;
  - ponto de entrada que exige centro de custo válido.
- **Pronto quando:** o caminho de erro estiver tão tratado quanto o de sucesso.

### Sprint 4: Consultas e integração
- **Backlog:**
  - pergunta de período e centro de custo;
  - TReport com seção e total;
  - query BeginSql com `%table%`, `%xfilial%`, `%notDel%`, `%exp%`;
  - REST em TLPP: GET de saldo (SB2) e POST de requisição chamando a função da sprint 3;
  - respostas JSON com código HTTP correto.
- **Pronto quando:** a API reaproveitar a regra, sem duplicá-la.

### Sprint 5: Automação e celular
- **Backlog:**
  - job sem interface (RpcSetEnv / RpcClearEnv, ou Schedule);
  - trava contra execução dupla;
  - query de materiais abaixo do mínimo;
  - alerta (sem gerar compra);
  - diagrama do fluxo;
  - decisões de projeto;
  - README final;
  - app PWA com dados simulados (opcional).
- **Pronto quando:** o job puder rodar duas vezes sem efeito colateral.

### Sprint 6: Defesa
- **Backlog:**
  - roteiro de 10 minutos;
  - banco completo de perguntas com respostas;
  - simulado;
  - revisão de todos os `TODO`;
  - revisão do que fica público no repositório.
- **Pronto quando:** você responder ao treino sem consultar.

### Sprint 7: App rodando
- **Backlog:**
  - regras do app num arquivo só, usado no navegador e no servidor;
  - API simulada em Node, sem dependências, com o mesmo contrato da API TLPP;
  - app com adaptador: demonstração no aparelho ou API por HTTP;
  - PWA (manifest, ícones, service worker que nunca guarda dado de estoque);
  - testes automáticos e verificador dos fontes ADVPL no GitHub Actions;
  - publicação no GitHub Pages;
  - revisão de código dos fontes e correção do que ela achou;
  - fontes alinhados ao contrato do app (itens com lote, ponto de pedido, endpoint de alertas).
- **Pronto quando:** o app abrir no celular por um endereço público e os testes passarem no CI.

### Sprint 8: Sistema do complexo
- **Backlog:**
  - unidades como filiais (3 hospitais e 1 faculdade): cadastros compartilhados, estoque e financeiro exclusivos;
  - núcleo único para navegador e servidor: roteador com perfis (403), transação (desfaz tudo se falhar) e auditoria;
  - módulos: estoque, assistencial (pacientes, leitos, internação, alta), centro cirúrgico e farmácia, compras e recebimento,
    financeiro, custos, patrimônio, ensino (alunos, estágios, mensalidades) e pesquisa (projetos com verba);
  - fluxos entre módulos: cirurgia → kit → estoque; prescrição → dispensação; alta → conta a receber;
    ponto de pedido → compra → nota → estoque + conta a pagar; manutenção → conta a pagar; mensalidade → conta a receber;
  - painel com alertas e indicadores de todos os módulos e visão do complexo;
  - telas carregadas só quando abertas; gráficos acessíveis (dica, "Ver tabela", estado com ícone e texto);
  - testes por módulo, testes de contrato e revisão geral de código.
- **Pronto quando:** cada perfil, em cada unidade, conseguir fazer o seu trabalho de ponta a ponta no app, e o CI passar.

### Sprint 9: Pessoas, ambulatório, qualidade e contabilidade
- **Backlog:**
  - RH: quadro por unidade, ficha, admissão, férias (períodos, terço, dobra), afastamentos, saúde ocupacional
    (ASO, vacina), desligamento com rescisão simplificada;
  - escala de plantão 12x36 com as regras de quem pode cobrir (interjornada, extras, ausências, função);
  - folha: cálculo com INSS e IRRF de 2026, fechar e reabrir, holerite, títulos a pagar, custo por setor;
  - ambulatório: grade calculada dos médicos do RH, marcar, confirmar, chegada, atender, falta, retorno gratuito;
  - segurança do paciente: notificação (inclusive anônima), análise, Notivisa em 72 h, indicadores por pacientes-dia;
  - contabilidade: plano de contas, LPs que leem os fatos dos módulos, razão, balancete e DRE por unidade e do complexo;
  - UX: busca global, atalhos por perfil, tabelas em cartões no celular, tema claro/escuro, aviso sem internet;
  - checklist do que o hospital precisa decidir antes de valer de verdade.
- **Pronto quando:** o razão fechar (débito = crédito) em todas as unidades, cada regra legal tiver fonte, e o CI passar.

## Se atrasar
O núcleo que não pode cair são as sprints 1 a 3. Depois, nesta ordem: relatório, GET, POST, job, app.
