# 07 · O sistema do complexo (app, Sprint 8)

O app da Sprint 7 controlava só o estoque de um hospital. Na Sprint 8 ele virou o sistema do
**Complexo Hospital Modelo** (fictício): três hospitais e uma faculdade de saúde, cada um como uma
**filial**, do mesmo jeito que o Protheus organiza empresas com várias unidades.

| Filial | Sigla | Unidade | Tipo |
|---|---|---|---|
| 01 | HGM | Hospital Geral Modelo | hospital |
| 02 | HMI | Hospital Materno-Infantil Modelo | hospital |
| 03 | HEM | Hospital de Especialidades Modelo | hospital |
| 04 | FMCS | Faculdade Modelo de Ciências da Saúde | faculdade |

> Tudo é inventado: nomes de unidades, pacientes, médicos, fornecedores, valores. Nenhum dado
> real de pessoa ou instituição.

## 1. Arquitetura em uma figura

```
 navegador                                         Node (npm start)
 ┌───────────────────────────────┐                 ┌──────────────────────────┐
 │ index.html + css/app.css      │                 │ api-simulada/server.js   │
 │ js/app.js  (casca, menu)      │  modo API:      │  tenantId -> filial      │
 │ js/telas/*.js (1 por tela) ───┼── fetch HTTP ──▶│  X-HM-Papel -> perfil    │
 │        │ modo demonstração    │                 │  corpo JSON (<= 10 KB)   │
 │        ▼                      │                 │          │               │
 │ js/demo.js ───────────┐       │                 │          ▼               │
 └───────────────────────┼───────┘                 │                          │
                         ▼                         │                          │
          js/nucleo/roteador.js  ◀─────────────────┴──────────┘
          (404/405/403/400, transação, auditoria)
                         │
          js/dominios/*.js  (regras + rotas + semente + alertas + indicadores)
                         │
          E = estado (as "tabelas": sb2, sb8, sd3, se1, se2, ...)
```

O **mesmo** roteador e os **mesmos** domínios rodam no navegador (modo demonstração, estado no
`localStorage`) e no Node (API simulada, estado em memória). A tela não sabe qual dos dois está
respondendo: chama `app.chamar(metodo, caminho, corpo)` e recebe `{status, corpo}`.

## 2. Convenções

- **Rotas** em `/api/hm/v1/<recurso>`, nomes em português, sem acento. Parâmetro de caminho com `:nome`.
- **Status HTTP**: 200 leitura, 201 criou registro, 400 pedido mal formado (tipo errado, campo faltando),
  403 perfil sem permissão, 404 não existe, 409 conflito (duplicado, estado não permite), 422 a regra
  de negócio recusou. Erro sempre como `{ "erro": "mensagem" }`.
- **201 ou 200 numa gravação**: 201 só quando nasce um registro com número ou código próprio (requisição, documento SD3, título, baixa de título, internação, cirurgia, prescrição, SC, pedido, NF, bem, ordem de manutenção, aluno, estágio, projeto); mudar a situação de um registro que já existe responde 200 (aprovar/reprovar SC, situação do leito, troca de leito, cancelar cirurgia ou prescrição, situação de aluno ou projeto, nota do estágio, baixa do bem). Transição que gera registro numerado continua 201 (alta, realizar cirurgia, dispensar, concluir manutenção que gera título).
- **Mensagens da API sem acento** (iguais às dos fontes ADVPL, que são ASCII). Um teste confere.
  **Textos das telas com acento** normal.
- **Números de documento** com `proximo(E, chave, tamanho)`: string com zeros à esquerda, como o
  `GetSXENum`. Se a gravação falhar, o roteador desfaz tudo, inclusive o número.
- **Datas** em texto ISO `AAAA-MM-DD` (comparam e ordenam como texto). Funções em `nucleo/datas.js`.
- **Dinheiro e quantidade** sempre com `arred()` (o `Round()` do ADVPL).
- **Semente** relativa a `hoje` (validades, datas de entrada, vencimentos), para a demonstração
  nunca envelhecer, e determinística (sorteador com semente fixa): o mesmo dia gera os mesmos dados.
- **Conferir tudo antes de gravar.** A função valida, planeja e só então grava. Se mesmo assim algo
  falhar no meio (status >= 400 ou exceção), o roteador restaura o estado de antes: é o
  `Begin Transaction` + `DisarmTransaction` do ADVPL.

## 3. Contrato de um domínio (`js/dominios/<id>.js`)

```js
export const id = "suprimentos";
export function semente(E, hoje) { /* cria as coleções do domínio */ }
export const rotas = [
  { rota: "POST /api/hm/v1/solicitacoes", papeis: ["suprimentos", "farmacia"], descricao: "Texto sem acento",
    fn: ctx => { /* ... */ ctx.registro = "Resumo para a auditoria"; return ok({ numero }, 201); } }
];
export function alertas(E, filial, hoje)    { return [{ tom: "critico" | "atencao" | "info", modulo: "Compras", texto: "...", link: "#/compras/aprovar" }]; }
export function indicadores(E, filial, hoje) { return [{ rotulo: "...", valor: 12, formato: "moeda" | "pct" | undefined, tom, link, detalhe, destaque: true }]; }
```

- `ctx` = `{ E, hoje, agora, filial, papel, params, corpo, query, registro, catalogo, dominios }`.
- `papeis` ausente = todos os perfis. O perfil **gestor** passa em tudo.
- `ctx.registro`: resumo humano da gravação, vai para a auditoria (sem acento).
- `indicadores[].destaque = true`: o indicador vira coluna na "Visão do complexo" do painel.
- `alertas` e `indicadores` são chamados para **cada** unidade: devolva lista vazia quando não se aplica
  (ex.: leitos na faculdade).
- A ordem das sementes está em `dominios/registro.js`:
  `cadastros, estoque, academico, assistencial, cirurgia, suprimentos, financeiro, patrimonio, painel`.

## 4. Perfis (papéis)

| Perfil | Quem é | Vê |
|---|---|---|
| gestor | Direção do complexo | tudo |
| assistencial | Enfermagem e médicos | pacientes, leitos, centro cirúrgico, prescrição, requisição de kit |
| farmacia | Farmácia e almoxarifado | dispensação, estoque, transferência, recebimento |
| suprimentos | Compras | solicitações, aprovação, pedidos, recebimento |
| financeiro | Financeiro e controladoria | contas a pagar e receber, custos, patrimônio, visão do complexo |
| academico | Ensino e pesquisa | cursos, alunos, estágios, projetos de pesquisa |

No app o perfil é escolhido no alto da tela (simulação). Num Protheus de verdade o perfil viria do
usuário logado (token do REST), nunca de um header que o próprio app escolhe.

## 5. As tabelas (coleções do estado) e quem grava

| Coleção | Equivalente Protheus | Dono | Quem mais grava (por função exportada) |
|---|---|---|---|
| `filiais, produtos, ccs, kits, fornecedores` | SM0, SB1, CTT, ZZ1/ZZ2, SA2 | cadastros | — |
| `sb2, sb8` | SB2, SB8 | estoque | via `gravarSaida` / `gravarEntrada` |
| `sd3` | SD3 | estoque | farmácia (dispensação) e centro cirúrgico (kit), via `gravarSaida` |
| `zz3` | ZZ3 | estoque | centro cirúrgico via `requisitarKit` |
| `pacientes` | (SA1 do hospital) | assistencial | — |
| `leitos, internacoes` | (específico) | assistencial | — |
| `cirurgias` | (específico) | cirurgia | — |
| `prescricoes` | (específico) | cirurgia (farmácia) | — |
| `sc1, sc7, sf1` | SC1, SC7, SF1/SD1 | suprimentos | — |
| `se1` | SE1 | financeiro | assistencial (alta) e acadêmico (mensalidades) via `criarTituloReceber` |
| `se2` | SE2 | financeiro | suprimentos (nota) e patrimônio (manutenção externa) via `criarTituloPagar` |
| `sn1, manutencoes` | SN1/SN3, (manutenção) | patrimonio | — |
| `cursos, alunos, estagios` | (específico) | academico | — |
| `projetos` | (específico) | academico | — |
| `auditoria, seq` | (log) | roteador | todos via `proximo` |

### Funções compartilhadas

- **cadastros.js**: `produto(E, cod)`, `descCC(E, filial, cc)`, `validaCC(E, filial, cc)` (U_HMVLDCC),
  `criarTituloPagar(E, {filial, fornecedor, valor, emissao, vencimento, historico, origem})`,
  `criarTituloReceber(E, {filial, cliente, valor, emissao, vencimento, historico, origem, prontuario})`.
  Título: `{filial, numero, ..., valor, saldo, baixas: []}`.
- **estoque.js**: `planejarItens(E, filial, itens, hoje)` → `{erro}` ou `{planos}`;
  `planejarSaida`, `gravarSaida(E, cab, produto, linhas)` com `cab = {filial, doc, emissao, tm, cc, projeto, paciente, origem}`;
  `gravarEntrada(E, filial, produto, lote, validade, quantidade)`; `novoDoc(E)`;
  `requisitarKit(E, filial, {kit, quantidade, cirurgia, centroCusto?, complementar?, paciente?}, hoje)`;
  `saldoArmazem`, `disponivel`, `lotesFEFO`; TMs `TM_REQUISICAO "501"`, `TM_DISPENSACAO "502"`, `TM_TRANSF_SAI "999"`, `TM_TRANSF_ENT "499"`.
  **Consumo** (custo de setor) = SD3 com TM de 501 a 998 e `estorno: false`. Transferência (999/499) não é consumo.
- **assistencial.js**: `paciente(E, prontuario)`, `internacaoAtiva(E, filial, prontuario)`, `leito(E, filial, codigo)`.
- **academico.js**: `projeto(E, codigo)`, `consumoProjeto(E, codigo)`.

## 6. Contrato de uma tela (`js/telas/<id>.js`)

```js
export async function render(el, app, sub) { /* desenha dentro de el (uma <section> nova) */ }
```

- `sub` é o resto do hash: `#/estoque/alertas` → `sub = "alertas"`.
- `app`: `chamar(metodo, caminho, corpo)`, `filial`, `papel`, `cad` (cadastros), `unidade`, `hoje`,
  `pode(papeis)`, `navegar(hash)`, `toast(msg, tom)`, `confirmar(msg, {ok, perigo})`, `recarregarCadastros()`.
- Peças prontas: `ui.js` (formatação, tabela, KPIs, gráficos, formulários, avisos) e
  `telas/comum.js` (`montarAbas`, `carregar`, `mostrarResultado`, `blocoItens`/`ligarItens`/`lerItens`,
  `comBotao`, `tabelaItens`, opções de produtos, centros de custo, unidades e fornecedores).
- Toda gravação mostra o resultado com **"Ver chamada da API"** (pedido e resposta): o app também
  serve para mostrar o contrato da API numa entrevista.
- Gráficos: `barras` (uma série), `empilhadas` (até 4 séries, legenda, cores em ordem fixa),
  `medidor` (quanto de um total). Todo gráfico tem dica ao passar o mouse e "Ver tabela".
  Estado (ok/atenção/crítico) sempre com ícone e texto, nunca só cor.

## 7. Telas

| Grupo | Tela | Arquivo |
|---|---|---|
| Início | Painel (alertas de todos os módulos, números, visão do complexo) | `telas/painel.js` |
| Assistencial | Pacientes · Leitos e internação · Centro cirúrgico · Farmácia | `pacientes.js`, `leitos.js`, `cirurgias.js`, `farmacia.js` |
| Suprimentos | Estoque · Compras · Recebimento | `estoque.js`, `compras.js`, `recebimento.js` |
| Administrativo | Financeiro · Custos · Patrimônio | `financeiro.js`, `custos.js`, `patrimonio.js` |
| Acadêmico | Ensino · Pesquisa | `ensino.js`, `pesquisa.js` |
| Sistema | Alertas · Auditoria · Sobre e conexão | `alertas.js`, `auditoria.js`, `sobre.js` |

Cada tela é um módulo carregado **só quando aberto** (`import()` dinâmico). O service worker guarda
todos para o app abrir sem internet; a lista é gerada por `npm run casca` e um teste confere.

## 8. Fluxos que atravessam módulos

1. **Cirurgia → estoque**: realizar a cirurgia requisita o kit (`requisitarKit`) com o número da
   cirurgia e o paciente; o consumo cai no CC do centro cirúrgico e na conta do paciente.
2. **Prescrição → farmácia → estoque**: o médico prescreve para um paciente internado; a farmácia
   dispensa (TM 502, FEFO, CC do setor do leito, paciente na SD3).
3. **Alta → financeiro**: a alta fecha a conta (diárias + materiais e medicamentos do paciente) e gera
   um título a receber (SE1) para o convênio ou o paciente.
4. **Ponto de pedido → compras → recebimento → estoque + financeiro**: o alerta de estoque sugere a
   solicitação de compra; aprovada, vira pedido; a nota de entrada dá entrada nos lotes
   (`gravarEntrada`) e gera o título a pagar (SE2).
5. **Pesquisa → estoque → custos**: a requisição avulsa com projeto baixa do estoque e consome a verba
   de materiais do projeto.
6. **Patrimônio → financeiro**: a manutenção externa de um equipamento gera título a pagar.
7. **Faculdade → financeiro**: as mensalidades do mês viram títulos a receber da unidade 04.

## 9. Como rodar e testar

```
cd app
npm start        # http://localhost:8080 (modo API)
npm test         # todos os testes (núcleo, domínios, API por HTTP, contratos)
npm run casca    # depois de criar ou apagar um arquivo do app
npm run rotas    # depois de criar ou mudar uma rota (atualiza a seção 10)
```

No GitHub Pages o app roda em modo demonstração (não há `config.json` lá).

## 10. Catálogo de rotas

Gerado a partir do próprio roteador (`npm run rotas`); um teste falha se esta tabela ficar diferente do código.
A mesma lista sai da API em `GET /api/hm/v1/rotas` e aparece na tela *Sobre e conexão*.

<!-- ROTAS:INICIO (gerado por npm run rotas; nao editar a mao) -->
70 rotas em 9 domínios. Prefixo: `/api/hm/v1`.

**cadastros** (2)

| Método | Caminho | Perfis | O que faz |
|---|---|---|---|
| GET | `/api/hm/v1/cadastros` | todos | Unidades, produtos, centros de custo, kits, fornecedores e perfis (para as telas) |
| GET | `/api/hm/v1/rotas` | todos | Catalogo da API: todas as rotas, quem pode chamar e o que fazem |

**estoque** (8)

| Método | Caminho | Perfis | O que faz |
|---|---|---|---|
| GET | `/api/hm/v1/saldo` | todos | Saldo de um material na unidade, com lotes validos em ordem FEFO (HMESTAPI) |
| GET | `/api/hm/v1/estoque` | todos | Posicao de estoque da unidade: todos os materiais, com saldo, vencido e valor |
| POST | `/api/hm/v1/requisicoes` | assistencial, farmacia | Requisita um kit cirurgico para uma cirurgia (U_HMRQKIT) |
| GET | `/api/hm/v1/requisicoes` | todos | Requisicoes de kit da unidade, por cirurgia ou dos ultimos dias, com o que saiu de cada lote |
| POST | `/api/hm/v1/requisicoes-avulsas` | assistencial, farmacia, academico | Requisicao de materiais para um setor (ou projeto de pesquisa), sem kit |
| POST | `/api/hm/v1/transferencias` | farmacia | Transfere materiais desta unidade para outra (sai por FEFO e entra com o mesmo lote) |
| GET | `/api/hm/v1/movimentos` | todos | Movimentos internos (SD3) da unidade: requisicoes, dispensacoes e transferencias |
| GET | `/api/hm/v1/alertas` | todos | Materiais abaixo do ponto de pedido e lotes vencidos ou vencendo (job HMEST004) |

**academico** (13)

| Método | Caminho | Perfis | O que faz |
|---|---|---|---|
| GET | `/api/hm/v1/cursos` | todos | Cursos da faculdade (graduacao, residencia e pos) com vagas ocupadas e livres |
| GET | `/api/hm/v1/alunos` | academico, financeiro | Alunos por curso, situacao ou busca por nome/RA, com mensalidade liquida e estagio atual |
| POST | `/api/hm/v1/alunos` | academico | Matricula um aluno num curso (so na unidade 04; curso existe e tem vaga) |
| POST | `/api/hm/v1/alunos/:ra/situacao` | academico | Tranca, reativa ou forma um aluno (formado nao volta; quem tem estagio aberto nao tranca) |
| GET | `/api/hm/v1/estagios` | academico, assistencial | Estagios: num hospital, os estagiarios daquele hospital; na faculdade, todos. Com o quadro de vagas por setor |
| POST | `/api/hm/v1/estagios` | academico | Agenda um estagio num setor de hospital (aluno ativo, setor valido, limite do setor, sem sobrepor) |
| POST | `/api/hm/v1/estagios/:numero/avaliacao` | academico | Lanca a nota do estagio (0 a 10), so quando termina em ate 7 dias ou ja terminou |
| POST | `/api/hm/v1/mensalidades/gerar` | academico, financeiro | Gera as mensalidades da competencia (titulos a receber SE1 da unidade 04), com o desconto da bolsa |
| GET | `/api/hm/v1/mensalidades` | academico, financeiro | Mensalidades de uma competencia (titulos SE1 com origem MENS); se ainda nao gerada, mostra a previa |
| GET | `/api/hm/v1/projetos` | academico, financeiro, assistencial, farmacia | Projetos de pesquisa com consumo de materiais (SD3), percentual da verba usada e situacao |
| GET | `/api/hm/v1/projetos/:codigo` | academico, financeiro | Detalhe do projeto: consumo por material e os movimentos da SD3 com o codigo do projeto |
| POST | `/api/hm/v1/projetos` | academico | Cadastra um projeto de pesquisa na unidade 04 (centro de custo valido la, verba de materiais) |
| POST | `/api/hm/v1/projetos/:codigo/situacao` | academico | Suspende, reativa ou encerra um projeto (encerrado nao volta) |

**assistencial** (10)

| Método | Caminho | Perfis | O que faz |
|---|---|---|---|
| GET | `/api/hm/v1/pacientes` | assistencial, farmacia, financeiro | Busca pacientes do complexo por nome ou prontuario, com idade e internacao atual |
| GET | `/api/hm/v1/pacientes/:prontuario` | assistencial, farmacia, financeiro | Ficha do paciente: dados, internacoes no complexo, materiais e medicamentos (SD3) e cirurgias |
| POST | `/api/hm/v1/pacientes` | assistencial | Cadastra paciente no complexo (nome, nascimento, sexo, convenio); recusa duplicado |
| GET | `/api/hm/v1/convenios` | assistencial, farmacia, financeiro | Convenios atendidos e prazo de vencimento da conta de cada um |
| GET | `/api/hm/v1/leitos` | assistencial, farmacia, financeiro | Leitos da unidade por setor, com situacao, paciente e dias de internacao |
| POST | `/api/hm/v1/leitos/:codigo/situacao` | assistencial | Muda a situacao de um leito sem paciente (livre, higienizacao ou bloqueado) |
| GET | `/api/hm/v1/internacoes` | assistencial, farmacia, financeiro | Internacoes da unidade (status internado ou alta), com conta parcial ou conta fechada |
| POST | `/api/hm/v1/internacoes` | assistencial | Interna um paciente num leito livre da unidade (um paciente, uma internacao no complexo) |
| POST | `/api/hm/v1/internacoes/:numero/transferencia` | assistencial | Transfere o paciente para outro leito livre da mesma unidade; o antigo vai para higienizacao |
| POST | `/api/hm/v1/internacoes/:numero/alta` | assistencial | Da alta: fecha a conta (diarias + materiais do paciente) e gera o titulo a receber (SE1) |

**cirurgia** (10)

| Método | Caminho | Perfis | O que faz |
|---|---|---|---|
| GET | `/api/hm/v1/cirurgias` | assistencial, farmacia | Agenda do centro cirurgico de um dia (data=AAAA-MM-DD, padrao hoje) ou historico (dias=N), com saldo do kit |
| GET | `/api/hm/v1/cirurgias/opcoes` | assistencial, farmacia | Opcoes do agendamento: salas da unidade (com centro de custo), kits com saldo agora, pacientes e cirurgioes |
| POST | `/api/hm/v1/cirurgias` | assistencial | Agenda uma cirurgia: paciente, data, hora, sala e kit (a sala define o centro de custo) |
| POST | `/api/hm/v1/cirurgias/:numero/realizar` | assistencial | Registra a cirurgia como realizada e requisita o kit (U_HMRQKIT) no CC do centro cirurgico e na conta do paciente |
| POST | `/api/hm/v1/cirurgias/:numero/cancelar` | assistencial | Cancela uma cirurgia agendada (motivo obrigatorio); a sala fica livre no horario |
| GET | `/api/hm/v1/prescricoes` | assistencial, farmacia | Prescricoes da unidade (status=pendente\|dispensada\|cancelada, dias=N), com saldo de cada item e o que saiu de cada lote |
| GET | `/api/hm/v1/prescricoes/pacientes` | assistencial, farmacia | Pacientes internados agora na unidade (para prescrever) e medicamentos com o saldo disponivel |
| POST | `/api/hm/v1/prescricoes` | assistencial | Prescreve medicamentos para paciente internado na unidade (recusa medicamento a que o paciente eh alergico) |
| POST | `/api/hm/v1/prescricoes/:numero/dispensar` | farmacia | Dispensa a prescricao: baixa por FEFO (TM 502) no centro de custo do setor da internacao e na conta do paciente |
| POST | `/api/hm/v1/prescricoes/:numero/cancelar` | assistencial | Cancela uma prescricao pendente (motivo opcional) |

**suprimentos** (10)

| Método | Caminho | Perfis | O que faz |
|---|---|---|---|
| GET | `/api/hm/v1/solicitacoes` | todos | Solicitacoes de compra da unidade (SC1), com filtro opcional por status, e a alcada de Compras |
| POST | `/api/hm/v1/solicitacoes` | suprimentos, farmacia, assistencial, academico | Solicitacao de compra de um setor (MATA110): centro de custo, itens e valor estimado pelo custo do cadastro |
| GET | `/api/hm/v1/solicitacoes/sugestao` | todos | Previa da sugestao pelo ponto de pedido: materiais abaixo do ponto e quantidade (2 x ponto - saldo) |
| POST | `/api/hm/v1/solicitacoes/sugestao` | suprimentos, farmacia | Gera a solicitacao de compra com os materiais abaixo do ponto de pedido (MATA170), no CC do almoxarifado |
| POST | `/api/hm/v1/solicitacoes/:numero/aprovar` | suprimentos | Aprova uma solicitacao aberta. Alcada: Compras aprova ate R$ 5.000,00; acima disso, so a Gestao |
| POST | `/api/hm/v1/solicitacoes/:numero/reprovar` | suprimentos | Reprova uma solicitacao aberta, com motivo obrigatorio |
| GET | `/api/hm/v1/pedidos` | todos | Pedidos de compra da unidade (SC7) com o que falta receber; status pode ser lista (aberto,parcial) |
| POST | `/api/hm/v1/pedidos` | suprimentos | Pedido de compra (MATA121) a partir de solicitacoes aprovadas da unidade, para um fornecedor |
| POST | `/api/hm/v1/notas-entrada` | suprimentos, farmacia | Nota fiscal de entrada (MATA103) contra um pedido: entrada nos lotes do estoque e titulo a pagar (SE2) |
| GET | `/api/hm/v1/notas-entrada` | todos | Notas fiscais de entrada da unidade dos ultimos dias, com o titulo a pagar que cada uma gerou |

**financeiro** (8)

| Método | Caminho | Perfis | O que faz |
|---|---|---|---|
| GET | `/api/hm/v1/titulos-receber` | financeiro | Titulos a receber (SE1) da unidade. status: aberto (inclui vencidos), vencido, baixado ou todos |
| GET | `/api/hm/v1/titulos-pagar` | financeiro | Titulos a pagar (SE2) da unidade. status: aberto (inclui vencidos), vencido, baixado ou todos |
| POST | `/api/hm/v1/titulos-receber/:numero/baixa` | financeiro | Baixa (recebimento) total ou parcial de um titulo a receber, com juros e desconto (FINA070) |
| POST | `/api/hm/v1/titulos-pagar/:numero/baixa` | financeiro | Baixa (pagamento) total ou parcial de um titulo a pagar, com juros e desconto (FINA080) |
| GET | `/api/hm/v1/fluxo-caixa` | financeiro | Fluxo de caixa: titulos em aberto a receber e a pagar por semana e saldo projetado (FINC020) |
| GET | `/api/hm/v1/custos` | financeiro, suprimentos | Custo de consumo da unidade (SD3, TM 501 a 998, sem estorno) por centro de custo, produto ou tipo |
| GET | `/api/hm/v1/custos/complexo` | financeiro | Custo de consumo de cada unidade do complexo, separado em material de consumo (MC) e medicamento (ME) |
| GET | `/api/hm/v1/custos/projetos` | financeiro, suprimentos, academico | Projetos de pesquisa da unidade: verba de materiais, consumo (SD3 com projeto) e percentual usado |

**patrimonio** (6)

| Método | Caminho | Perfis | O que faz |
|---|---|---|---|
| GET | `/api/hm/v1/bens` | financeiro, suprimentos, assistencial | Bens do ativo fixo da unidade (SN1) com depreciacao linear, valor contabil e preventiva |
| POST | `/api/hm/v1/bens` | financeiro | Cadastra um bem no ativo fixo (plaqueta automatica; centro de custo validado por U_HMVLDCC) |
| POST | `/api/hm/v1/bens/:codigo/manutencoes` | assistencial, suprimentos, financeiro | Abre uma ordem de manutencao (corretiva ou preventiva); o bem fica em manutencao |
| GET | `/api/hm/v1/manutencoes` | financeiro, suprimentos, assistencial | Ordens de manutencao da unidade (status aberta, concluida ou todas), com dias parado |
| POST | `/api/hm/v1/manutencoes/:numero/concluir` | suprimentos, financeiro | Conclui a ordem de manutencao; o bem volta a ativo. Externa com custo gera titulo a pagar (SE2) |
| POST | `/api/hm/v1/bens/:codigo/baixa` | financeiro | Baixa do bem (venda, perda, obsolescencia): a depreciacao para na data da baixa |

**painel** (3)

| Método | Caminho | Perfis | O que faz |
|---|---|---|---|
| GET | `/api/hm/v1/painel` | todos | Indicadores e alertas da unidade, de todos os modulos |
| GET | `/api/hm/v1/painel/complexo` | financeiro | Visao do complexo: resumo de cada unidade lado a lado |
| GET | `/api/hm/v1/auditoria` | todos | Quem fez o que: todas as gravacoes que deram certo, da mais recente para a mais antiga |
<!-- ROTAS:FIM -->
