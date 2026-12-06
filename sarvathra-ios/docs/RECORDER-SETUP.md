# Existing Note Pro credential setup

This implementation targets an already-bound protocol-20 Note Pro. Do not reset or unbind the recorder for this test. Account-free first enrollment and live audio are not implemented. Recording list/download and local decryption are implemented; see [transfer status](RECORDING-TRANSFER.md). The handshake passes synthetic tests and succeeded on the user's recorder on 2026-12-03. On 2026-12-03, real account credentials were fetched, the signed development build was installed on the iPhone, and its Keychain import/readback succeeded.

## Prepare credentials on the Mac

The helper uses Python 3 and `openssl`, with no Python packages to install. It retrieves the serial signature and the account RSA pair using the same endpoints found in the official APK. It makes no recording/file API requests and saves no HTTP access token.

1. Sign in to your **existing account**, using Google if that is how you registered, at `https://web.plaud.ai` on this Mac.
2. Open browser developer tools → Network. Reload the page and select an authenticated request to a `plaud.ai` API host. Copy its `Authorization` header value locally, or its `Cookie` header containing `pld_ut`. The helper accepts either and extracts only the user token. Use the personal account user token (UT), not a workspace token. Do not paste it into chat, source code, or a shell command.
3. From this repository, run the following with the recorder's actual serial:

```sh
python3 scripts/prepare-recorder-credentials.py \
  --serial YOUR_16_CHARACTER_SERIAL \
  --output "$HOME/Downloads/Sarvathra.credentials.json"
```

4. Paste the header/token at the helper's **hidden prompt**. The helper validates the key pair and writes a new file with owner-only permissions. Existing files are never overwritten. Failed requests print no server bodies or credentials. Only known HTTPS Plaud API regions are accepted; ordinary HTTP redirects are refused.
5. Transfer the file locally, for example using AirDrop, and save it under **On My iPhone** in Files. It contains an account private key; keep it out of shared/cloud folders. Once imported, remove the transfer copies when you no longer need them, retaining a private backup if desired. Clear the token from your clipboard.

Already have credentials from `plaude-archiver`? Pass `--keys-dir /path/to/keys` instead. The directory must contain the exact serial's entry in `sn_signature.json`, `user_rsa_public.pem`, and `user_rsa_private.pem`. This mode asks for the existing user ID and makes no network requests. There is no fallback to another serial's signature.

## Import and connect on iPhone

Install the current build from Xcode. In **Connect → Recorder access → Import credential file**, choose the JSON. The app checks the bundle version, serial, signature length, RSA key size, and key-pair match, then saves it in Keychain with `WhenUnlockedThisDeviceOnly`; iCloud Keychain synchronization is disabled. The app's import does not delete the source file.

Disconnect the official Plaud app and release the Android Bluetooth connection. Wake the recorder and tap **Find recorder**, then choose the serial matching the imported credentials. No iPhone Settings pairing is needed for this CoreBluetooth connection.

Expected stages are Bluetooth discovery → waiting for recorder session → checking ownership → **Recorder authenticated**. A second ownership exchange is supported when requested. Only a decrypted command-1 response with status zero and protocol 20 reaches the authenticated state. The app imposes a 20-second authentication deadline, respects CoreBluetooth write backpressure, and discards session state on disconnect/backgrounding.

The diagnostics report exposes stages and failures, never credential contents or packet payloads. A timeout alone does not establish rejection. The report still includes device identity/advertisement data, so review it before sharing.

## Validation and limitations

### Provision directly over the development connection

For an attached development iPhone, manual file import can be skipped. Install the signed Debug build, then use `xcrun devicectl device copy to` with the credential file as `--source`, `--destination tmp/RecorderSetup.credentials.json`, `--domain-type appDataContainer`, and `--domain-identifier dev.sarvathra.ios`. Launch the app with the explicit argument `--import-recorder-credentials`. Both commands require `--device DEVICE_ID`.

This Debug-only path validates the bundle, saves it to Keychain, verifies a complete readback, and removes the temporary file on success or failure. It writes only a success boolean and generic message to `tmp/RecorderSetup.result.json`, which can be retrieved with `devicectl device copy from`. No token or private key is embedded in the app binary. The physical-device result on 2026-12-03 was `success: true`; this verifies provisioning, not recorder authentication.

The first live helper request received HTTP 403. Adding web-client User-Agent, Origin, and Referer headers allowed the credential requests to complete. Response bodies and credentials were not printed.

### Local checks

```sh
sh scripts/check-bluetooth.sh
PYTHONDONTWRITEBYTECODE=1 python3 -m unittest discover -s Tests -p 'test_*.py' -v
```

Tests use disposable RSA keys and synthetic sessions; no real credentials or network calls. Keychain provisioning/readback was additionally verified on the physical iPhone. The user subsequently supplied a successful protocol-20 authentication report. Files import, repeated reconnects, and sustained connection stability still need hardware checks. After authentication, the app lists recordings and offers local download/decryption. It does not transcribe or contact the Mac automatically.

Protocol evidence: Android 4.5.0 trace in the parent workspace's `docs/PROTOCOL20-AUTH-FLOW.md`, cross-checked against the [independent protocol report](https://github.com/roopen219/plaude-archiver/blob/main/PLAUD_NOTE_PRO_PROTOCOL.md). Sarvathra uses Apple's Security/CryptoKit implementations. The firmware's fixed session nonce is reproduced for compatibility; it is not a design to reuse for Sarvathra's own network transport. Indefinite credential lifetime and reuse after firmware changes/reset remain unproven.
