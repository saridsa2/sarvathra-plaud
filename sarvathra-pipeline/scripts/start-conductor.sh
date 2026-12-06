#!/bin/sh
set -eu
umask 077
task_root=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
task_config="${XDG_CONFIG_HOME:-$HOME/.config}/sarvathra-pipeline"
task_env="$task_config/conductor.env"
if [ ! -f "$task_env" ]; then
    printf 'Missing %s. See conductor/README.md for license setup.\n' "$task_env" >&2
    exit 1
fi
chmod 600 "$task_env"
docker compose --env-file "$task_env" -f "$task_root/conductor/compose.yaml" config --quiet
docker compose --env-file "$task_env" -f "$task_root/conductor/compose.yaml" up -d --wait --wait-timeout 180
printf 'Local Conductor UI: http://127.0.0.1:18080\n'
