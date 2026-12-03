# Hospital Modelo: gestão de materiais por setor e cirurgia (TOTVS Protheus · BackOffice)

> **Projeto de estudo e portfólio.** O "Hospital Modelo" é fictício.
>
> **Não tenho ambiente Protheus** (é licenciado), então o código **não foi compilado**.
> Cada função, rotina, tabela e ponto de entrada foi conferido no TDN (tdn.totvs.com); os links estão em [docs/04-fontes-tdn.md](docs/04-fontes-tdn.md).
> O que eu não consegui confirmar está marcado no código com `// TODO: confirmar no TDN`.
>
> É assim que eu implementaria.

[![Qualidade](https://github.com/dekao-oficial/hospital-modelo/actions/workflows/qualidade.yml/badge.svg)](https://github.com/dekao-oficial/hospital-modelo/actions/workflows/qualidade.yml)

**Ver o app rodando:** https://dekao-oficial.github.io/hospital-modelo/ (abre no celular; dados simulados). Desde a Sprint 8 ele é o sistema de um **complexo fictício** (três hospitais e uma faculdade de saúde): estoque, centro cirúrgico, leitos, farmácia, compras, financeiro, custos, patrimônio, ensino e pesquisa. Como rodar: [docs/06-app.md](docs/06-app.md) · arquitetura e tabelas: [docs/07-sistema-app.md](docs/07-sistema-app.md).

## O problema

Um hospital consome materiais em cada cirurgia. Sem padrão, cada setor pede de um jeito, o estoque é baixado no centro de custo errado, ninguém enxerga o consumo por setor e o material acaba sem aviso.

## A solução

| # | Parte | Onde | Status |
|---|---|---|---|
| 1 | Dicionário de dados (ZZ1 kit, ZZ2 itens, ZZ3 requisições) | [docs/01-dicionario-dados.md](docs/01-dicionario-dados.md) | ✅ |
| 2 | Cadastro MVC de kits cirúrgicos (capa + itens) | [src/cadastros/HMEST001.prw](src/cadastros/HMEST001.prw) | ✅ |
| 3 | Requisição de kit para cirurgia (MsExecAuto na MATA241 + transação) | [src/movimentos/HMEST002.prw](src/movimentos/HMEST002.prw) | ✅ |
| 4 | Ponto de entrada: exigir o centro de custo do setor | [src/pontos-entrada/MT241TOK.prw](src/pontos-entrada/MT241TOK.prw) | ✅ |
| 5 | Relatório de consumo por setor/centro de custo (TReport + BeginSql) | [src/relatorios/HMEST003.prw](src/relatorios/HMEST003.prw) | ✅ |
| 6 | API REST em TLPP: saldo de material e registro de requisição | [src/api/HMESTAPI.tlpp](src/api/HMESTAPI.tlpp) | ✅ |
| 7 | Job agendado: alerta de materiais abaixo do estoque mínimo | [src/jobs/HMEST004.prw](src/jobs/HMEST004.prw) | ✅ |
| 8 | App de celular (PWA) + API simulada com o mesmo contrato da API TLPP | [app/](app/) · [docs/06-app.md](docs/06-app.md) | ✅ |
| 9 | Sistema do complexo: 4 unidades (filiais), 6 perfis, 15 telas, API simulada com transação e auditoria | [app/js/](app/js/) · [docs/07-sistema-app.md](docs/07-sistema-app.md) | ✅ |
| 10 | Pessoas (RH, escala 12x36, folha), ambulatório, segurança do paciente e contabilidade gerada dos módulos; busca global e app no celular | [docs/07-sistema-app.md](docs/07-sistema-app.md) · [checklist de decisões](docs/08-checklist.md) | ✅ |

## Por onde começar

1. [Fluxo de ponta a ponta](docs/02-fluxo.md): os diagramas mostram como as peças se conversam.
2. [src/movimentos/HMEST002.prw](src/movimentos/HMEST002.prw): o núcleo (requisição com FEFO, MsExecAuto e transação).
3. [Decisões de projeto](docs/03-decisoes.md): o porquê de cada escolha e o que eu descartei.
4. [Fontes no TDN](docs/04-fontes-tdn.md) e [pendências](docs/05-pendencias.md): o que foi conferido e o que eu confirmaria primeiro num ambiente.
5. [Checklist](docs/08-checklist.md): o que o hospital precisa decidir antes de uma regra do app valer de verdade.

A regra central: **uma regra só** (`U_HMRQKIT`) atende a tela do Protheus e a API, e tudo que mexe em estoque passa pela rotina padrão.

O que foi feito em cada etapa, de forma resumida, está no [diário de bordo](docs/diario.md).

## Estrutura

```
├── README.md
├── .github/workflows/            CI (testes + verificador) e publicação no GitHub Pages
├── app/                          app (PWA) do complexo
│   ├── index.html, css/          casca e estilo
│   ├── js/nucleo/                roteador (transação, auditoria, perfis), estado, datas
│   ├── js/dominios/              regras por módulo (estoque = as mesmas dos fontes ADVPL)
│   ├── js/telas/                 uma tela por módulo, carregada só quando aberta
│   ├── api-simulada/             a mesma API por HTTP (Node, sem dependências)
│   └── testes/                   node --test
├── ferramentas/
│   └── verifica-fontes.js        confere boas práticas nos fontes ADVPL/TLPP
├── docs/                         documentação do projeto
│   ├── 01-dicionario-dados.md    tabelas, campos, índices, compartilhamento
│   ├── 02-fluxo.md               diagrama do fluxo de ponta a ponta
│   ├── 03-decisoes.md            decisões de projeto (padrão × customização)
│   ├── 04-fontes-tdn.md          link do TDN de cada função usada
│   ├── 05-pendencias.md          TODOs: o que confirmar primeiro num ambiente
│   ├── 06-app.md                 app, API simulada, contrato e CI
│   ├── 07-sistema-app.md         sistema do complexo: arquitetura, contratos, tabelas
│   ├── 08-checklist.md           decisões que dependem do hospital (convenção, fiscal, NSP)
│   └── diario.md                 diário de bordo (resumo de cada etapa)
└── src/
    ├── cadastros/                MVC
    ├── funcoes/                  regras usadas por mais de um fonte
    ├── movimentos/               rotinas que movimentam estoque
    ├── pontos-entrada/           PEs (o nome do arquivo é o nome do PE)
    ├── relatorios/               TReport
    ├── api/                      REST em TLPP
    └── jobs/                     processos agendados
```

## Convenções

- **Nomes dos fontes:** `HM` (Hospital Modelo) + `EST` (estoque) + sequência, ex.: `HMEST001`. Oito caracteres porque, em ADVPL, o nome da função tem limite de 10 caracteres e o `U_` da User Function ocupa 2. Em `.tlpp` o limite é de 255.
- **Notação húngara:** `cTexto`, `nQuantidade`, `lOk`, `aItens`, `oModel`, `dData`.
- **Variáveis sempre `Local`**, salvo quando a rotina padrão exige outra coisa (ex.: `lMsErroAuto`).
- **Busca em tabela** sempre com `xFilial()`; área salva e restaurada com `GetArea()`/`RestArea()`.
- **`RecLock`** sempre fechado com `MsUnlock`.
- **Queries** sempre com `%notDel%` e `%xfilial%`.
- **Conferência automática:** o [verificador](ferramentas/verifica-fontes.js) roda a cada push e confere estas regras no que dá para conferir sem compilar.
- **Tabelas do cliente** começam com `Z`; **campos do cliente em tabela padrão** levam `_X` (ex.: `B1_XCAMPO`).
  Neste projeto **não** criei campos em tabelas padrão: a ZZ3 se liga à SD3 pelo número do documento (`ZZ3_DOC` = `D3_DOC`), e a tabela padrão fica intocada.
