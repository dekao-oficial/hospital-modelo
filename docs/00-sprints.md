# Sprints do projeto

O projeto é organizado em **8 sprints curtas**, de um dia ou menos. Cada sprint tem objetivo, entregas e **critério de pronto**.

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

## Se atrasar
O núcleo que não pode cair são as sprints 1 a 3. Depois, nesta ordem: relatório, GET, POST, job, app.
