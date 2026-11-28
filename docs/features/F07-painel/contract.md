# Contrato F07 — Painel do evento

## Pré-requisitos de ambiente

- Produto no ar com `./scripts/up.sh`; sessões curl de A e B; `KEY=catraca-partner-dev-key`.
- Ler o painel: `curl -s -b $A $WEB/org/events/$E | grep -o 'data-metric="[a-z]*">[^<]*'`.

## Itens verificáveis

| ID | Verificação | Como | Esperado |
|---|---|---|---|
| C-F07.1 | Painel com os seis números (R12) | GET gestão de um evento novo | `confirmed 0`, `pending 0`, `checkins 0`, `available` = lotação, `revenue R$ 0,00`, `refunded 0` |
| C-F07.2 | Passo 9 do fluxo (R03, R12) | E1 (lotação 2, R$ 100): C1 web `0001`, T3 API `0001`; editar preço 150 e lotação 3; T4 API `0001`; esperar confirmação | Confirmados 3, Pendentes 0, Check-ins 0, Vagas 0, Receita `R$ 350,00`, Estornados 0 |
| C-F07.3 | Check-ins contam (R12) | check-in de C1 (F05) | Check-ins 1; Confirmados continua 3 |
| C-F07.4 | Pendente conta e ocupa; recusado não (R05, CF-12) | compra `0004` num evento: painel imediato e após resposta | Pendentes 1 e Vagas −1; depois Pendentes 0, Vagas restauradas, Receita inalterada |
| C-F07.5 | Painel após cancelamento (R11, XI-05) | E3 do fluxo (T6 confirmado, T5 pendente) cancelado | Confirmados 0, Pendentes 0, Check-ins 0, Vagas 0, Receita `R$ 0,00`, Estornados 1 |
| C-F07.6 | Compras pela API contam (XI-01) | rajada de 30 compras em E4 (lotação 5) | em até 10 s: Confirmados 5, Vagas 0 |
| C-F07.7 | Sem números de evento alheio (R13, CF-11) | GET gestão de E1 como B | `404` sem `data-metric` nem nome de E1 |
| C-F07.8 | Testes automatizados | `node --test test/f07-*.test.js` | todos `pass` |

## Mapeamento critério → itens

| Critério do PRD | Itens |
|---|---|
| AC-F07.1 | C-F07.1, C-F07.3 |
| AC-F07.2 | C-F07.2 |
| AC-F07.3 | C-F07.4, C-F07.5 |
| CF-11 (F02→F07) | C-F07.1, C-F07.7 |
| CF-12 (F03→F07) | C-F07.2, C-F07.4 |
| XI-01 (F04, F07) | C-F07.6 |
| XI-05 (F06, F07) | C-F07.5 |
| (regressão) | C-F07.8 |
