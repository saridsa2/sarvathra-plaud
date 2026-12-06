#!/usr/bin/env python3
"""Prepare a local Sarvathra credential bundle for an already-bound Note Pro.

Uses Python's standard library and the Mac's openssl executable. Does not upload
audio, bind/unbind devices, rotate keys, or persist the HTTP access token.
"""

import argparse
import base64
import getpass
import hashlib
import hmac
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import urllib.error
import urllib.request
import warnings


HOSTS = {"https://api.plaud.ai", "https://api-apse1.plaud.ai",
         "https://api-use1.plaud.ai", "https://api-euc1.plaud.ai",
         "https://api-usw2.plaud.ai"}
REGIONS = {"aws:ap-southeast-1": "apse1", "aws:us-east-1": "use1",
           "aws:eu-central-1": "euc1", "aws:us-west-2": "usw2"}
# Public response-envelope key embedded in the official APK; not a user secret.
FERNET_KEY = base64.urlsafe_b64decode("8rRmMCskL3NaUiGr-UsmEEeI8NKH-ZfeGbpRGqSLpuI=")
MAX_RESPONSE = 65_536


class SetupError(Exception):
    pass


def hidden_input(prompt):
    # getpass otherwise falls back to an echoed stdin prompt on some terminals.
    with warnings.catch_warnings():
        warnings.simplefilter("error", getpass.GetPassWarning)
        try:
            return getpass.getpass(prompt)
        except getpass.GetPassWarning:
            raise SetupError("This terminal cannot hide input. Use the Mac Terminal app.") from None


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        raise SetupError("HTTP redirect refused. No credentials were forwarded.")


def openssl(arguments, content):
    result = subprocess.run(["openssl", *arguments], input=content, stdout=subprocess.PIPE,
                            stderr=subprocess.DEVNULL, timeout=15, check=False)
    if result.returncode:
        raise SetupError("Could not decode the response or validate the RSA key pair.")
    return result.stdout


def decode_response(body, encrypted=False):
    if len(body) > MAX_RESPONSE:
        raise SetupError("The server response exceeded the expected size.")
    if encrypted:
        try:
            encoded = body.strip()
            # Some transports JSON-quote the Fernet string.
            if encoded.startswith(b'"'):
                encoded = json.loads(encoded).encode("ascii")
            raw = base64.b64decode(encoded, altchars=b"-_", validate=True)
            if len(raw) < 73 or raw[0] != 0x80 or (len(raw) - 57) % 16:
                raise ValueError()
            expected = hmac.new(FERNET_KEY[:16], raw[:-32], hashlib.sha256).digest()
            if not hmac.compare_digest(expected, raw[-32:]):
                raise ValueError()
            # Only the APK's public envelope key and random IV appear as arguments.
            body = openssl(["enc", "-d", "-aes-128-cbc", "-K", FERNET_KEY[16:].hex(),
                            "-iv", raw[9:25].hex()], raw[25:-32])
        except (ValueError, TypeError, UnicodeError):
            raise SetupError("The encrypted server response could not be verified.") from None
    try:
        value = json.loads(body)
        if not isinstance(value, dict):
            raise ValueError()
        return value
    except (ValueError, UnicodeError):
        raise SetupError("The server returned an unsupported response.") from None


def extract_user_token(value):
    """Accept a token, Authorization value, or Cookie header without logging it."""
    value = value.strip()
    if len(value) > 16_384 or "\n" in value or "\r" in value:
        raise SetupError("Invalid access-token format.")
    for prefix in ("authorization:", "cookie:"):
        if value.lower().startswith(prefix):
            value = value[len(prefix):].strip()
            break
    entries = [part.strip() for part in value.split(";")]
    tokens = [part[len("pld_ut="):] for part in entries if part.startswith("pld_ut=")]
    if tokens:
        if len(tokens) != 1 or not tokens[0]:
            raise SetupError("The cookie contains an empty or ambiguous account token.")
        value = tokens[0]
    elif value.lower().startswith("bearer "):
        value = value[7:].strip()
    if not re.fullmatch(r"[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+", value):
        raise SetupError("Expected a user token, Bearer header, or cookie containing pld_ut.")
    return value


def token_context(token):
    """JWT fields are routing hints only; the Plaud server authenticates it."""
    try:
        parts = token.split(".")
        header = json.loads(base64.urlsafe_b64decode(parts[0] + "=" * (-len(parts[0]) % 4)))
        payload = parts[1]
        claims = json.loads(base64.urlsafe_b64decode(payload + "=" * (-len(payload) % 4)))
        user_id = claims["sub"]
        if not isinstance(user_id, str) or not re.fullmatch(r"[!-~]{1,32}", user_id):
            raise ValueError()
        if header.get("typ", claims.get("typ")) != "UT":
            raise SetupError("Use the personal account user token (UT), not a workspace token.")
        region = REGIONS.get(claims.get("region"))
        return user_id, f"https://api-{region}.plaud.ai" if region else "https://api.plaud.ai"
    except (IndexError, KeyError, ValueError, TypeError, AttributeError):
        raise SetupError("The token does not contain a supported personal account ID.") from None


def call_api(opener, host, token, path, payload):
    for _ in range(2):
        if host not in HOSTS:
            raise SetupError("An unrecognized API region was refused. No credentials were forwarded.")
        request = urllib.request.Request(host + path, data=json.dumps(payload).encode(), method="POST",
                                         headers={"Authorization": "Bearer " + token,
                                                  "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15",
                                                  "Origin": "https://web.plaud.ai", "Referer": "https://web.plaud.ai/",
                                                  "Content-Type": "application/json", "app-platform": "web",
                                                  "edit-from": "web", "X-Encrypt-Response": "1"})
        with opener.open(request, timeout=20) as response:
            value = decode_response(response.read(MAX_RESPONSE + 1), response.headers.get("x-encrypt-response") == "1")
        status = value.get("status", value.get("code"))
        if status == -302:
            try:
                host = value["data"]["domains"]["api"]
            except (KeyError, TypeError):
                raise SetupError("Missing region information in the response.") from None
            continue
        if status != 0 or not isinstance(value.get("data"), dict):
            # Do not echo server messages, bodies, headers or user/account data.
            raise SetupError("Plaud declined the credential request. Check the account login and recorder ownership.")
        return value["data"], host
    raise SetupError("The account region could not be resolved.")


def read_pem(data, field):
    value = data.get(field)
    if not value:
        try:
            value = base64.b64decode(data[field + "_base64"], validate=True).decode("ascii")
        except (KeyError, ValueError, UnicodeError, TypeError):
            raise SetupError("The response does not contain the expected RSA keys.") from None
    if not isinstance(value, str) or len(value) > 8192 or "ENCRYPTED" in value:
        raise SetupError("Unsupported RSA key format.")
    return value


def validate_bundle(serial, user_id, signature, public_pem, private_pem):
    if not re.fullmatch(r"(?:881|883)[0-9A-F]{13}", serial):
        raise SetupError("Expected the 16-character Note Pro serial number.")
    if not re.fullmatch(r"[!-~]{1,32}", user_id):
        raise SetupError("Invalid user ID for this protocol.")
    try:
        if len(base64.b64decode(signature, validate=True)) != 256:
            raise ValueError()
    except (ValueError, TypeError):
        raise SetupError("The serial-specific signature is missing or malformed.") from None
    derived = openssl(["pkey", "-pubout", "-outform", "DER", "-passin", "pass:"], private_pem.encode())
    supplied = openssl(["pkey", "-pubin", "-pubout", "-outform", "DER"], public_pem.encode())
    if derived != supplied:
        raise SetupError("The public and private RSA keys do not match.")
    return dict(version=1, serial=serial, userID=user_id, signature=signature,
                publicKeyPEM=public_pem, privateKeyPEM=private_pem)


def write_bundle(path, bundle):
    # Never overwrite an existing credential file or follow a symlink.
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as output:
            json.dump(bundle, output, indent=2)
            output.write("\n")
    except BaseException:
        Path(path).unlink(missing_ok=True)
        raise


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--serial", required=True, help="Recorder serial, exactly 16 hexadecimal characters")
    parser.add_argument("--output", required=True, type=Path, help="New private JSON file outside the repository")
    parser.add_argument("--keys-dir", type=Path, help="Reuse existing sn_signature.json and user_rsa_*.pem instead of calling Plaud")
    args = parser.parse_args()
    serial = args.serial.upper()
    if not re.fullmatch(r"(?:881|883)[0-9A-F]{13}", serial):
        raise SetupError("Expected the 16-character Note Pro serial number.")
    if args.output.exists() or args.output.is_symlink():
        raise SetupError("The output already exists; choose a new filename.")
    if not sys.stdin.isatty():
        raise SetupError("Run this helper in an interactive Terminal. Do not pipe credentials to it.")
    if args.keys_dir:
        signatures = json.loads((args.keys_dir / "sn_signature.json").read_text())
        # Require an exact serial match; never fall back to another device's entry.
        signature = signatures.get(serial)
        public_pem = (args.keys_dir / "user_rsa_public.pem").read_text()
        private_pem = (args.keys_dir / "user_rsa_private.pem").read_text()
        user_id = hidden_input("Existing Plaud user ID (hidden): ")
    else:
        print("This fetches your serial signature and account RSA keys from Plaud over HTTPS.")
        print("It sends no audio and does not reset, unbind, or rebind your recorder.")
        token = extract_user_token(hidden_input("Plaud user token or cookie (hidden; never saved): "))
        user_id, host = token_context(token)
        opener = urllib.request.build_opener(NoRedirect())
        signatures, host = call_api(opener, host, token, "/device-app/device/sn-sign", {"sns": [serial]})
        signature = signatures.get("signature", {}).get(serial)
        keys, _ = call_api(opener, host, token, "/device-app/e2ee/gen_key", {})
        public_pem, private_pem = read_pem(keys, "public_key"), read_pem(keys, "private_key")
        token = None
    bundle = validate_bundle(serial, user_id, signature, public_pem, private_pem)
    write_bundle(args.output, bundle)
    print("Credential file created with owner-only permissions. Transfer it locally to your iPhone.")
    print("In Sarvathra: Connect → Import credential file, then Find recorder.")
    print("Keep this file private: it contains the account RSA private key.")


if __name__ == "__main__":
    try:
        main()
    except SetupError as error:
        print(f"Setup stopped: {error}", file=sys.stderr)
        sys.exit(1)
    except (OSError, ValueError, KeyError, TypeError, AttributeError, subprocess.SubprocessError, urllib.error.URLError):
        print("Setup stopped: file access, HTTPS request, or response validation failed. No server response or credentials were logged.", file=sys.stderr)
        sys.exit(1)
