# Deployment configuration

The source checkout does not contain a ready-to-use account configuration. Do not
run installation scripts merely to inspect the project: they provision local services.

1. Install the Mac pipeline, model runtime and knowledge service following their
   READMEs. Provision PostgreSQL and download model weights outside Git.
2. Create your own Cloudflare Worker and tunnel. The edge `wrangler.jsonc` has no
   account ID or APNs key/team IDs. Copy it to ignored `wrangler.local.jsonc`, set
   your account ID, public/inference origins and push identifiers, and deploy with
   `npx wrangler deploy --config wrangler.local.jsonc` from `sarvathra-edge/`.
   Do not copy secret values into Wrangler `vars`; use Worker secrets.
3. Native mobile transports pin the permitted public Worker origin. Replace the
   development URL in `ios/RecordingProcessing.swift` and Android's
   `ProcessingTransport.kt` inside `modules/sarvathra-recorder/` when self-hosting.
   The Worker and provisioning setup must agree on the origin. Do not add a LAN
   fallback or expose the model server, PostgreSQL or Conductor publicly.
4. Supply client and inference credentials using the existing private provisioning
   helpers. Store recorder ownership keys in Keychain/Keystore. Never embed them
   in app assets, JavaScript bundles, committed environment files or test fixtures.
5. Choose your signing identity and bundle IDs. Configure APNs key/team/topic and
   environment for your own build; the APNs private key belongs in Worker secrets.
6. Run health and synthetic upload checks before using private recordings. Verify
   iOS and Android imports, transcript completion and Ask against your deployment.

Existing services on the original development Mac still run from the old workspace.
This repository import does not switch LaunchAgents, tunnels, phone credentials or
installed apps. Reinstall/repoint services deliberately when adopting the new checkout.
