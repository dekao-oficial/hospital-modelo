# 07 · O sistema do complexo (app, Sprints 8 e 9)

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

Na Sprint 9 entraram quatro módulos que fecham o ciclo do complexo: **Pessoas** (RH, escala de
plantão e folha), **Ambulatório** (agenda de consultas), **Segurança do paciente** (notificação de
incidentes) e **Contabilidade** (razão, balancete e DRE gerados dos outros módulos). Também entraram a
busca global, os atalhos por perfil, o tema claro/escuro e as tabelas em cartões no celular.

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
- **Texto sem acento** com `semAcento()` (mensagens da API, auditoria) e **busca** com `chaveBusca()`
  (sem acento e minúscula), os dois em `nucleo/util.js`: um lugar só, um teste confere que nenhum
  domínio tem cópia própria. Competência na tela como `12/2026` (`mesAno()`, em `nucleo/datas.js`), nunca `2026-12`.
- **Folha fechada trava o mês**: admissão, férias e cancelamento de férias numa competência fechada
  devolvem 409 ("reabra a folha"), para o que foi pago não mudar depois.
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

- `ctx` = `{ E, hoje, agora, filial, papel, params, corpo, query, registro, anonimo, catalogo, dominios }`.
- `ctx.anonimo = true`: a auditoria grava o perfil como `"-"` (notificação anônima de incidente: quem
  notifica não pode ser identificado nem pelo log).
- `buscar(E, filial, q, papel)` (opcional): devolve `[{tipo, titulo, detalhe, link}]` para a busca global
  (`GET /api/hm/v1/busca`). Cada domínio só devolve o que aquele perfil pode ver: funcionário para RH
  e assistencial (sem salário), paciente para assistencial, farmácia e financeiro, conta contábil
  para financeiro. A tela ainda esconde o resultado cuja tela o perfil não abre.
- `papeis` ausente = todos os perfis. O perfil **gestor** passa em tudo.
- `ctx.registro`: resumo humano da gravação, vai para a auditoria (sem acento).
- `indicadores[].destaque = true`: o indicador vira coluna na "Visão do complexo" do painel.
- `alertas` e `indicadores` são chamados para **cada** unidade: devolva lista vazia quando não se aplica
  (ex.: leitos na faculdade).
- A ordem das sementes está em `dominios/registro.js`:
  `cadastros, estoque, academico, assistencial, cirurgia, suprimentos, financeiro, patrimonio, rh, agenda, qualidade, contabil, painel`.
  A contabilidade não tem semente: o razão é calculado dos outros módulos a cada consulta.

## 4. Perfis (papéis)

| Perfil | Quem é | Vê |
|---|---|---|
| gestor | Direção do complexo | tudo |
| assistencial | Enfermagem e médicos | pacientes, leitos, centro cirúrgico, prescrição, requisição de kit |
| farmacia | Farmácia e almoxarifado | dispensação, estoque, transferência, recebimento |
| suprimentos | Compras | solicitações, aprovação, pedidos, recebimento |
| financeiro | Financeiro e controladoria | contas a pagar e receber, custos, patrimônio, visão do complexo |
| academico | Ensino e pesquisa | cursos, alunos, estágios, projetos de pesquisa |
| rh | Departamento pessoal | funcionários, férias, afastamentos, saúde ocupacional, escala, folha e holerites |

Financeiro também vê a **contabilidade** (DRE, balancete, razão) e o custo de pessoal por setor;
salário individual e holerite ficam só com RH e gestão (LGPD: dado pessoal que não é preciso para
a função do outro perfil). Notificação de incidente pode ser feita por qualquer perfil, inclusive
anônima.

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
| `funcoes, funcionarios` | SRJ, SRA | rh | — |
| `ferias, afastamentos` | SRF/SRH, SR8 | rh | — |
| `plantoes` | (escala; no Protheus, Ponto Eletrônico) | rh | — |
| `folhas` | SRC/SRD (movimento e acumulado) | rh | — |
| `rh.implantacao` | (parâmetro) | rh | — (primeira competência do sistema; a contabilidade começa nela) |
| `consultas` | (agenda do SIGAHSP: conferir no TDN) | agenda | — |
| `notificacoes` | (específico) | qualidade | — |
| razão contábil | CT1 (plano), CT5 (LP), CT2 (lançamentos) | contabil | **não é gravado**: nasce dos fatos dos módulos a cada consulta |
| `projetos` | (específico) | academico | — |
| `auditoria, seq` | (log) | roteador | todos via `proximo` (chaves novas: `SRA`, `SRH`, `SR8`, `PLT`, `AMB`, `NSP`) |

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
- **rh.js**: `funcionario(E, filial, matricula)`, `ausencia(E, f, data)` (férias, afastamento, desligado,
  ASO inapto: "" = disponível), `impedimento(E, f, data, turno)` (todas as regras da escala),
  `calcularFolha`, `folhaDe(E, filial, competencia)`, `custoPessoalPorCC`, `calcInss`, `calcIrrf`.
  A folha gera os títulos a pagar (líquido, FGTS, INSS, IRRF) via `criarTituloPagar`.
- **agenda.js**: `horarios(E, f, data)` (grade calculada, não gravada), `valorDa` (tabela + retorno
  gratuito), `recusa` (por que uma ação não pode). Consulta particular atendida gera SE1.
- **qualidade.js**: `resumo(E, filial, hoje, dias)` (indicadores por 1.000 pacientes-dia),
  `prazoNotivisa(n)`.
- **contabil.js**: `razao(E, filial, de, ate, hoje)` → `{lancamentos, pendencias}`, `balancete(lancamentos)`,
  `dre(lancamentos)`, `PLANO`, `LPS`. Cada LP é uma função que lê os fatos de um módulo (SD3, SF1, SE1,
  SE2, folha, férias, rescisão, depreciação) e devolve lançamentos em partida dobrada.

## 6. Contrato de uma tela (`js/telas/<id>.js`)

```js
export async function render(el, app, sub) { /* desenha dentro de el (uma <section> nova) */ }
```

- `sub` é o resto do hash: `#/estoque/alertas` → `sub = "alertas"`; `#/estoque/saldo/MAT000104` →
  `sub = "saldo/MAT000104"` (a aba e o registro: é assim que a busca global abre o item certo).
- `app`: `chamar(metodo, caminho, corpo)`, `filial`, `papel`, `cad` (cadastros), `unidade`, `hoje`,
  `pode(papeis)`, `navegar(hash)`, `toast(msg, tom)`, `confirmar(msg, {ok, perigo})`, `recarregarCadastros()`,
  `trocarFilial(filial, hash)`, `buscar()` (abre a busca global), `tema` / `definirTema("auto"|"claro"|"escuro")`.
- `tabela()` do `ui.js` vira **cartões** em tela estreita (até 640 px): cada linha é um cartão, a
  primeira coluna é o título e as outras aparecem como "rótulo: valor". Tabela feita à mão (DRE,
  balancete, holerite) continua tabela, com rolagem lateral.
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
| Assistencial | Ambulatório · Segurança do paciente | `agenda.js`, `qualidade.js` |
| Suprimentos | Estoque · Compras · Recebimento | `estoque.js`, `compras.js`, `recebimento.js` |
| Pessoas | Pessoas (quadro, ficha, férias, saúde, admissão) · Escala de plantão · Folha de pagamento | `rh.js`, `escala.js`, `folha.js` |
| Administrativo | Financeiro · Contabilidade · Custos · Patrimônio | `financeiro.js`, `contabil.js`, `custos.js`, `patrimonio.js` |
| Acadêmico | Ensino · Pesquisa | `ensino.js`, `pesquisa.js` |
| Sistema | Alertas · Auditoria · Sobre e conexão | `alertas.js`, `auditoria.js`, `sobre.js` |

A **busca global** (lupa no alto ou tecla `/`) fica em `js/busca.js`, também carregada à parte.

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
8. **RH → escala**: férias, afastamento, desligamento e ASO vencido ou inapto tiram a pessoa da escala
   sozinhos; a troca de plantão só oferece quem não quebra nenhuma regra (interjornada de 11 h,
   limite de extras, função do grupo).
9. **RH → ambulatório**: médico admitido já tem agenda (a grade é calculada); de férias, some dela.
10. **Folha → financeiro + custos**: fechar a competência gera os títulos a pagar (líquido, FGTS, INSS,
    IRRF) e o custo de pessoal por centro de custo aparece em *Custos* (só financeiro e gestão).
11. **Ambulatório → financeiro**: consulta particular atendida gera título a receber do paciente.
12. **Leitos → segurança do paciente**: os indicadores usam pacientes-dia das internações (quedas e
    lesões por pressão por 1.000 pacientes-dia).
13. **Todos → contabilidade**: cada fato (consumo, nota, título, baixa, folha, férias, rescisão,
    depreciação, baixa de bem) vira lançamento por um LP. Nada é digitado na contabilidade; um fato
    de conta de resultado sem centro de custo aparece como pendência.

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
106 rotas em 13 domínios. Prefixo: `/api/hm/v1`.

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
| GET | `/api/hm/v1/custos` | financeiro, suprimentos | Custo de consumo da unidade (SD3, TM 501 a 998, sem estorno) por centro de custo, produto ou tipo; por setor, tambem depreciacao e pessoal do mes |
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

**rh** (16)

| Método | Caminho | Perfis | O que faz |
|---|---|---|---|
| GET | `/api/hm/v1/rh/parametros` | rh, assistencial, financeiro | Parametros do RH: funcoes (SRJ), escala minima por setor, turnos, tabelas de INSS e IRRF do ano e regras da casa |
| GET | `/api/hm/v1/funcionarios` | rh, assistencial | Quadro de pessoal da unidade (SRA): filtros setor, situacao (ativo, ferias, afastado, desligado, todos) e busca por nome |
| GET | `/api/hm/v1/funcionarios/:matricula` | rh, assistencial | Ficha do funcionario: dados, periodos de ferias com saldo, ferias, afastamentos, ASO e proximos plantoes |
| POST | `/api/hm/v1/funcionarios` | rh | Admissao (GPEA010): matricula automatica, funcao, setor validado por U_HMVLDCC, piso salarial, conselho e ASO admissional |
| POST | `/api/hm/v1/funcionarios/:matricula/ferias` | rh | Programa ferias (CLT 134 a 145): periodo mais antigo com saldo, ate 3 periodos (um com 14+ dias), terco, dobra e titulo a pagar |
| POST | `/api/hm/v1/ferias/:numero/cancelar` | rh | Cancela ferias que ainda nao comecaram; o titulo a pagar sem baixa eh excluido (FINA050) |
| GET | `/api/hm/v1/ferias` | rh | Painel de ferias: periodos com saldo (vencidas, a vencer, em dia) e ferias programadas ou em gozo |
| POST | `/api/hm/v1/funcionarios/:matricula/afastamentos` | rh | Afastamento (SR8): doenca, acidente de trabalho ou maternidade. Doenca e acidente: empresa paga 15 dias, depois INSS |
| POST | `/api/hm/v1/funcionarios/:matricula/aso` | rh | Registra o ASO periodico (apto ou inapto; validade de 12 meses) e, se aplicada, a vacina de hepatite B (NR-32) |
| POST | `/api/hm/v1/funcionarios/:matricula/desligamento` | rh | Desligamento com rescisao simplificada (GPEM040, SRG): saldo, aviso, ferias, 13o, multa do FGTS e titulo a pagar em 10 dias |
| GET | `/api/hm/v1/escala` | rh, assistencial | Escala de plantao de um setor (12x36): dias x turnos com quem esta, quem faltou e o que falta para o minimo |
| GET | `/api/hm/v1/escala/candidatos` | rh, assistencial | Quem pode cobrir um plantao (setor, data, turno, grupo): cada profissional da unidade com o motivo se nao puder |
| POST | `/api/hm/v1/escala/plantoes` | rh, assistencial | Plantao extra (cobre falta; vira hora extra na folha) ou troca (substitui alguem): interjornada de 11h, ASO e limite de extras |
| GET | `/api/hm/v1/folha` | rh, financeiro | Folha da competencia (AAAA-MM): previa calculada ou foto da folha fechada; holerites so para RH e Gestao (LGPD) |
| POST | `/api/hm/v1/folha/:competencia/fechar` | rh | Fecha a folha: grava a foto e gera no financeiro o liquido (5o dia util) e as guias de FGTS, INSS e IRRF (dia 20) |
| POST | `/api/hm/v1/folha/:competencia/reabrir` | rh | Reabre a ultima folha fechada, se nenhum titulo dela foi pago (os titulos sao excluidos) |

**agenda** (9)

| Método | Caminho | Perfis | O que faz |
|---|---|---|---|
| GET | `/api/hm/v1/consultas/opcoes` | assistencial, financeiro | Opcoes do ambulatorio: medicos da unidade com especialidade e grade, convenios com valor, pacientes e regras |
| GET | `/api/hm/v1/consultas/agenda` | assistencial, financeiro | Agenda do ambulatorio num dia (data=AAAA-MM-DD, padrao hoje; medico=matricula): horarios livres e ocupados de cada medico |
| GET | `/api/hm/v1/consultas/indicadores` | assistencial, financeiro | Indicadores do ambulatorio: consultas de hoje, taxa de faltas em 30 dias, ocupacao da agenda em 7 dias e faturamento por convenio |
| POST | `/api/hm/v1/consultas` | assistencial | Marca consulta: horario livre da grade do medico, de hoje ate 60 dias, medico presente no dia, paciente sem outra consulta no horario |
| POST | `/api/hm/v1/consultas/:numero/confirmar` | assistencial | Confirma a presenca do paciente (agendada -> confirmada), antes do horario e com o medico presente no dia |
| POST | `/api/hm/v1/consultas/:numero/chegada` | assistencial | Registra a chegada do paciente (check-in), so no dia da consulta e com o medico presente |
| POST | `/api/hm/v1/consultas/:numero/atender` | assistencial | Registra o atendimento (so depois da chegada). Particular gera titulo a receber (SE1); convenio vai para o faturamento; SUS sem cobranca |
| POST | `/api/hm/v1/consultas/:numero/falta` | assistencial | Registra a falta do paciente: no dia (depois do horario) ou depois, sem chegada registrada |
| POST | `/api/hm/v1/consultas/:numero/cancelar` | assistencial | Cancela a consulta com motivo, antes do horario (medico ausente: a qualquer hora); o horario fica livre |

**qualidade** (6)

| Método | Caminho | Perfis | O que faz |
|---|---|---|---|
| POST | `/api/hm/v1/notificacoes` | todos | Notifica um incidente ao NSP (qualquer perfil; pode ser anonima): ocorrencia ate 30 dias, setor (CC), tipo e dano |
| GET | `/api/hm/v1/notificacoes` | assistencial | Notificacoes da unidade para o NSP (status: aberta, em-analise, concluida, pendentes ou todas; tipo), com prazo do Notivisa |
| GET | `/api/hm/v1/notificacoes/indicadores` | todos | Indicadores do NSP (dias=N, padrao 30): quedas por 1.000 pacientes-dia, incidencia de lesao por pressao, abertas e Notivisa |
| POST | `/api/hm/v1/notificacoes/:numero/analise` | assistencial | Registra ou atualiza a analise do NSP (responsavel, causa raiz, acoes); a notificacao passa a em-analise |
| POST | `/api/hm/v1/notificacoes/:numero/concluir` | assistencial | Conclui a notificacao em analise. Dano grave ou obito exige causa raiz e acao; obito exige o envio ao Notivisa |
| POST | `/api/hm/v1/notificacoes/:numero/notivisa` | assistencial | Registra o envio da notificacao ao Notivisa (data e protocolo); obito tem prazo de 72 h (RDC 36/2013, art. 10) |

**contabil** (4)

| Método | Caminho | Perfis | O que faz |
|---|---|---|---|
| GET | `/api/hm/v1/contabil/plano` | financeiro | Plano de contas (CT1) e lancamentos padrao (CT5) usados na contabilizacao automatica |
| GET | `/api/hm/v1/contabil/lancamentos` | financeiro | Lancamentos (CT2) da competencia, derivados dos modulos. Filtros: conta (analitica), lp e cc |
| GET | `/api/hm/v1/contabil/balancete` | financeiro | Balancete de verificacao do movimento da competencia: debito, credito e saldo por conta (debitos = creditos) |
| GET | `/api/hm/v1/contabil/dre` | financeiro | Demonstracao do resultado da competencia e da anterior (escopo unidade ou complexo, com o resultado de cada unidade) |

**painel** (4)

| Método | Caminho | Perfis | O que faz |
|---|---|---|---|
| GET | `/api/hm/v1/painel` | todos | Indicadores e alertas da unidade, de todos os modulos |
| GET | `/api/hm/v1/painel/complexo` | financeiro | Visao do complexo: resumo de cada unidade lado a lado |
| GET | `/api/hm/v1/busca` | todos | Busca global da unidade: cada modulo procura o que conhece (funcionario, paciente, material, consulta, conta) e so devolve o que o perfil pode ver |
| GET | `/api/hm/v1/auditoria` | todos | Quem fez o que: todas as gravacoes que deram certo, da mais recente para a mais antiga |
<!-- ROTAS:FIM -->
