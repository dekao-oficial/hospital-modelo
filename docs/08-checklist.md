# 08 · Checklist: o que precisa ser decidido

O app roda com **parâmetros de exemplo** em tudo que depende de contrato, convenção coletiva,
situação fiscal ou política da casa. Esta lista junta essas escolhas num lugar só, para eu saber
**o que perguntar** antes de qualquer regra valer de verdade.

Cada item diz o que o app faz hoje e por que a decisão importa. Os itens marcados com
**(conferir)** dependem de uma fonte que eu ainda não li inteira.

Quem decide:

- **RH** e **jurídico**: convenção coletiva, contratos;
- **contabilidade** e **financeiro**: plano de contas, regime, situação fiscal;
- **NSP**: Núcleo de Segurança do Paciente;
- **direção**;
- **TI**: Protheus, integrações.

---

## 1. Antes da entrevista (decisões minhas)

- [ ] **Qual caminho mostrar em 10 minutos.** Sugestão: cirurgia → kit → estoque (o fonte ADVPL) e
      depois o app fazendo o mesmo pela API, terminando na DRE, onde o consumo virou despesa do setor.
- [ ] **Ler no navegador as páginas do TDN** que o robô não abriu: [05-pendencias.md](05-pendencias.md), itens 1 a 5 e 17 a 21.
- [ ] **Ensaiar a frase sobre o que é simulação.** O perfil vem do alto da tela (no real, do login),
      a contabilidade é recalculada (no real, a CT2 é gravada) e os valores são fictícios.
- [ ] **Escolher 3 regras legais para citar de cabeça.** Exemplos: férias em dobro (CLT 137),
      interjornada de 11 h (CLT 66) e óbito no Notivisa em 72 h (RDC 36/2013).
- [ ] **Não afirmar nada sobre a Lei 15.371/2026** (licença) sem ler o texto.

## 2. RH e folha

- [ ] **Pisos salariais por função.** Hoje: valores fictícios no cadastro de funções (SRJ). Vêm da
      convenção coletiva de cada categoria (enfermagem, médicos, administrativo, docentes).
- [ ] **Divisor de horas.** Hoje: 180 para 12x36 e 220 para 44 h. Muda o valor da hora, logo extra e
      adicional noturno. Vem da convenção.
- [ ] **INSS patronal.** Hoje: 20% sobre a folha.
  - Entidade filantrópica com **CEBAS** pode ser isenta da cota patronal (LC 187/2021, conferir).
  - Também faltam o RAT/FAP e as contribuições de terceiros.
  - Decisão da contabilidade com o jurídico, a partir da situação fiscal de cada unidade.
- [ ] **Adesão ao Empresa Cidadã.** Hoje: licença-maternidade de 120 dias (CLT 392). Com adesão,
      180 dias (Lei 11.770/2008). Decisão da direção.
- [ ] **Férias com aviso menor que 30 dias** (CLT 135). Hoje o app **avisa e deixa gravar**. É
      preciso decidir se deve **bloquear** ou pedir a concordância por escrito anexada.
- [ ] **Calendário de feriados**, nacionais, estaduais e municipais de cada unidade. Hoje: só fins de
      semana. Afeta:
  - o 5º dia útil do salário;
  - o vencimento das guias no dia 20;
  - o início de férias antes de feriado (CLT 134 §3);
  - a grade do ambulatório.
- [ ] **Limite de plantões extras por pessoa.** Hoje: 4 por mês (fadiga). É política da casa; pode
      variar por setor.
- [ ] **Adicional noturno.** Hoje: 20% sobre 8 horas noturnas por plantão (22h às 5h, com a hora
      reduzida). Falta decidir a **prorrogação** depois das 5h (o plantão vai até as 7h) e se a
      convenção paga mais que 20%.
- [ ] **INSS e IRRF na rescisão.** Hoje a rescisão é **bruta** (saldo, aviso, férias, 13º, multa do
      FGTS). No real, os descontos e a multa saem do GPEM040 e do extrato do FGTS.
- [ ] **13º salário.** Hoje: só proporcional na rescisão. Falta a 1ª parcela (até 30/11) e a 2ª (até
      20/12) na folha, e a provisão mensal (ver contabilidade).
- [ ] **Atestados da mesma doença em 60 dias.** Hoje: cada afastamento conta os seus 15 dias. A regra
      da Previdência soma afastamentos pela mesma doença dentro de 60 dias (conferir o artigo no
      Decreto 3.048).
- [ ] **Benefícios e descontos**: vale-transporte, plano de saúde, pensão alimentícia, consignado.
      Hoje: nenhum.
- [ ] **Atestado ou troca de plantão com data num mês de folha já fechada.** Hoje: aceita (atestado
      entregue atrasado é comum) e a diferença fica para a folha seguinte, sem aviso. É preciso decidir
      se a folha reabre, se vira lançamento de diferença no mês seguinte ou se o RH só é avisado.
- [ ] **Quem aprova férias e trocas de plantão.** Hoje: o perfil RH grava direto. No real, costuma
      haver aprovação da chefia (um fluxo no Fluig, por exemplo).

## 3. Escala de plantão

- [ ] **Mínimo por plantão em cada setor.** Hoje: números fictícios (ex.: UTI com 1 enfermeiro e 3
      técnicos). O de verdade sai do dimensionamento de enfermagem (resolução do COFEN) e, na UTI, da
      norma da ANVISA (conferir as duas).
- [ ] **Quais setores têm escala.** Hoje: UTIs, pronto-socorro e internações (clínica médica,
      pediatria, alojamento conjunto, ortopedia). Centro cirúrgico e
      ambulatório trabalham por agenda, não por plantão.
- [ ] **Troca de plantão entre colegas.** Hoje: o RH registra a troca. Falta decidir se o próprio
      profissional pede e a chefia aprova.

## 4. Ambulatório

- [ ] **Grade dos médicos.** Hoje ela é calculada:
  - consultas de 20 minutos;
  - manhã e tarde para quem é lotado no ambulatório;
  - um período por dia, alternado, para os outros médicos.

  No real, cada médico tem a sua grade, com bloqueios (congresso, cirurgia).
- [ ] **Tabela de preços por convênio.** Hoje: valores fictícios (particular R$ 300, convênios R$ 150
      a R$ 180, SUS sem cobrança). Vem dos contratos.
- [ ] **Retorno gratuito.** Hoje: com o mesmo médico, até 30 dias depois. Depende de cada contrato;
      alguns convênios pagam o retorno.
- [ ] **Faturamento da consulta de convênio e do SUS.** Hoje: não gera título por consulta. Falta o
      lote mensal:
  - guia de consulta no padrão **TISS** para os convênios;
  - **BPA** para a produção do SUS.

  É o próximo módulo (ver seção 7).
- [ ] **Prazo máximo para marcar.** A ANS fixa prazos para os planos de saúde (RN 566/2022, conferir).
      Hoje a agenda abre 60 dias à frente, sem alerta de prazo.
- [ ] **Falta do paciente (no-show).** Hoje: registra e mede a taxa (alerta acima de 20%). Falta
      decidir se o particular paga taxa de falta e se o reagendamento tem prioridade.
- [ ] **Quem vê o nome do paciente na agenda.** Hoje: assistencial (marca e atende), financeiro (lê,
      para cobrar o particular) e gestão. Ver o nome junto com o médico e o horário já é dado de saúde:
      precisa do aval do encarregado de dados (LGPD).
- [ ] **Módulo de Gestão Hospitalar (SIGAHSP)** ou customização. Se o hospital tiver o SIGAHSP, a
      agenda é dele; este módulo vira só o exemplo da regra (conferir tabelas no TDN).

## 5. Segurança do paciente

- [ ] **Prazo de 72 h contado em horas.** Hoje: em dias (data da ocorrência + 3), porque a
      notificação só tem data. Basta acrescentar a hora da ocorrência.
- [ ] **Notificação mensal ao Notivisa** até o 15º dia útil do mês seguinte (RDC 36/2013). Hoje: só o
      óbito tem prazo e alerta. Falta o lote mensal dos demais.
- [ ] **Prazo da investigação de óbito.** A ANVISA orienta concluir em até 60 dias (nota técnica,
      conferir número e ano). Hoje: sem prazo.
- [ ] **Reclassificar o dano depois da análise.** Hoje: o dano fica como foi notificado. Muitas vezes
      a análise muda a gravidade.
- [ ] **Reabrir ou corrigir uma notificação.** Hoje: só anda para frente (aberta → em análise →
      concluída) e nada é editado. É preciso decidir quem pode corrigir e como fica o histórico.
- [ ] **Quem lê a lista com o relato.** Hoje: só o NSP (perfil assistencial) e a gestão. Os
      indicadores, sem paciente, todos veem.
- [ ] **Faculdade.** Hoje: não recebe notificação (não atende paciente). Se houver clínica-escola ou
      estágio com paciente, precisa de NSP ou de vínculo com o NSP do hospital.
- [ ] **Setores que podem ser escolhidos.** Hoje: qualquer centro de custo analítico ativo. Talvez
      restringir aos setores assistenciais.
- [ ] **Fórmulas dos indicadores e amostra mínima.** Hoje:
  - quedas por 1.000 pacientes-dia;
  - incidência de lesão por pressão;
  - janela de 30 dias.

  Com poucos pacientes-dia, a taxa oscila muito, por isso é preciso decidir o mínimo para mostrar.
- [ ] **Óbito no cadastro do paciente.** Hoje: a notificação de óbito não marca o paciente. No real, o
      óbito fecha a internação e bloqueia agendamentos.

## 6. Contabilidade e custos

- [ ] **Saldo de abertura** (carga de implantação). Hoje: o balancete é só de **movimento** do mês;
      o saldo de bancos, estoque e fornecedores do dia da implantação não existe.
- [ ] **Provisão mensal de férias e 13º** (regime de competência). Hoje: a despesa de férias entra
      quando é paga. O mês de pagamento fica pesado e os outros leves demais.
- [ ] **Compra de bem do imobilizado.** Hoje: o cadastro do bem não gera título nem lançamento. No real
      entra pela nota fiscal com TES de ativo.
- [ ] **Rateio de despesas comuns** (manutenção geral, administração, setores de apoio) para os setores
      que atendem paciente. Hoje: vai para a administração da unidade. A rotina de rateio do SIGACTB
      ainda é um TODO.
- [ ] **Plano de contas de verdade.** Hoje: um plano enxuto de exemplo. Entidade sem fins lucrativos
      segue norma própria do CFC (ITG 2002, conferir), com gratuidades e subvenções em contas próprias.
- [ ] **Códigos de LP** de cada rotina (CT5). Hoje: códigos no estilo do padrão. Ver pendência 18.
- [ ] **Quando a receita nasce.** Hoje: quando o título a receber é criado (alta, mensalidade, consulta
      particular). Faltam o faturamento de convênio e a **glosa**, que reduz a receita.
- [ ] **Consolidação do complexo.** Hoje: a DRE do complexo soma as unidades. A transferência entre
      unidades usa uma conta corrente (11901) que precisa ser **eliminada** na consolidação.
- [ ] **Método de custeio.** Hoje: custo direto por setor (materiais + pessoal + depreciação). Falta
      escolher absorção com rateio em cascata ou custeio por atividade, e chegar ao custo por paciente-dia
      e por procedimento.

## 7. Próximos módulos (o que eu faria depois)

- [ ] **Faturamento e glosas**: conta do paciente por convênio, lote TISS, retorno do convênio,
      recurso de glosa. Fecha o ciclo da receita e é o maior buraco do sistema hoje.
- [ ] **Compras públicas ou privadas**: o regime de compras depende da natureza jurídica de cada
      unidade (licitação ou regulamento próprio).
- [ ] **Integração com o prontuário eletrônico**: prescrição e evolução vêm de outro sistema; o
      Protheus recebe pela API.

## 8. Sistema, acesso e LGPD

- [ ] **Perfis de verdade.** Hoje: o perfil é escolhido no alto da tela. No real, vem do login (token
      do REST do Protheus) e o grupo de acesso define o que cada um vê.
- [ ] **Encarregado de dados (LGPD)** e base legal de cada tratamento. Pontos:
  - salário e holerite só para RH e gestão;
  - paciente só para quem atende ou cobra;
  - notificação anônima sem rastro nem na auditoria.
- [ ] **Custo de pessoal por setor com uma pessoa só.** Hoje: o financeiro vê o custo por centro de
      custo; onde o setor tem um funcionário só (ex.: um farmacêutico), a soma é o salário dele. Pode
      agrupar setores pequenos num "outros", mas a contabilidade por centro de custo mostra o mesmo valor.
- [ ] **Por quanto tempo guardar a auditoria**, e quem pode consultá-la. A notificação anônima não
      guarda quem foi, mas a hora dela é igual à da linha de auditoria: quem lê as duas não descobre a
      pessoa, só o momento.
- [ ] **Onde roda.** O app é estático (GitHub Pages ou servidor do hospital). A API é o REST do
      Protheus, que precisa liberar o endereço do app (CORS, pendência 14).
