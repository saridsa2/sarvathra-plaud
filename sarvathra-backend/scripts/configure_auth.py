"""Create a dedicated Modal secret without placing tokens in argv or Git."""

import json
import os
import secrets
import subprocess
from pathlib import Path

directory = Path.home() / "Library/Application Support/Sarvathra/backend"
directory.mkdir(parents=True, exist_ok=True, mode=0o700)
path = directory / "modal-auth.json"
if not path.exists():
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    with os.fdopen(fd, "w") as target:
        json.dump({"SARVATHRA_API_TOKEN": secrets.token_urlsafe(48)}, target)
subprocess.run(
    ["modal", "secret", "create", "sarvathra-inference-auth", "--from-json", str(path)],
    check=True,
)
print("Created dedicated Sarvathra API credentials outside the repository.")
