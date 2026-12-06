#!/bin/sh
set -eu
umask 077
model_dir="${SARVATHRA_MODEL_DIR:-$HOME/Library/Application Support/SarvathraPipeline/models}"
mkdir -p "$model_dir"
model_path="$model_dir/ggml-large-v3.bin"
expected=64d182b440b98d5203c4f9bd541544d84c605196c4f7b845dfa11fb23594d1e2
if [ ! -f "$model_path" ]; then
    curl --fail --location --retry 3 --continue-at - --output "$model_path.partial" \
        https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-large-v3.bin
    actual=$(shasum -a 256 "$model_path.partial" | cut -d ' ' -f 1)
    [ "$actual" = "$expected" ] || { echo 'Model checksum mismatch' >&2; exit 1; }
    mv "$model_path.partial" "$model_path"
fi
actual=$(shasum -a 256 "$model_path" | cut -d ' ' -f 1)
[ "$actual" = "$expected" ] || { echo 'Model checksum mismatch' >&2; exit 1; }
printf 'Verified Whisper large-v3: %s\n' "$model_path"
