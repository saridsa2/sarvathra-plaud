# Local vLLM Metal inference

The Mac serves Qwen3 through the official vLLM Metal plugin. Rust uses its
OpenAI-compatible `/v1/chat/completions` endpoint with strict JSON-schema output.
Whisper large-v3 remains a separate Rust/Metal transcription engine. TypeScript
DBOS retains orchestration and recovery; phones still use Cloudflare exclusively.

## Verified configuration

- Runtime: vLLM Metal 0.34.0, installed from the official Homebrew tap and pinned.
- Model: `mlx-community/Qwen3-30B-A3B-Instruct-2507-4bit`.
- Snapshot: `e9675aa3ca5f900ccef55267914466d55ab325fa`.
- Listen address: `127.0.0.1:18081`; authenticated inference requests only.
- Context: 16,384 tokens; one sequence; 2 GiB KV-cache budget in addition to weights.
- Model weights are already cached. Startup runs offline with remote-code trust off.

The upstream package uses a CPU vLLM wheel for its API layer and the Metal plugin
for model execution on Apple Silicon. It is not CPU-only inference.

## Install and launch

From the pipeline repository, after downloading a compatible MLX model snapshot:

```sh
brew tap vllm-project/vllm-metal https://github.com/vllm-project/vllm-metal
brew install vllm-project/vllm-metal/vllm-metal
brew pin vllm-metal
node scripts/install-vllm-service.mjs \
  "$HOME/.cache/huggingface/hub/models--mlx-community--Qwen3-30B-A3B-Instruct-2507-4bit/snapshots/e9675aa3ca5f900ccef55267914466d55ab325fa" \
  mlx-community/Qwen3-30B-A3B-Instruct-2507-4bit
node scripts/install-pipeline-service.mjs
```

The installer targets the verified 0.34.0 runtime. Confirm the installed version
before using it on another Mac; an unpinned fresh Homebrew install may be newer.
Validate a changed runtime before updating its revision marker in the installer.

Private `~/.config/sarvathra-pipeline/vllm.json` and `llm.env` store the model
configuration and generated bearer token. Owner-only launch scripts load the
credential without putting it in process arguments or the launch-agent plist.
The pipeline loads `llm.env` after `processing.env`. Do not commit these files.

## Operations and recovery

```sh
launchctl kickstart -k "gui/$(id -u)/dev.sarvathra.vllm"
```

Logs are `~/.config/sarvathra-pipeline/vllm.log` and `vllm-error.log`. Request
logging and usage telemetry are disabled. The server must remain loopback-only:
vLLM API-key protection does not cover every administrative endpoint. Only the
separate authenticated application ingress is routed through Cloudflare.

Rust rejects remote model origins, redirects, oversized responses, incomplete
generation and malformed JSON. Citation text and timestamps come from verified
input passages. Unsupported questions must return no source IDs.

Model/protocol/revision changes alter job identity. Existing completed results
remain readable; new processing uses the new model. Do not change models midway
through a resumable job. Ollama is stopped, with no fallback to it or Modal.

See [validation evidence](VALIDATION.md). A short successful fixture is not a
long-recording performance or accuracy benchmark.
