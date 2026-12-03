# Diário de bordo

Resumo curto de cada etapa: o que foi feito, por quê e onde está. A entrada mais recente fica no topo.

---

## 02/12/2026 (qua)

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
- **O quê:** estrutura de pastas, plano por dia ([00-plano.md](../preparacao/00-plano.md)), README inicial e repositório no GitHub (privado por enquanto).
  O material pessoal de estudo (plano, roteiro, perguntas, contexto) fica em `preparacao/`, separado do portfólio.
- **Decisões:**
  - compras por licitação, então o job só alerta;
  - lote e validade entram na requisição, com FEFO;
  - a entidade não está definida, então o texto fica neutro;
  - usamos só o Protheus padrão, sem imitar customizações internas;
  - app de celular como Parte 8 opcional.
- **Por quê:** antes do código, definir **o problema**, **o escopo** e **o que não vamos assumir**.
