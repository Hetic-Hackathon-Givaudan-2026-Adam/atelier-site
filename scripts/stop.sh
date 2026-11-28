#!/usr/bin/env bash
set -euo pipefail
source "$(dirname -- "${BASH_SOURCE[0]}")/common.sh"

lock_services
status=0
stop_service frontend || status=1
stop_service api || status=1
exit "$status"
