#!/usr/bin/env python3
"""Provision provider app credentials from an owner-only file, never from argv.
Usage: python3 scripts/provision-connectors.py /absolute/private/connectors.json
Keys: GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, NOTION_CLIENT_ID, NOTION_CLIENT_SECRET.
The AES key is generated once outside this repo and uploaded alongside supplied keys.
"""
import base64
import json
import os
from pathlib import Path
import secrets
import stat
import subprocess
import sys

root = Path(__file__).resolve().parents[1]
allowed = {'GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'NOTION_CLIENT_ID', 'NOTION_CLIENT_SECRET'}
source = Path(sys.argv[1]).expanduser().resolve() if len(sys.argv) == 2 else None
values = {}
if source:
    if source.stat().st_mode & (stat.S_IRWXG | stat.S_IRWXO):
        raise SystemExit('Credential file must be owner-only (chmod 600).')
    values = json.loads(source.read_text())
    if not isinstance(values, dict) or set(values) - allowed or any(not isinstance(v, str) or not v.strip() for v in values.values()):
        raise SystemExit('Unexpected credential keys or empty values.')
    for prefix in ('GOOGLE', 'NOTION'):
        if (prefix + '_CLIENT_ID' in values) != (prefix + '_CLIENT_SECRET' in values):
            raise SystemExit('Supply both client ID and client secret for each provider.')
folder = Path.home() / '.config' / 'sarvathra' / 'connectors'
folder.mkdir(parents=True, exist_ok=True, mode=0o700)
keyfile = folder / 'encryption-key'
if not keyfile.exists():
    descriptor = os.open(keyfile, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    with os.fdopen(descriptor, 'w') as target:
        target.write(base64.b64encode(secrets.token_bytes(32)).decode())
values['CONNECTOR_ENCRYPTION_KEY'] = keyfile.read_text().strip()
for name, value in values.items():
    result = subprocess.run(['npx', 'wrangler', 'secret', 'put', name, '--config', str(root / 'wrangler.jsonc')], input=value, text=True, cwd=root, capture_output=True)
    if result.returncode:
        raise SystemExit(f'Could not upload {name}; inspect Wrangler authentication. No secret printed.')
    print(f'Configured {name}')
