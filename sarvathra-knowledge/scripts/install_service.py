"""Install loopback HTTPS knowledge service behind the authenticated Cloudflare relay."""

import json
import os
import plistlib
import secrets
import subprocess
import time
from pathlib import Path

repo = Path(__file__).resolve().parents[1]
root = Path.home() / "Library/Application Support/Sarvathra/knowledge"
root.mkdir(parents=True, exist_ok=True, mode=0o700)
root.chmod(0o700)
config_file = root / "service.json"
host = subprocess.check_output(["scutil", "--get", "LocalHostName"], text=True).strip() + ".local"


def private_json(path, value):
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w") as target:
        json.dump(value, target)
    path.chmod(0o600)


config = (
    json.loads(config_file.read_text())
    if config_file.exists()
    else {
        "token": secrets.token_urlsafe(32),
        "data_dir": str(root / "data"),
    }
)
private_json(config_file, config)
certificate, key = root / "server.pem", root / "server.key"
if not certificate.exists():
    subprocess.run(
        [
            "openssl",
            "req",
            "-x509",
            "-newkey",
            "rsa:2048",
            "-nodes",
            "-days",
            "365",
            "-keyout",
            str(key),
            "-out",
            str(certificate),
            "-subj",
            "/CN=" + host,
            "-addext",
            f"subjectAltName=DNS:{host},DNS:localhost,IP:127.0.0.1",
        ],
        check=True,
        capture_output=True,
    )
certificate.chmod(0o600)
key.chmod(0o600)
origin = "https://127.0.0.1:8766"

backend = Path.home() / "Library/Application Support/Sarvathra/backend"
edge = json.loads((backend / "edge-auth.json").read_text())
private_json(
    backend / "processing-setup.json",
    {
        "version": 1,
        "clientToken": edge["CLIENT_TOKEN"],
        "knowledge": {},
    },
)

label = "dev.sarvathra.knowledge"
agent = Path.home() / f"Library/LaunchAgents/{label}.plist"
agent.parent.mkdir(parents=True, exist_ok=True)
for name in ["stdout.log", "stderr.log"]:
    fd = os.open(root / name, os.O_CREAT | os.O_APPEND | os.O_WRONLY, 0o600)
    os.close(fd)
definition = {
    "Label": label,
    "ProgramArguments": [
        str(repo / ".venv/bin/uvicorn"),
        "sarvathra_knowledge.api:create_app",
        "--factory",
        "--host",
        "127.0.0.1",
        "--port",
        "8766",
        "--ssl-certfile",
        str(certificate),
        "--ssl-keyfile",
        str(key),
        "--no-access-log",
    ],
    "WorkingDirectory": str(repo),
    "EnvironmentVariables": {"SARVATHRA_KNOWLEDGE_CONFIG": str(config_file)},
    "RunAtLoad": True,
    "KeepAlive": True,
    "ThrottleInterval": 10,
    "Umask": 0o077,
    "StandardOutPath": str(root / "stdout.log"),
    "StandardErrorPath": str(root / "stderr.log"),
}
agent.write_bytes(plistlib.dumps(definition))
agent.chmod(0o600)
domain = f"gui/{os.getuid()}"
subprocess.run(["launchctl", "bootout", domain + "/" + label], check=False, capture_output=True)
# launchd may still be retiring the previous instance immediately after bootout.
for attempt in range(10):
    started = subprocess.run(["launchctl", "bootstrap", domain, str(agent)], capture_output=True, check=False)
    if started.returncode == 0:
        break
    if attempt == 9:
        raise RuntimeError("Could not register knowledge service with launchd")
    time.sleep(0.3)
print("Installed Sarvathra knowledge service:", origin)
print("Prepared the private phone setup file; no secret values printed.")
