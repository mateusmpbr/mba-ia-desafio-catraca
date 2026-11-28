#!/usr/bin/env bash
# Derruba tudo que o up.sh iniciou. Passe --volumes para apagar também o banco.
set -euo pipefail
cd "$(dirname "$0")/.."
docker compose down --remove-orphans "$@"
