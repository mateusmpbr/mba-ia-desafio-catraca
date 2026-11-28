# Contrato F01 — Fundação, harness e contas

Acordo entre implementador e avaliador. O avaliador exercita **cada item** e registra veredito e evidência.

## Pré-requisitos de ambiente

- Linux/macOS (ou WSL), Docker com Compose v2, Git, Node.js ≥ 22.13, `curl`.
- Porta 3000 livre.
- Variáveis: `WEB=http://localhost:3000`. Credenciais da seed:
  - Organizador A: `org.a@catraca.dev` / `catraca123`
  - Organizador B: `org.b@catraca.dev` / `catraca123`
  - Participante: `participante@catraca.dev` / `catraca123`
- Login por curl: `curl -s -c jar -b jar -o /dev/null -w '%{http_code} %{redirect_url}\n' -X POST $WEB/login -d 'email=...&password=...'`.

## Itens verificáveis

| ID | Verificação | Como | Esperado |
|---|---|---|---|
| C-F01.1 | Subida em clone limpo | `git clone <repo> /tmp/x && cd /tmp/x && ./scripts/up.sh`; depois `curl -s $WEB/healthz` | `up.sh` sai com 0; `{"ok":true}` |
| C-F01.2 | Seed carregada na subida | login de cada conta da seed por curl | `303` para `/org` (organizadores) e `/` (participante) |
| C-F01.3 | Derrubar encerra tudo | `./scripts/down.sh`; `curl -s -m 3 $WEB/healthz`; `docker ps --filter label=com.docker.compose.project=catraca -q` | curl falha (conexão recusada); `docker ps` vazio |
| C-F01.4 | Subir de novo | `./scripts/up.sh` após `down.sh`; login do organizador A | sobe sem erro; login `303 /org` |
| C-F01.5 | Seed idempotente | `docker compose exec app node src/db/seed.js` duas vezes; `docker compose exec app node -e "..."` contando usuários por e-mail | sai 0 nas duas; cada e-mail da seed aparece 1 vez |
| C-F01.6 | Gates | `./scripts/gates.sh` | sai 0; saída mostra `check ok` e testes `pass` (> 0 testes, 0 `fail`) |
| C-F01.7 | Cadastro de participante | `POST /signup name=Teste&email=novo@ex.com&password=segredo1` | `303`; cookie `sid`; `GET /` mostra o nome e "Sair" |
| C-F01.8 | Cadastro inválido | `POST /signup` com e-mail já usado; com senha `123`; com e-mail `x` | `422` com mensagem de erro; nenhuma sessão criada |
| C-F01.9 | Login/logout | login com senha errada → `401`; login certo → `303`; `POST /logout` → `303`; depois `GET /org` com o mesmo cookie | `GET /org` final redireciona ao login |
| C-F01.10 | Papéis na área do organizador (R13) | `GET /org` sem sessão; como participante; como organizador | `303 /login?next=%2Forg`; `403`; `200` |
| C-F01.11 | Sem chave de pagamento | `grep -iE 'gateway\|stripe\|payment' compose.yaml .env* 2>/dev/null`; subida de C-F01.1 sem env adicional | nenhuma chave de pagamento exigida |
| C-F01.12 | AGENTS.md e CLAUDE.md | `cat AGENTS.md CLAUDE.md` | `AGENTS.md` tem comandos de subir, derrubar, gates e mapa de artefatos; `CLAUDE.md` aponta para `AGENTS.md` |

## Mapeamento critério → itens

| Critério do PRD | Itens |
|---|---|
| AC-F01.1 | C-F01.1, C-F01.2 |
| AC-F01.2 | C-F01.3, C-F01.4 |
| AC-F01.3 | C-F01.6 |
| AC-F01.4 | C-F01.7, C-F01.8, C-F01.9 |
| AC-F01.5 | C-F01.2, C-F01.5 |
| AC-F01.6 | C-F01.10 |
| AC-F01.7 | C-F01.11 |
| (harness) AGENTS.md | C-F01.12 |

Critérios cross-feature desta feature como provedora (CF-01, CF-02) são cobertos nos contratos de F02 e F03.
