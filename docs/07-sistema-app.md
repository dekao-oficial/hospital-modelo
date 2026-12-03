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
- **Status HTTP**: 200 leitura, 201 gravou, 400 pedido mal formado (tipo errado, campo faltando),
  403 perfil sem permissão, 404 não existe, 409 conflito (duplicado, estado não permite), 422 a regra
  de negócio recusou. Erro sempre como `{ "erro": "mensagem" }`.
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
```

No GitHub Pages o app roda em modo demonstração (não há `config.json` lá).
