"""Provision Worker secrets from private local files, never from shell arguments."""

import json
import os
import secrets
import subprocess
from pathlib import Path

root = Path.home() / "Library/Application Support/Sarvathra/backend"
cf = json.loads((root / "cloudflare-sfu.json").read_text())
modal = json.loads((root / "modal-auth.json").read_text())
client_file = root / "edge-auth.json"
if not client_file.exists():
    fd = os.open(client_file, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    with os.fdopen(fd, "w") as target:
        json.dump({"CLIENT_TOKEN": secrets.token_urlsafe(32)}, target)
client_file.chmod(0o600)
client = json.loads(client_file.read_text())
values = {
    "CF_SFU_APP_ID": cf["app_id"],
    "CF_SFU_APP_SECRET": cf["app_secret"],
    "MODAL_TOKEN": modal["SARVATHRA_API_TOKEN"],
    "CLIENT_TOKEN": client["CLIENT_TOKEN"],
}
result = subprocess.run(
    ["npx", "wrangler", "secret", "bulk"],
    input=json.dumps(values), text=True, capture_output=True,
    cwd=Path(__file__).resolve().parents[1],
    env={**os.environ, "WRANGLER_SEND_METRICS": "false"},
)
# Do not print CLI diagnostics here: future CLI versions may echo invalid input.
if result.returncode:
    raise SystemExit("Secret provisioning failed; inspect Wrangler status without printing secret values.")
print("Provisioned four Worker secrets; private client credential saved with mode 600.")
