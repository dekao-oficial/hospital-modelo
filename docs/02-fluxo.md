# Fluxo de ponta a ponta

Os diagramas usam Mermaid (o GitHub desenha sozinho).

## 1. Visão geral

```mermaid
flowchart LR
    subgraph Cadastro
        A[HMEST001<br/>cadastro MVC de kits] --> ZZ1[(ZZ1 kit)]
        A --> ZZ2[(ZZ2 itens)]
    end

    subgraph Entrada["Quem pede"]
        T[HMEST002<br/>tela no Protheus]
        P[POST /requisicoes<br/>outro sistema ou app]
    end

    T --> R{{U_HMRQKIT<br/>regra única}}
    P --> R

    R -->|valida| V[U_HMVLDCC<br/>centro de custo]
    R -->|escolhe lotes| L[U_HMLOTES<br/>FEFO na SB8]
    R -->|MsExecAuto| M[MATA241<br/>rotina padrão]
    M --> PE[MT241TOK<br/>ponto de entrada]
    PE --> V
    M --> SD3[(SD3 movimentos)]
    M --> SB2[(SB2 saldo)]
    M --> SB8[(SB8 lotes)]
    R --> ZZ3[(ZZ3 requisição)]
    ZZ3 -.-|ZZ3_DOC = D3_DOC| SD3

    SD3 --> REL[HMEST003<br/>consumo por centro de custo]
    G[GET /saldo] --> SB2
    G --> L
    J[HMEST004<br/>job diário] --> AL[U_HMALEMIN e U_HMALEVEN<br/>consultas de alerta]
    GA[GET /alertas<br/>app] --> AL
    AL --> SB2
    AL --> SB8
    J --> MAIL[/e-mail para<br/>quem compra/]
```

## 2. A requisição por dentro (transação)

```mermaid
sequenceDiagram
    autonumber
    participant Q as Tela ou API
    participant R as U_HMRQKIT
    participant M as MATA241
    participant B as Banco

    Q->>R: kit, quantidade, centro de custo, cirurgia
    R->>R: valida kit, bloqueio e centro de custo
    R->>B: lê ZZ2, SB1, SB2 e SB8 (FEFO)
    alt falta material
        R-->>Q: {.F., "Saldo insuficiente: ..."}
    else tudo disponível
        R->>R: GetSXENum (reserva o número da ZZ3)
        R->>B: Begin Transaction
        R->>M: MsExecAuto(aCab, aItens, 3)
        M->>M: MT241TOK (centro de custo)
        alt MATA241 recusou (lMsErroAuto)
            R->>R: GetAutoGRLog (lê o motivo)
            R->>B: DisarmTransaction + Break
            R->>R: RollBackSX8
            R-->>Q: {.F., motivo}
        else gravou
            M->>B: SD3, SB2, SB8
            R->>B: RecLock ZZ3 + MsUnlock
            R->>B: End Transaction
            R->>R: ConfirmSX8
            R-->>Q: {.T., número, documento}
        end
    end
```

## 3. O job de alerta

```mermaid
flowchart TD
    S[Schedule do Protheus<br/>todo dia] --> J[HMEST004]
    J --> K{LockByName<br/>já está rodando?}
    K -->|sim| F[sai sem fazer nada]
    K -->|não| Q1[materiais com saldo<br/>abaixo do ponto de pedido]
    Q1 --> Q2[lotes que vencem<br/>nos próximos ES_HMDIASV dias]
    Q2 --> E{achou algo?}
    E -->|não| L[registra no log]
    E -->|sim| M[e-mail para ES_HMMAIL]
    M --> L
    L --> U[UnLockByName]
```

Rodar duas vezes não causa efeito colateral: o job só **lê** e **avisa**. Não grava nada e não gera compra.

## 4. O app e de onde vêm os dados

```mermaid
flowchart LR
    APP[app no celular<br/>index.html] --> AD{{chamar<br/>adaptador}}
    AD -->|modo demonstração| RJ[regras.js<br/>no próprio aparelho]
    AD -->|modo API: HTTP| API[API simulada<br/>Node, mesmo contrato]
    AD -->|modo API: HTTP| PR[REST do Protheus<br/>HMESTAPI.tlpp]
    API --> RJ2[regras.js<br/>no servidor]
    PR --> R2{{U_HMRQKIT<br/>U_HMLOTES<br/>U_HMALEMIN/VEN}}
```

As telas só conhecem a resposta `{status, corpo}`: não sabem se ela veio do aparelho, da simulação ou do Protheus.
Detalhes em [06-app.md](06-app.md).
