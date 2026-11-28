#!/usr/bin/env bash
# Sobe o produto (build + container + migrações + seed) e espera o healthcheck.
set -euo pipefail
cd "$(dirname "$0")/.."
docker compose up -d --build --wait --wait-timeout 120
echo
echo "Catraca no ar:"
echo "  WEB = http://localhost:3000"
echo "  API = http://localhost:3000/api/partner  (X-Api-Key: ${PARTNER_API_KEY:-catraca-partner-dev-key})"
