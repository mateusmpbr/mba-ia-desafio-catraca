# Contrato F03 — Vitrine, compra e gateway

## Pré-requisitos de ambiente

- Produto no ar com `./scripts/up.sh` (modo padrão: gateway simulado com atrasos reais), `WEB=http://localhost:3000`.
- Sessões curl como no contrato de F02 (`A` = org.a, `P` = participante da seed, senha `catraca123`).
- Um participante novo: `N=$(mktemp)`; `curl -s -c $N -b $N -X POST $WEB/signup -d 'name=Novo&email=novo<timestamp>@ex.com&password=segredo1'`.
- Evento publicado criado por A conforme contrato de F02 (`capacity=2`, `price=100,00`) — id em `$E`.

## Itens verificáveis

| ID | Verificação | Como | Esperado |
|---|---|---|---|
| C-F03.1 | Vitrine só com publicados (R02, R05) | `curl -s $WEB/` com um rascunho e um publicado de A | publicado aparece com nome, data, local, `R$ 100,00` e `Vagas disponíveis: 2`; rascunho não aparece |
| C-F03.2 | Cartão inválido não cria ingresso (R06) | `POST /events/$E/purchase cardNumber=123` como N | `422` com `O número do cartão deve ter 16 dígitos.`; `/my-tickets` sem ingresso novo |
| C-F03.3 | Compra nasce pendente e responde sem esperar (R06) | `time curl … POST /events/$E/purchase cardNumber=4000000000000001` como N; GET `/my-tickets` logo em seguida | resposta `303` em < 1 s; ingresso `pendente` com o nome do evento e um código de 8 caracteres |
| C-F03.4 | Aprovação em até 5 s (R08) | recarregar `/my-tickets` por até 5 s | status `confirmado` |
| C-F03.5 | Pendente ocupa vaga e recusa libera (R05, R08) | comprar com `4000000000000002`; `curl -s $WEB/` imediatamente e após ~6 s | vagas cai em 1 durante o pendente; depois volta; ingresso fica `recusado` |
| C-F03.6 | Esgotado na vitrine (R07) | lotar `$E` (2 compras `0001`); GET `/` como N; POST de nova compra | GET mostra `Ingressos esgotados` no lugar do formulário; POST → `409` com `Ingressos esgotados` |
| C-F03.7 | Lotação sob concorrência (R07) | `node --test test/f03-purchase.test.js` (teste "30 compras simultâneas" com 2 rodadas em eventos novos) e, com F04, a rajada do passo 15 do fluxo | exatamente 5 ingressos por evento em todas as rodadas |
| C-F03.8 | Gatilho de banco recusa estouro (R07) | teste automatizado "gatilho do banco" (insert direto além da lotação) | `INSERT` aborta com `sold_out` |
| C-F03.9 | "Meus ingressos" (R09) | GET `/my-tickets` como N e como P | N vê evento, status e código dos próprios ingressos; P não vê os ingressos de N |
| C-F03.10 | Código único | teste automatizado + `UNIQUE` em `tickets.code` | códigos distintos em 30 compras |
| C-F03.11 | Gateway só altera pendente (R08, base R11) | teste automatizado `applyGatewayResult` sobre ingresso `cancelled`/`refunded` | status não muda |
| C-F03.12 | Visitante e organizador não compram | POST de compra sem sessão e como A | `303 /login?next=…`; `403` |
| C-F03.13 | Lotação abaixo das ocupadas (R03, CF-04) | com 2 ocupadas em `$E` (lotação 2), POST editar `capacity=1` como A; depois `capacity=3` | `422` com `A lotação não pode ser menor que as vagas ocupadas (2).`; depois `303` |
| C-F03.14 | Preço novo só para compras posteriores (R03, CF-04) | teste automatizado: compra a 100, muda para 150, compra; `price_cents` dos ingressos | 10000 e 15000 |
| C-F03.15 | Cartões lentos (R08) | `node --test test/f03-gateway.test.js` (tabela de finais × resultado × intervalo de atraso) | todos `pass` |
| C-F03.16 | Testes automatizados da feature | `node --test test/f03-*.test.js` | todos `pass` |

## Mapeamento critério → itens

| Critério do PRD | Itens |
|---|---|
| AC-F03.1 | C-F03.1 |
| AC-F03.2 | C-F03.2 |
| AC-F03.3 | C-F03.3, C-F03.5 |
| AC-F03.4 | C-F03.4, C-F03.5, C-F03.15 |
| AC-F03.5 | C-F03.6 |
| AC-F03.6 | C-F03.7, C-F03.8 |
| AC-F03.7 | C-F03.9, C-F03.10 |
| AC-F03.8 | C-F03.11 |
| CF-02 (F01→F03) | C-F03.3, C-F03.9, C-F03.12 |
| CF-03 (F02→F03) | C-F03.1 |
| CF-04 (F02→F03) | C-F03.13, C-F03.14 |
| (regressão) | C-F03.16 |
