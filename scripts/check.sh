#!/usr/bin/env bash
set -euo pipefail
source "$(dirname -- "${BASH_SOURCE[0]}")/common.sh"

failed=0
if curl -fsS --max-time 5 http://127.0.0.1:5500/js/runtime-config.js -o /dev/null; then
  printf 'Frontend — accessible\n'
else
  printf 'Frontend — indisponible\n' >&2
  failed=1
fi

if health=$(curl -fsS --max-time 6 http://127.0.0.1:8001/health); then
  python3 -c '
import json, sys
health = json.load(sys.stdin)
ollama = health["ollama"]
checks = {
    "FastAPI": health["status"] == "ok",
    "Ollama": ollama["available"],
    ollama["chat_model"]: ollama["chat_model_installed"],
    ollama["embed_model"]: ollama["embed_model_installed"],
    "Catalogue": health["catalog_available"],
    "Index vectoriel": health["search"] not in ("lexical", None),
}
for name, available in checks.items():
    print(name, "disponible" if available else "indisponible", sep=" — ")
sys.exit(not checks["FastAPI"])
' <<<"$health" || failed=1
else
  printf 'FastAPI — indisponible\n' >&2
  failed=1
fi

if load_config && validate_public_config; then
  python3 - <<'PY' || failed=1
import os
from urllib.request import Request, urlopen

try:
    url = os.environ["SUPABASE_URL"].rstrip("/") + "/auth/v1/settings"
    key = os.environ["SUPABASE_ANON_KEY"]
    if not url.startswith(("https://", "http://")) or not key:
        raise ValueError()
    with urlopen(Request(url, headers={"apikey": key}), timeout=5):
        print("Supabase Auth — accessible")
except (KeyError, OSError, ValueError):
    print("Supabase Auth — indisponible ou mal configuré")
    raise SystemExit(1)
PY
else
  failed=1
fi
exit "$failed"
