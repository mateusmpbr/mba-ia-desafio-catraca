# Contrato F02 — Eventos do organizador

## Pré-requisitos de ambiente

- Produto no ar com `./scripts/up.sh` (`WEB=http://localhost:3000`), seed carregada.
- Cookies por curl: `A=$(mktemp)`; login `curl -s -c $A -b $A -X POST $WEB/login -d 'email=org.a@catraca.dev&password=catraca123'`.
  Idem `B` (org.b) e `P` (participante@catraca.dev). Senha de todos: `catraca123`.
- Datas: `FUT=$(date -d '+30 days' +%Y-%m-%dT20:00)`, `PAST=$(date -d '-1 day' +%Y-%m-%dT20:00)` (macOS: `date -v+30d ...`).
- Criar evento: `curl -s -c $A -b $A -o /dev/null -w '%{http_code} %{redirect_url}\n' -X POST $WEB/org/events --data-urlencode "name=E1" --data-urlencode "startsAt=$FUT" --data-urlencode "venue=Bar" -d capacity=2 -d price=100,00` → o id está no `redirect_url`.

## Itens verificáveis

| ID | Verificação | Como | Esperado |
|---|---|---|---|
| C-F02.1 | Criar evento válido nasce rascunho | POST `/org/events` como A; GET `/org/events/{id}` | `303` para `/org/events/evt_…`; página mostra o nome e `Rascunho` |
| C-F02.2 | Data no passado rejeitada (criar) | POST `/org/events` com `startsAt=$PAST` | `422`, mensagem `A data de início precisa estar no futuro.`; nenhum evento novo em `/org` |
| C-F02.3 | Data no passado rejeitada (editar) | POST `/org/events/{id}` com `startsAt=$PAST` | `422` com a mesma mensagem; evento inalterado |
| C-F02.4 | Lotação e preço inválidos | POST com `capacity=0`, `capacity=1.5`, `price=0`, `price=abc` | `422` em cada um |
| C-F02.5 | Rascunho fora da vitrine; publicado aparece (R02) | `curl -s $WEB/` antes e depois de `POST /org/events/{id}/publish` | antes não contém o nome; depois contém; página de gestão mostra `Publicado` |
| C-F02.6 | URL própria da página de gestão (R04) | GET `/org/events/{id}` como A | `200` com formulário de edição e as seções registradas (Check-in, Painel e Cancelamento após a W4) |
| C-F02.7 | Lista só os próprios eventos (R13) | GET `/org` como A e como B | lista de A contém E1; lista de B não contém E1 |
| C-F02.8 | URL de evento alheio não expõe dados (R13) | GET `/org/events/{idE1}` como B; POST `/org/events/{idE1}` e `/publish` como B | `404` sem o nome, local, preço ou números de E1; evento inalterado |
| C-F02.9 | Participante e visitante fora (R13) | GET `/org/events/{id}` como P e sem cookie | `403` sem dados; `303` para `/login?next=…` |
| C-F02.10 | Editar evento publicado | POST `/org/events/{id}` mudando preço para `150,00` e lotação para `3` | `303 …?msg=updated`; página mostra `R$ 150,00` e lotação 3 |
| C-F02.11 | Lotação menor que ocupadas é rejeitada (R03) | coberto com compras reais em CF-04 (contrato F03); aqui por teste automatizado `f02` com gancho de ocupadas | teste `lotação abaixo das ocupadas` passa |
| C-F02.12 | Cancelado não edita nem republica (R11) | após cancelar (F06) ou em teste automatizado: POST editar e `/publish` | `409`; página de gestão sem formulário de edição |
| C-F02.13 | Testes automatizados da feature | `node --test test/f02-events.test.js` | todos `pass` |

## Mapeamento critério → itens

| Critério do PRD | Itens |
|---|---|
| AC-F02.1 | C-F02.1 |
| AC-F02.2 | C-F02.2, C-F02.3, C-F02.4 |
| AC-F02.3 | C-F02.5 |
| AC-F02.4 | C-F02.6 |
| AC-F02.5 | C-F02.7, C-F02.8 |
| AC-F02.6 | C-F02.12 |
| CF-01 (F01→F02) | C-F02.7, C-F02.9 |
| R03 (lotação) | C-F02.10, C-F02.11 |
| (regressão) | C-F02.13 |
