"""Offline tests: synthetic keys/responses only; no Plaud account requests."""
import base64
import hashlib
import hmac
import importlib.util
import json
import os
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import patch
import warnings

spec = importlib.util.spec_from_file_location("setup", Path(__file__).parents[1] / "scripts/prepare-recorder-credentials.py")
setup = importlib.util.module_from_spec(spec)
spec.loader.exec_module(setup)


class CredentialSetupTests(unittest.TestCase):
    def test_cookie_and_bearer_extraction(self):
        token = "synthetic.header.signature"
        for value in [token, "Bearer " + token, "Authorization: Bearer " + token,
                      "pld_ut=" + token, "Cookie: consent=yes; pld_ut=" + token + "; analytics=abc"]:
            self.assertEqual(setup.extract_user_token(value), token)
        for value in ["consent=yes", "pld_ut=", "pld_ut=a.b.c; pld_ut=d.e.f", "Bearer a.b.c\r\nOther: value"]:
            with self.assertRaises(setup.SetupError):
                setup.extract_user_token(value)

    def test_hidden_input_never_falls_back_to_echo(self):
        def fallback(prompt):
            warnings.warn("Cannot hide input", setup.getpass.GetPassWarning)
            self.fail("Echoed input fallback was reached")
        with patch.object(setup.getpass, "getpass", fallback):
            with self.assertRaises(setup.SetupError):
                setup.hidden_input("Hidden: ")

    def test_encrypted_response_and_tampering(self):
        body = b'{"status":0,"data":{"synthetic":"fixture"}}'
        iv = bytes(range(16))
        cipher = setup.openssl(["enc", "-aes-128-cbc", "-K", setup.FERNET_KEY[16:].hex(), "-iv", iv.hex()], body)
        raw = b"\x80" + (123).to_bytes(8, "big") + iv + cipher
        raw += hmac.new(setup.FERNET_KEY[:16], raw, hashlib.sha256).digest()
        encoded = base64.urlsafe_b64encode(raw)
        self.assertEqual(setup.decode_response(encoded, True), json.loads(body))
        self.assertEqual(setup.decode_response(json.dumps(encoded.decode()).encode(), True), json.loads(body))
        for broken in [b"invalid", base64.urlsafe_b64encode(raw[:-1]), base64.urlsafe_b64encode(raw[:-1] + bytes([raw[-1] ^ 1]))]:
            with self.assertRaises(setup.SetupError):
                setup.decode_response(broken, True)

    def test_routing_and_no_bearer_redirect(self):
        def jwt(claims):
            header = base64.urlsafe_b64encode(json.dumps(dict(typ=claims.get("typ", "UT"))).encode()).decode().rstrip("=")
            return header + "." + base64.urlsafe_b64encode(json.dumps(claims).encode()).decode().rstrip("=") + ".signature"
        self.assertEqual(setup.token_context(jwt(dict(sub="synthetic-user", typ="UT", region="aws:ap-southeast-1"))),
                         ("synthetic-user", "https://api-apse1.plaud.ai"))
        for claims in [dict(sub="x", typ="WT"), dict(sub="x" * 33), dict(sub="a\nb"), dict(sub=42)]:
            with self.assertRaises(setup.SetupError):
                setup.token_context(jwt(claims))
        with self.assertRaises(setup.SetupError):
            setup.NoRedirect().redirect_request(None, None, 302, "", {}, "https://example.org")

        class Response:
            headers = {}
            def __enter__(self): return self
            def __exit__(self, *args): pass
            def read(self, count): return b'{"status":-302,"data":{"domains":{"api":"https://example.org"}}}'
        class Opener:
            calls = 0
            def open(self, request, timeout):
                self.calls += 1
                return Response()
        opener = Opener()
        with self.assertRaises(setup.SetupError):
            setup.call_api(opener, "https://api.plaud.ai", "synthetic-token", "/device-app/device/sn-sign", {})
        self.assertEqual(opener.calls, 1)

    def test_bundle_key_matching_and_private_file(self):
        private = subprocess.run(["openssl", "genrsa", "2048"], capture_output=True, check=True).stdout
        public = setup.openssl(["pkey", "-pubout"], private)
        bundle = setup.validate_bundle("8810B30000000001", "synthetic-user", base64.b64encode(bytes(256)).decode(), public.decode(), private.decode())
        self.assertNotIn("token", bundle)
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "credentials.json"
            setup.write_bundle(path, bundle)
            self.assertEqual(os.stat(path).st_mode & 0o777, 0o600)
            with self.assertRaises(FileExistsError): setup.write_bundle(path, {})
            link = Path(folder) / "link.json"
            link.symlink_to(path)
            with self.assertRaises(FileExistsError): setup.write_bundle(link, {})
            self.assertEqual(json.loads(path.read_text()), bundle)
        other = subprocess.run(["openssl", "genrsa", "2048"], capture_output=True, check=True).stdout
        with self.assertRaises(setup.SetupError):
            setup.validate_bundle("8810B30000000001", "synthetic-user", base64.b64encode(bytes(256)).decode(), public.decode(), other.decode())
        with self.assertRaises(setup.SetupError):
            setup.validate_bundle("8810B30000000001", "synthetic-user", "AAAA", public.decode(), private.decode())


if __name__ == "__main__":
    unittest.main()
