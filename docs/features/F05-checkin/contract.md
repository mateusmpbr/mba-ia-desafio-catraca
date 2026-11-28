# Contrato F05 — Check-in

## Pré-requisitos de ambiente

- Produto no ar com `./scripts/up.sh`; sessões curl de A, B e participante (contrato F02); `KEY=catraca-partner-dev-key`.
- Evento E publicado por A com ingressos: C1 confirmado (vitrine ou API com `0001`), C2 pendente (API com `0004`, dentro de 30 s) e um código C3 de evento de B.
- Check-in por curl: `curl -s -b $A -X POST $WEB/org/events/$E/checkin -d code=$C | grep -o 'id="checkin-result">[^<]*'`.

## Itens verificáveis

| ID | Verificação | Como | Esperado |
|---|---|---|---|
| C-F05.1 | Seção de check-in na gestão | GET `/org/events/$E` como A | contém `Check-in` e o campo `code` |
| C-F05.2 | Entrada liberada (R10.5) | check-in de C1 | `Entrada liberada` |
| C-F05.3 | Já utilizado (R10.4) | check-in de C1 de novo | `Ingresso já utilizado` |
| C-F05.4 | Não confirmado (R10.3) | check-in de C2 (pendente) e de um recusado | `Ingresso não confirmado` |
| C-F05.5 | Código inexistente (R10.1) | `code=ZZZZZZZZ` | `Ingresso inválido para este evento` |
| C-F05.6 | Código de outro evento (R10.1, CF-07) | check-in de C3 (evento de B) na página de E | `Ingresso inválido para este evento` |
| C-F05.7 | Evento cancelado (R10.2) | teste automatizado com evento em `cancelled` (e XI-04 na `main`) | `Evento cancelado` para código válido do evento; código de outro evento continua `Ingresso inválido para este evento` |
| C-F05.8 | Acesso (R13, CF-07) | POST `/org/events/$E/checkin` como B; como participante; sem sessão | `404` sem dados de E; `403`; `303` login. O ingresso não muda |
| C-F05.9 | Ingresso da API no check-in (XI-02) | C1 comprado pela API; check-in; `GET /api/partner/tickets/$T` | `Entrada liberada`; `checkedIn: true` |
| C-F05.10 | Ingresso da vitrine no check-in (CF-08) | ingresso confirmado comprado na vitrine | `Entrada liberada` |
| C-F05.11 | Testes automatizados | `node --test test/f05-*.test.js` | todos `pass` |

## Mapeamento critério → itens

| Critério do PRD | Itens |
|---|---|
| AC-F05.1 | C-F05.5, C-F05.6 |
| AC-F05.2 | C-F05.7 |
| AC-F05.3 | C-F05.4 |
| AC-F05.4 | C-F05.3 |
| AC-F05.5 | C-F05.1, C-F05.2 |
| AC-F05.6 | C-F05.7, C-F05.8, C-F05.11 |
| CF-07 (F02→F05) | C-F05.6, C-F05.8 |
| CF-08 (F03→F05) | C-F05.2, C-F05.4, C-F05.10 |
| XI-02 (F04, F05) | C-F05.9 |
| XI-04 (F05, F06) | C-F05.7 (na `main`, após o merge de F06) |
