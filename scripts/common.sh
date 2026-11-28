#!/usr/bin/env bash

site_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd -P)
api_dir="$(dirname -- "$site_dir")/atelier-rag-api"
runtime="$site_dir/.atelier-run"
api_python="$api_dir/.venv/bin/python"

load_config() {
  if [[ ! -f "$api_dir/.env" ]]; then
    printf 'Configuration absente : %s/.env. Copiez .env.example puis renseignez Supabase.\n' "$api_dir" >&2
    return 1
  fi
  set -a
  local status=0
  source "$api_dir/.env" || status=$?
  set +a
  return "$status"
}

lock_services() {
  umask 077
  mkdir -p -- "$runtime"
  exec 9>"$runtime/services.lock"
  flock 9
}

process_token() {
  local stat
  local -a fields
  [[ "$1" =~ ^[1-9][0-9]*$ ]] || return 1
  if ! { IFS= read -r stat <"/proc/$1/stat"; } 2>/dev/null; then return 1; fi
  read -r -a fields <<<"${stat##*) }"
  [[ "${fields[0]}" != Z ]] || return 1
  printf '%s:%s\n' "$(< /proc/sys/kernel/random/boot_id)" "${fields[19]}"
}

service_pid() {
  local pid token
  [[ -f "$runtime/$1.pid" ]] || return 1
  read -r pid token <"$runtime/$1.pid" || return 1
  [[ -n "$token" && "$(process_token "$pid")" == "$token" ]] || return 1
  printf '%s\n' "$pid"
}

stop_service() {
  local service=$1 pid
  if pid=$(service_pid "$service"); then
    kill -TERM "$pid" 2>/dev/null || true
    for _ in {1..50}; do
      service_pid "$service" >/dev/null || break
      sleep 0.1
    done
    if service_pid "$service" >/dev/null; then
      printf '%s répond encore après SIGTERM. Journaux dans %s.\n' "$service" "$runtime" >&2
      return 1
    fi
    printf '%s arrêté.\n' "$service"
  fi
  rm -f -- "$runtime/$service.pid"
}

validate_public_config() (
  cd -- "$site_dir"
  python3 - <<'PY'
import os
from server import public_key

key = os.getenv("SUPABASE_ANON_KEY")
if not os.getenv("SUPABASE_URL") or not key or not public_key(key):
    raise SystemExit("Renseignez SUPABASE_URL et une clé SUPABASE_ANON_KEY publique dans le .env du backend.")
PY
)
