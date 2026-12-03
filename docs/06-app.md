# App e API simulada

O app começou (Sprint 7) como um app de bolso do estoque: saldo com lotes, requisição de kit e alertas.
Na Sprint 8 ele virou o **sistema do Complexo Hospital Modelo** (fictício): três hospitais e uma
faculdade, com assistencial, suprimentos, financeiro, patrimônio, ensino e pesquisa.
A arquitetura, as convenções e as tabelas estão em [07-sistema-app.md](07-sistema-app.md).

- **Ver rodando:** https://dekao-oficial.github.io/hospital-modelo/ (modo demonstração: as regras rodam no próprio aparelho).
- **Instalar no celular:** abrir o endereço no navegador do celular e usar *Adicionar à tela inicial*.
- **Ver como cada área usa:** no alto da tela, troque a **unidade** (filial) e o **perfil**.

## Como rodar no computador

Precisa só do Node 22 ou mais novo. Não há dependências para instalar.

```powershell
cd app
npm start
```

Abra http://localhost:8080. O app percebe que está sendo servido pela API simulada (ela responde um
`config.json`) e passa a chamar HTTP de verdade.

```powershell
npm test
```

Roda os testes do núcleo (roteador, transação, auditoria), de cada módulo, da API por HTTP e dos
contratos (telas, service worker, mensagens sem acento, tamanho do estado).

## As três formas de rodar

| Modo | Onde as regras rodam | Quando usar |
|---|---|---|
| Demonstração | No próprio aparelho (`js/dominios`), com os dados guardados no navegador | Mostrar o app sem servidor (é o que o GitHub Pages publica) |
| API simulada | Num servidor Node (`api-simulada/server.js`), com os dados em memória | Ver o app chamando HTTP, com os mesmos códigos e corpos de uma API real |
| Protheus | No Protheus, pela API TLPP (`HMESTAPI.tlpp`) e as funções `U_HMRQKIT`, `U_HMLOTES`... | Uso real (só o estoque tem fonte ADVPL; não testado: não tenho ambiente) |

A troca fica em **Sobre e conexão**. As telas não mudam: todas chamam `app.chamar(método, caminho, corpo)`,
que devolve `{status, corpo}`. No modo demonstração ela chama o roteador local; no modo API, faz o `fetch`.

## Contrato

- Header `tenantId` = `empresa,filial` em toda chamada (como o REST do Protheus espera). A filial escolhe a unidade.
- Header `X-HM-Papel` = perfil do usuário. **Só existe na simulação**: num Protheus, quem é o usuário vem do token de login.
- Corpo JSON até 10 KB (maior que isso: 413). Erro sempre como `{ "erro": "mensagem" }`.
- 400 é "o pedido veio errado" (quem chamou precisa corrigir o programa); 422 é "o pedido está certo,
  mas a regra recusou" (quem usa precisa corrigir o dado); 409 é conflito (duplicado, situação não permite);
  403 é perfil sem permissão.
- **Catálogo completo:** `GET /api/hm/v1/rotas` (a própria API se documenta) e a tela *Sobre e conexão*.

As rotas do estoque, que têm fonte ADVPL correspondente:

| Método e caminho | Sucesso | Erros |
|---|---|---|
| `GET /api/hm/v1/saldo?produto=&local=` | 200 `{produto, descricao, local, unidade, saldo, pontoPedido, lotes[{lote, validade, disponivel}]}` | 400 sem produto · 404 produto não existe |
| `POST /api/hm/v1/requisicoes` corpo `{kit, quantidade, centroCusto?, cirurgia, complementar?, paciente?}` | 201 `{numero, documento, mensagem, itens[...]}` | 400 corpo mal formado · 409 kit já requisitado para a cirurgia · 422 a regra recusou |
| `GET /api/hm/v1/alertas?dias=30` | 200 `{dias, pontoPedido[...], lotes[{..., vencido, dias}]}` | 400 `dias` fora de 0 a 365 |
| `POST /demo/reiniciar` | 200 (só na simulação: volta os dados ao início) | |

- `saldo` é o saldo do armazém (SB2), que **inclui lote vencido**; `lotes` traz só os válidos.
- `itens` diz **qual lote pegar**, linha a linha. É o que o enfermeiro precisa na prateleira.

## Correspondência com os fontes

| App (`js/dominios/...`) | Fonte ADVPL/TLPP |
|---|---|
| `validaCC` (cadastros.js) | `U_HMVLDCC` (HMESTLIB.prw) |
| `lotesFEFO` (estoque.js) | `U_HMLOTES` (HMESTLIB.prw) |
| `requisitarKit` (estoque.js) | validação da API + `U_HMRQKIT` (HMEST002.prw) |
| rota `GET /saldo` | `HMApiSaldo` (HMESTAPI.tlpp) |
| `alertasEstoque` | `U_HMALEMIN` e `U_HMALEVEN` (HMESTLIB.prw), as mesmas do job HMEST004 |
| transação do roteador | `Begin Transaction` + `DisarmTransaction` |
| `proximo(E, chave)` | `GetSXENum` + `ConfirmSX8` (o número volta se a gravação falhar) |

As mensagens de erro são as mesmas dos fontes, sem acento, como viriam do Protheus.

## PWA (funciona como app instalado)

- `manifest.webmanifest`: nome, cor e ícones (192 e 512 px, *maskable*).
- `sw.js` (service worker): guarda a "casca" (HTML, CSS, módulos JS, ícones) para abrir sem internet.
  **Dado do hospital nunca vem do cache:** `/api/`, `/demo/` e `config.json` vão sempre para a rede.
- **Rede primeiro:** com internet, cada arquivo vem sempre do servidor (sem aceitar cópia velha do cache do
  navegador); o que está guardado só é usado sem internet.
- Cada tela é um módulo carregado só quando aberto. A lista da casca é gerada por `npm run casca`;
  um teste falha se ela estiver desatualizada. Ao mudar um arquivo, suba a `VERSAO` no `sw.js`.
- **Versão nova:** quando a `VERSAO` muda, o service worker novo assume e **recarrega as janelas abertas** uma vez.
  Sem isso, a página aberta continuaria com os módulos antigos na memória e a próxima tela, carregada da versão
  nova, poderia chamar uma função que o módulo antigo não tem. A recarga é disparada fora da ativação: esperar por
  ela dentro da ativação travaria, porque a própria recarga precisa do service worker já ativo.

## Para apontar para um Protheus de verdade (não testado)

1. **Endereço:** em *Sobre e conexão → API*, informar o endereço do servidor REST (o que vem antes de `/api/...`).
2. **HTTPS:** o app publicado é `https`; o navegador bloqueia chamada para `http`. O REST precisa estar em `https`.
3. **CORS:** o REST precisa aceitar chamadas vindas do endereço do app. `TODO: confirmar no TDN a configuração de CORS do REST.`
4. **Autenticação:** o app ainda não envia credencial. `TODO: confirmar no TDN a forma configurada no ambiente (Basic ou OAuth2) e acrescentar o header no adaptador.`
5. **Escopo:** só as rotas de estoque têm fonte TLPP. As demais (leitos, compras, financeiro...) existem
   apenas na simulação; num projeto real, várias delas seriam as rotinas padrão (solicitação e pedido
   de compra, documento de entrada, contas a receber e a pagar, ativo fixo) chamadas por MsExecAuto,
   e não código novo. `TODO: confirmar no TDN o nome e a versão de cada rotina (ex.: MATA110, MATA121, MATA103, FINA040, FINA050, ATFA012) antes de citar.`

## Qualidade (GitHub Actions)

- [`qualidade.yml`](../.github/workflows/qualidade.yml): a cada push, roda os testes e o [verificador dos fontes](../ferramentas/verifica-fontes.js).
- [`pages.yml`](../.github/workflows/pages.yml): quando o app muda, roda os testes e publica **só os arquivos do app** no GitHub Pages.

## Limitações (de propósito)

- Dados fictícios. Datas relativas ao dia de hoje, para a demonstração não envelhecer.
- Um armazém por produto no catálogo da demonstração.
- No modo demonstração, os dados ficam só no navegador daquele aparelho.
- O perfil é escolhido na tela (simulação). Não há login.
