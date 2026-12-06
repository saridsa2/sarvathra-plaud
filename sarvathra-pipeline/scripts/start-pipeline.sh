#!/bin/sh
set -eu
task_root=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
task_config="${XDG_CONFIG_HOME:-$HOME/.config}/sarvathra-pipeline"
. "$task_config/runtime.env"
if [ -f "$task_config/processing.env" ]; then . "$task_config/processing.env"; fi
if [ -f "$task_config/llm.env" ]; then . "$task_config/llm.env"; fi
if [ -f "$task_config/conductor-runtime.env" ]; then . "$task_config/conductor-runtime.env"; fi
export SARVATHRA_PIPELINE_DATA="${SARVATHRA_PIPELINE_DATA:-$HOME/Library/Application Support/SarvathraPipeline/data}"
export SARVATHRA_WHISPER_MODEL="${SARVATHRA_WHISPER_MODEL:-$HOME/Library/Application Support/SarvathraPipeline/models/ggml-large-v3.bin}"
export SARVATHRA_LLM_MODEL="${SARVATHRA_LLM_MODEL:-sarvathra-local}"
exec node "$task_root/orchestrator/dist/server.js"
