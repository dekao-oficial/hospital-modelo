# App de celular e API simulada

Um app de celular (PWA) que consulta saldo com lotes, requisita kit cirúrgico e mostra alertas.
Ele usa o **mesmo contrato** da API em TLPP ([HMESTAPI.tlpp](../src/api/HMESTAPI.tlpp)).

- **Ver rodando:** https://dekao-oficial.github.io/hospital-modelo/ (modo demonstração: as regras rodam no próprio aparelho).
- **Instalar no celular:** abrir o endereço no navegador do celular e usar *Adicionar à tela inicial*.

## Como rodar no computador

Precisa só do Node 20 ou mais novo. Não há dependências para instalar.

```powershell
cd app
npm start
```

Abra http://localhost:8080. O app percebe que está sendo servido pela API simulada (ela responde um `config.json`) e passa a chamar HTTP de verdade.

```powershell
npm test
```

Roda 16 testes: as regras (FEFO, lote vencido, faltas juntas, recusas) e a API simulada (códigos HTTP, corpo inválido, corpo grande demais, rota e método errados).

## As três formas de rodar

| Modo | Onde as regras rodam | Quando usar |
|---|---|---|
| Demonstração | No próprio aparelho (`regras.js`), com o estoque guardado no navegador | Mostrar o app sem servidor (é o que o GitHub Pages publica) |
| API simulada | Num servidor Node (`app/api-simulada/server.js`), com os dados em memória | Ver o app chamando HTTP, com os mesmos códigos e corpos da API real |
| Protheus | No Protheus, pelas funções `U_HMRQKIT`, `U_HMLOTES`, `U_HMALEMIN` e `U_HMALEVEN` | Uso real (não testado: não tenho ambiente) |

A troca fica na aba **Sobre → Fonte dos dados**. As telas não mudam: todas chamam a mesma função `chamar(método, caminho, corpo)`, que devolve `{status, corpo}`. No modo demonstração ela chama as regras locais; no modo API, faz o `fetch`.

## Contrato

O header `tenantId` (empresa,filial) vai em toda chamada, como o REST do Protheus espera.

| Método e caminho | Sucesso | Erros |
|---|---|---|
| `GET /api/hm/v1/saldo?produto=&local=` | 200 `{produto, descricao, local, unidade, saldo, pontoPedido, lotes[{lote, validade, disponivel}]}` | 400 sem produto · 404 produto não existe |
| `POST /api/hm/v1/requisicoes` corpo `{kit, quantidade, centroCusto?, cirurgia}` | 201 `{numero, documento, mensagem, itens[{produto, descricao, local, unidade, lote, validade, quantidade}]}` | 400 corpo mal formado · 422 a regra recusou (kit, centro de custo, saldo, limites) |
| `GET /api/hm/v1/alertas?dias=30` | 200 `{dias, pontoPedido[...], lotes[{..., vencido, dias}]}` | 400 `dias` fora de 0 a 365 |
| `POST /demo/reiniciar` | 200 (só na simulação: volta o estoque ao início) | |

- `saldo` é o saldo do armazém (SB2), que **inclui lote vencido**; `lotes` traz só os válidos. A diferença é o que está vencido na prateleira, e o app mostra isso.
- `itens` diz **qual lote pegar**, linha a linha. É o que o enfermeiro precisa na prateleira.
- 400 é "o pedido veio errado" (quem chamou precisa corrigir o programa); 422 é "o pedido está certo, mas a regra recusou" (quem usa precisa corrigir o dado).

## Correspondência com os fontes

| App (`regras.js`) | Fonte ADVPL/TLPP |
|---|---|
| `validaCC` | `U_HMVLDCC` (HMESTLIB.prw) |
| `lotesFEFO` | `U_HMLOTES` (HMESTLIB.prw) |
| `requisitar` | validação da API + `U_HMRQKIT` (HMEST002.prw) |
| `consultarSaldo` | `HMApiSaldo` (HMESTAPI.tlpp) |
| `alertas` | `U_HMALEMIN` e `U_HMALEVEN` (HMESTLIB.prw), as mesmas do job HMEST004 |

As mensagens de erro são as mesmas dos fontes, sem acento, como viriam do Protheus.

## PWA (funciona como app instalado)

- `manifest.webmanifest`: nome, cor e ícones (192 e 512 px, *maskable*).
- `sw.js` (service worker): guarda a "casca" (HTML, regras, ícones) para abrir sem internet.
  **Dado de estoque nunca vem do cache:** `/api/`, `/demo/` e `config.json` vão sempre para a rede.
- Ao mudar um arquivo da casca, sobe a versão (`VERSAO`) no `sw.js` para o celular baixar de novo.

## Para apontar para um Protheus de verdade (não testado)

1. **Endereço:** em *Fonte dos dados → API*, informar o endereço do servidor REST (o que vem antes de `/api/...`).
2. **HTTPS:** o app publicado é `https`; o navegador bloqueia chamada para `http`. O REST precisa estar em `https`.
3. **CORS:** o REST precisa aceitar chamadas vindas do endereço do app. `TODO: confirmar no TDN a configuração de CORS do REST.`
4. **Autenticação:** o app ainda não envia credencial. `TODO: confirmar no TDN a forma configurada no ambiente (Basic ou OAuth2) e acrescentar o header no adaptador.`

## Qualidade (GitHub Actions)

- [`qualidade.yml`](../.github/workflows/qualidade.yml): a cada push, roda os testes e o [verificador dos fontes](../ferramentas/verifica-fontes.js).
  O verificador não compila; confere o que dá para conferir lendo o texto: só ASCII, `EndSql` na coluna 1, um `%notDel%` e um `%xfilial%` para cada `%table%`, `RecLock` com `MsUnlock`, transação e trava fechadas, `GetSXENum` com `ConfirmSX8`/`RollBackSX8`, alias de query fechado, tamanho dos nomes de função, nada de `ConOut`, nada de `CRLF` em `.tlpp`.
- [`pages.yml`](../.github/workflows/pages.yml): quando o app muda, roda os testes e publica **só os arquivos do app** no GitHub Pages.

## Limitações (de propósito)

- Dados fictícios. As validades são relativas ao dia de hoje, para a demonstração não envelhecer.
- Um armazém por produto no catálogo da demonstração.
- No modo demonstração, o estoque fica só no navegador daquele aparelho.
