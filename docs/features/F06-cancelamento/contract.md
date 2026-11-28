# Contrato F06 — Cancelamento de evento

## Pré-requisitos de ambiente

- Produto no ar com `./scripts/up.sh` (gateway simulado com atrasos reais); sessões curl de A e B; `KEY=catraca-partner-dev-key`.
- Evento E3 publicado por A (lotação 5). Compras pela API: T5 com `4000000000000003` (aprova em 30–40 s) e, logo depois,
  T6 com `4000000000000001`; esperar T6 `confirmed` (≤ 5 s).

## Itens verificáveis

| ID | Verificação | Como | Esperado |
|---|---|---|---|
| C-F06.1 | Seção de cancelamento | GET `/org/events/$E3` como A | botão `Cancelar evento` |
| C-F06.2 | Cancelar publicado | `POST /org/events/$E3/cancel` como A, antes de 30 s da compra de T5 | `303 …?msg=cancelled`; página mostra `Evento cancelado` |
| C-F06.3 | Propagação em até 10 s (R11, CF-10) | `GET /api/partner/tickets/$T6` e `$T5` logo após o cancelamento | T6 `refunded`; T5 `cancelled` |
| C-F06.4 | Resposta tardia do gateway (R11, CF-10) | após 45 s da compra de T5, `GET /api/partner/tickets/$T5` | continua `cancelled` |
| C-F06.5 | Some da vitrine (R11, CF-09) | `curl -s $WEB/` | E3 ausente |
| C-F06.6 | Não edita nem republica (R11, CF-09) | GET gestão (sem formulário de edição); `POST /org/events/$E3` e `/publish` | sem formulário; `409` nos dois POST; evento inalterado |
| C-F06.7 | API após cancelamento (XI-03) | `GET /api/partner/events`; `POST /api/partner/events/$E3/purchases` (corpo válido) | E3 ausente; `404 {"error":"event_not_available"}` |
| C-F06.8 | Irreversível e só publicado | `POST /cancel` de novo; `POST /cancel` em rascunho | `409` com `Só eventos publicados podem ser cancelados.` |
| C-F06.9 | Acesso (R13) | `POST /org/events/$E3/cancel` (evento de A) como B; como participante | `404` sem dados; `403`; evento inalterado |
| C-F06.10 | Vagas disponíveis 0 (R05) | painel (F07) ou teste automatizado de `seatSummary` | `0` |
| C-F06.11 | Testes automatizados | `node --test test/f06-*.test.js` | todos `pass` |

## Mapeamento critério → itens

| Critério do PRD | Itens |
|---|---|
| AC-F06.1 | C-F06.2, C-F06.8 |
| AC-F06.2 | C-F06.3 |
| AC-F06.3 | C-F06.4 |
| AC-F06.4 | C-F06.5, C-F06.7, C-F06.10 |
| CF-09 (F02→F06) | C-F06.5, C-F06.6 |
| CF-10 (F03→F06) | C-F06.3, C-F06.4 |
| XI-03 (F04, F06) | C-F06.7 |
| R13 | C-F06.9 |
| (regressão) | C-F06.1, C-F06.11 |
