#!/bin/sh
set -eu

# A separate database/volume; never reuse another application's Postgres.
task_config="${XDG_CONFIG_HOME:-$HOME/.config}/sarvathra-pipeline"
mkdir -p "$task_config"
chmod 700 "$task_config"
umask 077
if [ ! -f "$task_config/postgres.env" ]; then
    task_password=$(openssl rand -hex 32)
    printf 'POSTGRES_PASSWORD=%s\nPOSTGRES_DB=sarvathra_pipeline\n' "$task_password" > "$task_config/postgres.env"
    printf 'export DBOS_SYSTEM_DATABASE_URL=postgres://postgres:%s@127.0.0.1:55438/sarvathra_pipeline\n' "$task_password" > "$task_config/runtime.env"
    printf 'export SARVATHRA_PIPELINE_TOKEN=%s\n' "$(openssl rand -hex 32)" >> "$task_config/runtime.env"
fi
if docker container inspect sarvathra-pipeline-postgres >/dev/null 2>&1; then
    docker update --restart unless-stopped sarvathra-pipeline-postgres >/dev/null
    docker start sarvathra-pipeline-postgres >/dev/null
else
    docker run -d --restart unless-stopped --name sarvathra-pipeline-postgres --env-file "$task_config/postgres.env" \
        -p 127.0.0.1:55438:5432 -v sarvathra-pipeline-postgres:/var/lib/postgresql/data \
        postgres:17 >/dev/null
fi
printf 'Postgres started. Load credentials with: . "%s/runtime.env"\n' "$task_config"
