#!/usr/bin/env bash
set -euo pipefail
source "$(dirname -- "${BASH_SOURCE[0]}")/common.sh"

lock_services
if [[ ! -f "$api_dir/app/main.py" ]]; then
  printf 'Clonez atelier-rag-api à côté de atelier-site. Chemin attendu : %s\n' "$api_dir" >&2
  exit 1
fi
load_config
if [[ ! -x "$api_python" ]] || ! (cd -- "$api_dir" && "$api_python" -c 'import uvicorn, app.main' 2>/dev/null); then
  printf 'Installez les dépendances dans %s/.venv avant de démarrer.\n' "$api_dir" >&2
  exit 1
fi
validate_public_config

check_port() {
  python3 - "$1" "$2" <<'PY'
import socket
import sys

port, service = sys.argv[1:]
with socket.socket() as listener:
    listener.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    try:
        listener.bind(("127.0.0.1", int(port)))
    except OSError as error:
        raise SystemExit(f"Port {port} indisponible pour {service} : {error.strerror}.")
PY
}

if ! service_pid api >/dev/null; then check_port 8001 FastAPI; fi
if ! service_pid frontend >/dev/null; then check_port 5500 frontend; fi

started=()
cleanup() {
  local code=$?
  if (( code != 0 )); then
    for service in "${started[@]}"; do stop_service "$service" || true; done
  fi
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

start_service() {
  local service=$1 directory=$2 pid token
  shift 2
  service_pid "$service" >/dev/null && return 0
  (
    cd -- "$directory"
    exec nohup "$@"
  ) 9>&- </dev/null >>"$runtime/$service.log" 2>&1 &
  pid=$!
  token=$(process_token "$pid") || return 1
  printf '%s %s\n' "$pid" "$token" >"$runtime/$service.pid"
  started+=("$service")
}

start_service api "$api_dir" "$api_python" -m uvicorn app.main:app --host 127.0.0.1 --port 8001
start_service frontend "$site_dir" env -u SUPABASE_SERVICE_ROLE_KEY python3 server.py

for _ in {1..90}; do
  if ! service_pid api >/dev/null || ! service_pid frontend >/dev/null; then break; fi
  if curl -fsS --max-time 2 http://127.0.0.1:8001/health >/dev/null 2>&1 &&
     curl -fsS --max-time 2 http://127.0.0.1:5500/js/runtime-config.js >/dev/null 2>&1; then
    printf 'Frontend : http://localhost:5500\nFastAPI : http://127.0.0.1:8001/docs\n'
    exit 0
  fi
  sleep 1
done
printf 'Les services HTTP ne sont pas prêts. Vérifiez les journaux dans %s.\n' "$runtime" >&2
exit 1
