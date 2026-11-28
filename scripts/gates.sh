#!/usr/bin/env bash
# Gates do projeto: verificação estática + artefatos + testes automatizados.
# Usa o Node local (>= 22.13, por causa de node:sqlite); sem ele, roda num container node:24-alpine.
set -euo pipefail
cd "$(dirname "$0")/.."

node_ok() {
  command -v node >/dev/null 2>&1 || return 1
  node -e 'const [a,b]=process.versions.node.split(".").map(Number);process.exit(a>22||(a===22&&b>=13)?0:1)'
}

run_gates="node scripts/check.js && node --test --test-concurrency=1 'test/**/*.test.js'"

if node_ok; then
  echo "gates: usando Node $(node -v) local"
  bash -c "$run_gates"
else
  echo "gates: Node local ausente ou antigo; usando container node:24-alpine"
  docker run --rm -v "$PWD":/app -w /app node:24-alpine sh -c "$run_gates"
fi
echo "gates: OK"
