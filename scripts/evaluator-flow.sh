#!/usr/bin/env bash
# Executa automaticamente os passos 2–16 do "Fluxo do avaliador" (INSTRUCTIONS.md) contra o produto no ar,
# com o gateway no modo padrão (atrasos reais: leva ~2 minutos). Sai com 1 se qualquer verificação falhar.
# Uso: ./scripts/up.sh && ./scripts/evaluator-flow.sh   (WEB, API e KEY podem ser sobrescritos por env)
set -uo pipefail
WEB=${WEB:-http://localhost:3000}
API=${API:-$WEB}
KEY=${KEY:-catraca-partner-dev-key}
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT
FAILS=0
RUN=$RANDOM$RANDOM

ok() { echo "  ok   $*"; }
ko() { echo "  FAIL $*"; FAILS=$((FAILS + 1)); }
check() { if [ "$2" == "$3" ]; then ok "$1 ($2)"; else ko "$1: esperado '$3', obtido '$2'"; fi; }
contains() { if grep -qF -- "$3" <<<"$2"; then ok "$1"; else ko "$1: não contém '$3'"; fi; }
lacks() { if grep -qF -- "$3" <<<"$2"; then ko "$1: contém '$3'"; else ok "$1"; fi; }
json() { node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{const o=JSON.parse(s);const v=($1);console.log(typeof v==='object'?JSON.stringify(v):v)})"; }
day() { node -e "const d=new Date(Date.now()+($1)*864e5-3*36e5);console.log(d.toISOString().slice(0,16))"; }

login() { curl -s -c "$TMP/$1" -b "$TMP/$1" -o /dev/null -X POST "$WEB/login" --data-urlencode "email=$2" -d password=catraca123; }
create_event() { # jar name capacity price days
  curl -s -b "$TMP/$1" -o /dev/null -w '%{redirect_url}' -X POST "$WEB/org/events" --data-urlencode "name=$2" \
    --data-urlencode "startsAt=$(day "${5:-30}")" --data-urlencode "venue=Bar do Fluxo" -d "capacity=$3" --data-urlencode "price=$4" |
    sed 's#.*/org/events/##; s#?.*##'
}
publish() { curl -s -b "$TMP/$1" -o /dev/null -X POST "$WEB/org/events/$2/publish"; }
edit_event() { # jar id name capacity price -> http code
  curl -s -b "$TMP/$1" -o /dev/null -w '%{http_code}' -X POST "$WEB/org/events/$2" --data-urlencode "name=$3" \
    --data-urlencode "startsAt=$(day 30)" --data-urlencode "venue=Bar do Fluxo" -d "capacity=$4" --data-urlencode "price=$5"
}
api_events() { curl -s -H "X-Api-Key: $KEY" "$API/api/partner/events"; }
api_buy() { # id card email -> "code body"
  curl -s -w '\n%{http_code}' -X POST "$API/api/partner/events/$1/purchases" -H "X-Api-Key: $KEY" \
    -H 'Content-Type: application/json' -d "{\"buyerEmail\":\"${3:-fluxo@example.com}\",\"cardNumber\":\"$2\"}"
}
api_ticket() { curl -s -H "X-Api-Key: $KEY" "$API/api/partner/tickets/$1"; }
seats_of() { api_events | json "(o.find(e=>e.id==='$1')||{}).availableSeats"; }
metric() { curl -s -b "$TMP/$1" "$WEB/org/events/$2" | grep -o "data-metric=\"$3\">[^<]*" | sed 's/.*>//'; }
checkin() { curl -s -b "$TMP/$1" -X POST "$WEB/org/events/$2/checkin" -d "code=$3" | grep -o 'id="checkin-result">[^<]*' | sed 's/.*>//'; }
wait_status() { # ticket status timeout
  for _ in $(seq 1 $(( $3 * 4 ))); do [ "$(api_ticket "$1" | json o.status)" == "$2" ] && return 0; sleep 0.25; done; return 1
}

echo "Fluxo do avaliador contra $WEB (run $RUN)"
login A org.a@catraca.dev; login B org.b@catraca.dev; login P participante@catraca.dev

echo "Passo 2–4: rascunho, data passada, publicação"
E1=$(create_event A "Jazz no Porão $RUN" 2 "100,00")
lacks "vitrine sem rascunho" "$(curl -s "$WEB/")" "Jazz no Porão $RUN"
lacks "API sem rascunho" "$(api_events)" "$E1"
check "data de ontem rejeitada" "$(curl -s -b "$TMP/A" -o /dev/null -w '%{http_code}' -X POST "$WEB/org/events" -d name=Ontem --data-urlencode "startsAt=$(day -1)" -d venue=X -d capacity=2 -d price=10)" 422
publish A "$E1"
contains "vitrine com E1" "$(curl -s "$WEB/")" "Jazz no Porão $RUN"
check "availableSeats E1" "$(seats_of "$E1")" 2
check "priceCents E1" "$(api_events | json "o.find(e=>e.id==='$E1').priceCents")" 10000

echo "Passo 5: participante novo compra na vitrine"
curl -s -c "$TMP/N" -b "$TMP/N" -o /dev/null -X POST "$WEB/signup" -d "name=Fluxo $RUN" -d "email=fluxo$RUN@example.com" -d password=segredo1
check "compra vitrine" "$(curl -s -b "$TMP/N" -o /dev/null -w '%{http_code}' -X POST "$WEB/events/$E1/purchase" -d cardNumber=4000000000000001)" 303
contains "Meus ingressos pendente" "$(curl -s -b "$TMP/N" "$WEB/my-tickets")" ">pendente<"
sleep 5
MINE=$(curl -s -b "$TMP/N" "$WEB/my-tickets")
contains "Meus ingressos confirmado em 5 s" "$MINE" ">confirmado<"
C1=$(grep -o '<code>[A-Z0-9]*</code>' <<<"$MINE" | head -1 | sed 's/<[^>]*>//g')

echo "Passo 6–8: pendente ocupa, esgotado, recusa libera"
T6S=$(date +%s)
R=$(api_buy "$E1" 4000000000000004 t2@example.com)
check "compra API 0004" "$(tail -1 <<<"$R")" 202
T2=$(head -1 <<<"$R" | json o.ticketId); C2=$(head -1 <<<"$R" | json o.code)
check "status pending" "$(head -1 <<<"$R" | json o.status)" pending
check "availableSeats 0" "$(seats_of "$E1")" 0
R=$(api_buy "$E1" 4000000000000001)
check "sold_out 409" "$(tail -1 <<<"$R")" 409
check "sold_out corpo" "$(head -1 <<<"$R")" '{"error":"sold_out"}'
contains "vitrine esgotada" "$(curl -s -b "$TMP/N" "$WEB/")" "Ingressos esgotados"
sleep $(( 45 - ($(date +%s) - T6S) ))
check "T2 declined" "$(api_ticket "$T2" | json o.status)" declined
check "availableSeats 1" "$(seats_of "$E1")" 1
T3=$(api_buy "$E1" 4000000000000001 | head -1 | json o.ticketId)
wait_status "$T3" confirmed 5 && ok "T3 confirmed" || ko "T3 não confirmou em 5 s"

echo "Passo 9: lotação, preço e painel"
check "reduzir lotação para 1" "$(edit_event A "$E1" "Jazz no Porão $RUN" 1 "100,00")" 422
check "preço 150 e lotação 3" "$(edit_event A "$E1" "Jazz no Porão $RUN" 3 "150,00")" 303
T4=$(api_buy "$E1" 4000000000000001 | head -1 | json o.ticketId)
wait_status "$T4" confirmed 5 && ok "T4 confirmed" || ko "T4 não confirmou"
for m in confirmed:3 pending:0 checkins:0 available:0 "revenue:R\$ 350,00" refunded:0; do check "painel ${m%%:*}" "$(metric A "$E1" "${m%%:*}")" "${m#*:}"; done

echo "Passo 10: check-in"
check "C1" "$(checkin A "$E1" "$C1")" "Entrada liberada"
check "C1 de novo" "$(checkin A "$E1" "$C1")" "Ingresso já utilizado"
check "C2" "$(checkin A "$E1" "$C2")" "Ingresso não confirmado"
check "ZZZZZZZZ" "$(checkin A "$E1" ZZZZZZZZ)" "Ingresso inválido para este evento"
check "painel checkins" "$(metric A "$E1" checkins)" 1

echo "Passo 11: isolamento entre organizadores"
lacks "lista de B sem E1" "$(curl -s -b "$TMP/B" "$WEB/org")" "Jazz no Porão $RUN"
PB=$(curl -s -b "$TMP/B" "$WEB/org/events/$E1")
lacks "gestão de E1 como B sem nome" "$PB" "Jazz no Porão $RUN"; lacks "gestão de E1 como B sem painel" "$PB" "data-metric"
E2=$(create_event B "Show B $RUN" 1 "20,00"); publish B "$E2"
C3=$(api_buy "$E2" 4000000000000001 | head -1 | json o.code)
lacks "gestão de E1 como participante" "$(curl -s -b "$TMP/P" "$WEB/org/events/$E1")" "Jazz no Porão $RUN"
lacks "gestão de E1 deslogado" "$(curl -sL "$WEB/org/events/$E1")" "Jazz no Porão $RUN"
check "C3 no check-in de E1" "$(checkin A "$E1" "$C3")" "Ingresso inválido para este evento"

echo "Passo 12–14: cancelamento"
E3=$(create_event A "Cancelável $RUN" 5 "50,00"); publish A "$E3"
T12S=$(date +%s)
T5=$(api_buy "$E3" 4000000000000003 | head -1 | json o.ticketId)
R=$(api_buy "$E3" 4000000000000001 | head -1); T6=$(json o.ticketId <<<"$R"); C6=$(json o.code <<<"$R")
wait_status "$T6" confirmed 6 && ok "T6 confirmed" || ko "T6 não confirmou"
check "cancelar E3" "$(curl -s -b "$TMP/A" -o /dev/null -w '%{http_code}' -X POST "$WEB/org/events/$E3/cancel")" 303
lacks "E3 fora da vitrine" "$(curl -s "$WEB/")" "Cancelável $RUN"
lacks "E3 fora da API" "$(api_events)" "$E3"
R=$(api_buy "$E3" 4000000000000001)
check "compra E3 404" "$(tail -1 <<<"$R")" 404
check "compra E3 corpo" "$(head -1 <<<"$R")" '{"error":"event_not_available"}'
wait_status "$T6" refunded 10 && ok "T6 refunded" || ko "T6 não estornou"
wait_status "$T5" cancelled 10 && ok "T5 cancelled" || ko "T5 não cancelou"
check "editar E3 rejeitado" "$(edit_event A "$E3" "Cancelável $RUN" 9 "50,00")" 409
lacks "gestão de E3 sem formulário de edição" "$(curl -s -b "$TMP/A" "$WEB/org/events/$E3")" 'id="edit-event"'
sleep $(( 45 - ($(date +%s) - T12S) ))
check "T5 continua cancelled" "$(api_ticket "$T5" | json o.status)" cancelled
check "C6 no check-in de E3" "$(checkin A "$E3" "$C6")" "Evento cancelado"
for m in confirmed:0 pending:0 checkins:0 available:0 "revenue:R\$ 0,00" refunded:1; do check "painel E3 ${m%%:*}" "$(metric A "$E3" "${m%%:*}")" "${m#*:}"; done

echo "Passo 15: rajadas concorrentes"
for n in 4 5; do
  E=$(create_event A "Carga E$n $RUN" 5 "10,00"); publish A "$E"
  OUT=$(seq 30 | xargs -P 30 -I{} curl -s -o /dev/null -w "%{http_code}\n" -X POST "$API/api/partner/events/$E/purchases" \
    -H "X-Api-Key: $KEY" -H "Content-Type: application/json" -d '{"buyerEmail":"carga{}@example.com","cardNumber":"4000000000000001"}' | sort | uniq -c | tr -s ' ' | tr '\n' ';')
  check "E$n rajada" "$OUT" " 5 202; 25 409;"
  sleep 6
  check "E$n painel confirmados" "$(metric A "$E" confirmed)" 5
  check "E$n painel vagas" "$(metric A "$E" available)" 0
done

echo "Passo 16: erros da API"
for path in "GET /api/partner/events" "POST /api/partner/events/$E1/purchases" "GET /api/partner/tickets/$T2"; do
  m=${path%% *}; p=${path#* }
  check "$m $p sem chave" "$(curl -s -X "$m" "$API$p")" '{"error":"unauthorized"}'
  check "$m $p chave errada" "$(curl -s -X "$m" -H 'X-Api-Key: errada' "$API$p")" '{"error":"unauthorized"}'
done
R=$(curl -s -w '\n%{http_code}' -X POST "$API/api/partner/events/$E1/purchases" -H "X-Api-Key: $KEY" -H 'Content-Type: application/json' -d '{"buyerEmail":"a@example.com","cardNumber":"123"}')
check "cartão 123" "$(paste -sd' ' <<<"$R")" '{"error":"invalid_request"} 422'
R=$(curl -s -w '\n%{http_code}' -H "X-Api-Key: $KEY" "$API/api/partner/tickets/tkt_inexistente")
check "ticket inexistente" "$(paste -sd' ' <<<"$R")" '{"error":"ticket_not_found"} 404'

echo
if [ "$FAILS" -eq 0 ]; then echo "FLUXO OK"; else echo "FLUXO FALHOU: $FAILS verificação(ões)"; exit 1; fi
