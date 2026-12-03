# Diário de bordo

Resumo curto de cada etapa: o que foi feito, por quê e onde está. A entrada mais recente fica no topo.

---

## 03/12/2026 (qui)

### Codecheck geral (fim da Sprint 9)
- **Como:** de novo, dois revisores independentes, cada um dono dos seus arquivos.
  - Regras e API: cada defeito foi reproduzido, corrigido e ganhou um teste. O teste foi conferido
    desfazendo a correção (tem que falhar).
  - Telas: cerca de 1.900 aberturas de tela (7 perfis × 4 unidades × todas as telas e abas), no
    celular e no computador, nos temas claro e escuro, com medição de contraste.
- **Regras e API (o que estava errado):**
  - **Folha fechada podia mudar:** admitir em novembro (já fechado), programar ou cancelar férias
    num mês fechado. Agora devolve 409, para o que foi pago não mudar depois.
  - **ASO inapto valia para o passado:** apagava da folha plantões já trabalhados. Agora vale a partir
    do dia do exame.
  - `__proto__` e `constructor` passavam como turno, jornada ou setor (o mesmo erro da Sprint 8, em
    código novo).
  - **Acento em mensagem da API e na auditoria** (nomes, funções, a mensagem do 403).
  - A função que tira acento estava copiada em 8 módulos; agora mora só no `nucleo/util.js`.
  - Busca: "cecilia" não achava "Cecília", "85" não achava a matrícula 000085, ".." devolvia o plano
    de contas.
  - Competência aparecia como `2026-12` nos alertas; agora `12/2026`.
  - **LGPD:** o alerta de médico ausente, que todo perfil vê, dizia o motivo (afastamento, ASO inapto).
    Agora diz só "indisponível".
- **Telas:**
  - a escala ficava presa num erro ao trocar de unidade;
  - Enter na busca abria o resultado da busca **anterior**;
  - um Esc só apagava o texto em vez de fechar a busca;
  - o holerite se desmontava no celular;
  - cartões de erro ficavam escondidos atrás do menu de baixo;
  - na faculdade, os atalhos levavam a telas sem uso (não há leitos);
  - o foco se perdia depois de gravar;
  - quatro falhas de contraste;
  - um link para aba de outro perfil agora explica por que abriu outra.
- **Ficou como decisão** (no [checklist](08-checklist.md)):
  - atestado com data num mês de folha fechada;
  - custo de pessoal de um setor com uma pessoa só.
- **Testes:** de 159 para 169.

### Sprint 9: pessoas, ambulatório, segurança do paciente e contabilidade
- **O quê:** quatro módulos que fecham o ciclo do complexo, todos ligados aos que já existiam.
  - **Pessoas (RH):**
    - quadro por unidade, ficha e admissão;
    - férias com até 3 períodos, terço, dobra e título a pagar;
    - afastamentos (os 15 dias da empresa, CAT);
    - ASO e vacina (NR-32);
    - desligamento com rescisão simplificada.
  - **Escala 12x36:** não é gravada dia a dia; sai do padrão de cada pessoa, menos as ausências, mais
    as exceções. A troca de plantão só oferece quem não quebra nenhuma regra (interjornada de 11 h,
    limite de extras, função) e mostra por que os outros não podem.
  - **Folha:**
    - INSS e IRRF de 2026, com o redutor da Lei 15.270/2025;
    - adicional noturno, extras e insalubridade;
    - fechar gera os títulos (líquido, FGTS, INSS, IRRF), reabrir desfaz;
    - holerite só para RH e gestão.
  - **Ambulatório:** a grade é calculada dos médicos do RH (de férias, some sozinho); marcar,
    confirmar, chegada, atendimento, falta. O retorno com o mesmo médico em 30 dias é gratuito, e o
    particular gera título a receber.
  - **Segurança do paciente:**
    - qualquer perfil notifica, inclusive anônimo, sem rastro nem na auditoria;
    - o NSP analisa e conclui;
    - óbito precisa ir ao Notivisa em 72 h;
    - quedas e lesão por pressão por pacientes-dia.
  - **Contabilidade:** ninguém digita lançamento. Cada fato dos módulos vira partida dobrada por um LP:
    nota, consumo, transferência, títulos, baixas, folha, férias, rescisão, depreciação e baixa de bem.
    Razão, balancete e DRE por unidade e do complexo. O teste confere débito = crédito em toda unidade
    e todo mês.
- **UX:**
  - busca global (lupa ou tecla `/`), que respeita o perfil;
  - atalhos por perfil no painel;
  - tabelas viram cartões no celular;
  - tema claro, escuro ou do aparelho;
  - aviso de sem internet;
  - números grandes compactos nos indicadores (R$ 1,2 mi), com o valor inteiro para leitor de tela.
- **O que a pesquisa corrigiu:**
  - a DRE do Protheus é o **CTBR510** (o CTBR500 é o balanço);
  - a rescisão é a **SRG** (a SRH é só férias);
  - quem gera os títulos da folha é o **GPEM650** (o GPEM670 integra com o financeiro);
  - a IN SRT 1/1989 foi revogada: o sábado como dia útil está agora na IN MTP 2/2021.

  Tudo em [04-fontes-tdn.md](04-fontes-tdn.md).
- **Decisões que dependem do hospital:** viraram o [checklist](08-checklist.md). Exemplos:
  - convenção coletiva;
  - situação fiscal (CEBAS);
  - feriados;
  - mínimos da escala;
  - provisão de férias;
  - saldo de abertura;
  - regras do NSP.

### Codecheck geral do sistema (fim da Sprint 8)
- **Como:** dois revisores independentes. Um revisou as regras e a API, com cerca de 1,8 milhão de chamadas com
  dado errado de propósito. O outro revisou as telas, percorrendo 6 perfis × 4 unidades × todas as telas no tamanho
  de celular. Cada defeito foi reproduzido antes de corrigir e ganhou um teste. Depois vieram os fluxos de ponta a
  ponta na tela:
  - realizar cirurgia baixando o kit;
  - alta fechando a conta;
  - compras: sugestão, solicitação, aprovação, pedido, nota e título a pagar.
- **Regras e API (o que estava errado):**
  - **Código vindo do usuário procurado num objeto comum.** `"constructor"` ou `"__proto__"` "existiam" porque vêm do
    próprio JavaScript. Um destino de transferência `__proto__` chegava a gravar lote no protótipo de todos os
    objetos. Agora todo código de cadastro passa por `existe()` (`Object.hasOwn`): produto, kit, fornecedor,
    unidade, perfil e centro de custo.
  - URL com `%` mal formado e caminho que não é URL viravam **500**. Agora devolvem 400.
  - **Requisição avulsa:**
    - um hospital conseguia debitar projeto da faculdade;
    - tipo errado era ignorado em silêncio;
    - a observação não tinha limite de tamanho.
  - **Depreciação:** de 31/01 a 28/02 contava 0 meses (fim de mês agora fecha o mês).
  - **Mensagem de saldo insuficiente com acento.** A descrição do produto entrava na mensagem; agora sai sem acento,
    como as outras.
  - **HTTP:** **201 só quando nasce um registro com número próprio** (requisição, título, pedido, nota). Mudança de
    situação devolve **200**: aprovar, cancelar, mudar leito, baixar bem.
  - **Kit já requisitado:** a cirurgia cujo kit já tinha sido requisitado pela tela de estoque não podia mais ser
    realizada (409 para sempre). Agora realizar vincula a requisição existente, não baixa de novo e leva o consumo
    para a conta do paciente.
- **Telas:**
  - dado da API escapado em todo lugar;
  - link para tela que o perfil não abre vira texto;
  - botão protegido contra duplo clique;
  - resposta lenta não sobrescreve a mais nova;
  - foco do teclado volta ao lugar certo;
  - indicadores em 2 colunas no celular;
  - alergia com o mesmo selo em todas as telas.
- **Outros:**
  - o app recarrega sozinho quando sai uma versão nova, para não misturar módulos de versões diferentes. Foi a
    varredura no navegador que mostrou o problema: telas novas com o `comum.js` antigo. A primeira tentativa travou,
    porque a ativação esperava a recarga e a recarga esperava a ativação; agora a recarga é disparada sem esperar;
  - o catálogo de rotas do [07-sistema-app.md](07-sistema-app.md) agora é gerado do próprio roteador (`npm run rotas`).
- **Resultado:** 114 testes passando; nenhum erro nas varreduras.

### Sprint 8: sistema do complexo
- **O quê:** o app deixou de ser só estoque e virou o sistema de um **complexo fictício** com três hospitais e uma
  faculdade de saúde, cada um como uma filial ([07-sistema-app.md](07-sistema-app.md)):
  - **núcleo** único para o navegador e a API simulada: roteador com perfis (403), transação que desfaz tudo quando a
    regra recusa (o `DisarmTransaction` do app) e auditoria de toda gravação que deu certo;
  - **módulos:** estoque (com transferência entre unidades e requisição avulsa), pacientes, leitos e internação (alta
    gera a conta e o título a receber), centro cirúrgico (realizar a cirurgia requisita o kit), farmácia (prescrição
    com checagem de alergia e dispensação por FEFO), compras (alçada de aprovação, pedido) e recebimento (nota dá
    entrada no lote e gera o título a pagar), financeiro (baixa total e parcial, fluxo de caixa), custos (por setor,
    material, unidade e projeto), patrimônio (depreciação, manutenção), ensino (alunos, estágios nos hospitais,
    mensalidades) e pesquisa (projetos com verba de materiais);
  - **painel** com os alertas e indicadores de todos os módulos e a visão do complexo, unidade ao lado de unidade;
  - **15 telas**, carregadas só quando abertas; troca de unidade e de perfil no alto da tela;
  - ponto de pedido por unidade (a faculdade não estoca medicamento).
- **Como foi feito:** primeiro o núcleo, os cadastros, o estoque e o contrato entre os módulos; depois cinco módulos
  construídos em paralelo, cada um com os seus arquivos e testes; depois a integração e um codecheck geral feito por
  dois revisores independentes (regras e API; telas).
- **Por quê:** "é assim que eu implementaria" agora mostra o raciocínio de um sistema inteiro: o que é compartilhado e o
  que é de cada filial, como um módulo grava no outro só pela função do dono, e onde fica a transação.

### Sprint 7: app rodando
- **O quê:**
  - [app/](../app/): app de celular (PWA) que roda em modo demonstração ou chamando a API por HTTP, sem mudar as telas;
  - [API simulada](../app/api-simulada/server.js) em Node, sem dependências, com o mesmo contrato da API TLPP;
  - 16 testes automáticos e um [verificador dos fontes ADVPL](../ferramentas/verifica-fontes.js), rodando no GitHub Actions;
  - publicação no GitHub Pages; tudo explicado em [06-app.md](06-app.md).
- **Fontes alinhados ao app:**
  - `U_HMRQKIT` devolve também o detalhe do que saiu (produto, lote, validade, quantidade);
  - a API devolve `itens` no POST, `pontoPedido` no GET de saldo e ganhou o `GET /api/hm/v1/alertas`;
  - as consultas de alerta saíram do job para a HMESTLIB (`U_HMALEMIN`, `U_HMALEVEN`): o job e a API usam as mesmas.
- **Revisão de código** (nenhum erro grave; o que foi corrigido):
  - TM 999 (movimento automático) não conta mais como consumo nem como TM de requisição;
  - validade do lote comparada com a data de hoje, não com a data-base (que pode estar no passado);
  - quantidade arredondada com `Round`: 0,1 × 3 não deixa mais "falta de quase zero";
  - texto maior que o campo é recusado antes do `PadR` (que cortaria "0000012" em "000001");
  - quantidade de kits inteira e até 999 (tamanho do `ZZ3_QTDKIT`);
  - trava `LockByName` para duas gravações simultâneas não pegarem o mesmo `D3_DOC`;
  - linha nova no grid, na alteração, começa sem descrição (`IsInserted`);
  - `SchedDef` com `"PARAMDEF"`, como no exemplo oficial;
  - remetente do e-mail cai para a conta quando o `MV_RELFROM` está em branco;
  - alerta de ponto de pedido começa pela SB1: material que nunca teve entrada também avisa;
  - nome de Static Function com no máximo 10 caracteres.
- **Guia de estudo:** 8 sprints concluídas, 80 perguntas de treino; banco de perguntas com 55.
- **Por quê:** "é assim que eu implementaria" fica mais forte quando dá para abrir no celular e ver funcionando.

## 02/12/2026 (qua)

### Sprint 6: defesa
- **O quê:**
  - roteiro de 10 minutos, com versão de 3 minutos e checklist do dia;
  - banco de 49 perguntas com respostas, de dicionário a situações do dia a dia, e 4 perguntas para fazer à banca;
  - [pendências](05-pendencias.md): os 12 `TODO` do código em ordem de risco (o que quebra primeiro), com como eu confirmaria cada um.
- **Guia de estudo:** 7 sprints concluídas, 69 perguntas de treino.
- **Revisão do que fica público:** fontes e `docs/` não citam instituição real nem dados pessoais. O roteiro, as perguntas, a pesquisa de contexto e o guia de estudo ficam num repositório privado, fora deste.
- **Falta (só você pode fazer):** treinar a fala em voz alta com cronômetro e responder ao treino sem consultar.

### Sprint 5: automação e celular
- **O quê:**
  - [HMEST004.prw](../src/jobs/HMEST004.prw): job diário que avisa por e-mail os materiais abaixo do ponto de pedido e os lotes vencidos ou vencendo;
  - [app/index.html](../app/index.html): app de celular em modo demonstração (saldo com lotes, requisição de kit, alertas);
  - [02-fluxo.md](02-fluxo.md) (diagramas) e [03-decisoes.md](03-decisoes.md) (o porquê de cada escolha).
- **Como o job funciona:**
  - Schedule com `SchedDef` (ambiente já aberto) ou `[OnStart]` com `RpcSetEnv`/`RpcClearEnv`;
  - `LockByName` por empresa e filial contra execução dupla;
  - ponto de pedido por `RetFldProd` (SB1 ou SBZ, conforme `MV_ARQPROD`);
  - e-mail com os parâmetros `MV_REL*` do padrão, para `ES_HMMAIL`; acentos como entidades HTML;
  - só lê e avisa: pode rodar duas vezes sem efeito colateral.
- **App:** simula as respostas da API com as mesmas regras (FEFO, centro de custo, faltas juntas); dados ficam só no aparelho.

### Sprint 4: consultas e integração
- **O quê:**
  - [HMEST003.prw](../src/relatorios/HMEST003.prw): relatório TReport de consumo por centro de custo e material, com total de custo por setor;
  - [HMESTAPI.tlpp](../src/api/HMESTAPI.tlpp): API REST em TLPP com `GET /api/hm/v1/saldo` e `POST /api/hm/v1/requisicoes`.
- **Relatório:**
  - seção alimentada pela query (`BeginQuery` → `BeginSql` → `EndQuery` → `Print`);
  - lê a SD3 (todo o consumo), só saídas (TM > 500), sem estornos;
  - soma só o custo: quantidade de materiais diferentes não soma.
- **API:**
  - não tem regra própria: o POST chama `U_HMRQKIT` e o GET usa `U_HMLOTES`;
  - erros sempre como `{"erro": "..."}`; 400 pedido mal formado, 404 produto não existe, 422 regra recusou, 201 criado;
  - datas em ISO (`AAAA-MM-DD`); `setResponse` chamado uma vez só, porque concatena.
- **O que a checagem no TDN mudou:**
  - nomes do cabeçalho da MATA241 (`cTM`, `cCC`) confirmados de forma indireta; o PE ficou com o comentário da evidência;
  - o estorno marca os **dois** registros com `D3_ESTORNO = 'S'`;
  - a página citada antes para o `SaldoSB2` era de outra rotina: virou `TODO`;
  - em TLPP o `CRLF` não vem definido, então a API não usa.

### Sprint 3: requisição integrada ao estoque
- **O quê:** três fontes.
  - [HMEST002.prw](../src/movimentos/HMEST002.prw): a tela (perguntas do SX1) e a regra `U_HMRQKIT`;
  - [HMESTLIB.prw](../src/funcoes/HMESTLIB.prw): `U_HMVLDCC` (centro de custo analítico e ativo) e `U_HMLOTES` (lotes por FEFO);
  - [MT241TOK.prw](../src/pontos-entrada/MT241TOK.prw): ponto de entrada que exige centro de custo válido em toda requisição.
- **Como funciona a `U_HMRQKIT`:**
  1. valida quantidade, cirurgia, kit (existe e não está bloqueado) e centro de custo (se vier vazio, usa o do kit);
  2. explode o kit e multiplica pela quantidade de kits;
  3. material com lote: divide pelos lotes por FEFO; sem lote: confere `SaldoSB2()`;
  4. junta todas as faltas numa mensagem só;
  5. grava SD3 (MsExecAuto na MATA241) e ZZ3 na mesma transação; erro desfaz tudo e devolve o número reservado.
- **Decisões:**
  - a regra não abre tela e devolve `{lOk, cNum, cDoc, cMsg}`, para a API reaproveitar;
  - regras comuns numa biblioteca (`HMESTLIB`), usadas pela requisição, pela API e pelo PE;
  - o PE só age em TM de saída, tem chave `ES_HMVLDCC` e não bloqueia se não achar as variáveis do cabeçalho (registra no log);
  - produto com sublote é recusado com mensagem clara (fora do escopo);
  - chaves de busca com `PadR` + `TamSX3`.
- **Dicionário:** seção 12 com as perguntas (SX1) e os parâmetros (SX6) do projeto.
- **Ficou como TODO:** nome das variáveis do cabeçalho da MATA241 dentro do PE, `D3_DTVALID` no ExecAuto e fórmula oficial de saldo por lote.

### Sprint 2: cadastro MVC de kits
- **O quê:** `src/cadastros/HMEST001.prw`, cadastro de kits com capa (ZZ1) e itens (ZZ2) em MVC.
- **Como está montado:**
  - **browse** (FWMBrowse) com legenda de kit ativo/bloqueado;
  - **MenuDef** com as 4 operações apontando para `VIEWDEF.HMEST001`;
  - **ModelDef**: ZZ1MASTER (formulário) + ZZ2DETAIL (grid), ligados por `SetRelation`; produto não repete no kit (`SetUniqueLine`);
  - **ViewDef**: capa em cima (30%), grid embaixo (70%), item numerado sozinho (`AddIncrementField`).
- **Regras:**
  - linha com quantidade zero não passa (validação de linha);
  - kit sem nenhum material não grava (validação final);
  - kit já usado em requisição não pode ser excluído, só bloqueado (query na ZZ3 sem filtro de filial, de propósito).
- **Decisões:**
  - numeração do kit no **modelo** (`MODEL_FIELD_INIT`), e não no dicionário;
  - ID do modelo `HMEST01M`, diferente do nome do fonte, como o TDN exige para User Function;
  - `GetOperation()` em vez de `INCLUI`/`ALTERA`, que não são garantidas no MVC;
  - erros com `Help()`, que o MVC captura e transforma em erro do modelo (funciona também sem tela).
- **Ficou como TODO:** confirmar se o commit padrão faz o ConfirmSX8 e se o grid posiciona a ZZ2 ao carregar o campo virtual.

### Sprints e guia de estudo
- **O quê:** o projeto foi dividido em 7 sprints ([00-sprints.md](00-sprints.md)), cada uma com backlog e critério de pronto.
- **Guia de estudo:** página com o andamento das sprints, os aprendizados de cada uma, perguntas de treino (flashcards), glossário e fontes. Atualizada ao fim de cada sprint.
- **Fontes:** a pesquisa no TDN das sprints 2 a 5 foi feita de uma vez e está em [04-fontes-tdn.md](04-fontes-tdn.md).

### Pesquisa de contexto (material de preparação)
- **O quê:** pesquisa pública de contexto, guardada no material de preparação (privado).
- **O que muda no projeto:**
  - a **API sobe na prioridade**, à frente do job, porque o Protheus lá convive com outros sistemas e integração deve ser o desafio central;
  - o texto sobre compras continua neutro, porque existem dois regimes (autarquia e fundação);
  - o Fluig entra como evolução citada, não implementada.
- **O que não muda:** o projeto continua com um hospital **fictício** e usa só o Protheus padrão.

### Parte 1: dicionário de dados
- **O quê:** três tabelas Z, documentadas em [01-dicionario-dados.md](01-dicionario-dados.md):
  - ZZ1: kit (capa);
  - ZZ2: itens do kit;
  - ZZ3: requisições, que registram qual kit foi para qual cirurgia.

  Inclui campos, índices, gatilhos, consulta F3 e um exemplo simulado (kit cesariana).
- **Decisões:**
  - ZZ1 e ZZ2 compartilhadas, porque o protocolo é único; ZZ3 exclusiva, porque estoque é por filial;
  - descrição do produto como campo virtual, para não duplicar a SB1;
  - nenhum campo novo em tabela padrão: a ZZ3 se liga à SD3 pelo documento;
  - validações no Val. Usuário (X3_VLDUSER);
  - numeração no código, e não no inicializador.
- **O que o TDN corrigiu no rascunho:**
  - GetSXENum não é recomendado no inicializador;
  - X3_VALID é da TOTVS;
  - título tem no máximo 12 caracteres;
  - a filial só fica toda em branco com os 3 níveis compartilhados;
  - não há garantia de que ExistCpo respeite o `_MSBLQL`.
- **Fontes:** [04-fontes-tdn.md](04-fontes-tdn.md).

### Parte 0: preparação
- **O quê:** estrutura de pastas, plano por dia, README inicial e repositório no GitHub.
  O material pessoal de estudo (plano, roteiro, perguntas, contexto) fica num repositório privado, separado do portfólio.
- **Decisões:**
  - compras por licitação, então o job só alerta;
  - lote e validade entram na requisição, com FEFO;
  - a entidade não está definida, então o texto fica neutro;
  - usamos só o Protheus padrão, sem imitar customizações internas;
  - app de celular como Parte 8 opcional.
- **Por quê:** antes do código, definir **o problema**, **o escopo** e **o que não vamos assumir**.
