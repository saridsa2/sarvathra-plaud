# Local Conductor

This stack runs the official Conductor service and DBOS Console on the Mac,
using a separate PostgreSQL database and volume from workflow checkpoints.

## License dependency

DBOS distributes these images under a proprietary license. A development/trial
license is required even for a local evaluation. Production requires a separate
license agreement. Conductor validates its license online at startup; this is
not an offline deployment. See the [official guide](https://docs.dbos.dev/conductor/self-hosting/hosting-conductor).

The stack is **running and verified** as of 5 December 2026. Its development
license expires **12 December 2026**, as shown in the issuing DBOS Console.
The license and database password are stored outside this repository in
`~/.config/sarvathra-pipeline/conductor.env` with mode `600`.

## Start

Create `~/.config/sarvathra-pipeline/conductor.env` outside the repository with
mode `600`. Use a random hexadecimal password (for example, `openssl rand -hex 32`):

```dotenv
CONDUCTOR_DB_PASSWORD=<random-hex-password>
DBOS_CONDUCTOR_LICENSE_KEY=<development-license>
```

Then run:

```sh
sh scripts/start-conductor.sh
```

The UI will be at `http://127.0.0.1:18080`; the control-plane port is `18090`.
Both are bound to loopback. No OAuth is configured, so do not broaden their
bindings or proxy them onto a shared network without adding authentication.
The three images are pinned to the digests of the verified running containers.

## Connect Sarvathra

Register `sarvathra-pipeline` and generate its application key in the **local**
console. This is a different credential from the self-hosting license.
Add these values to the orchestrator's private environment and restart it:

```sh
export DBOS_CONDUCTOR_URL=ws://127.0.0.1:18090/
export DBOS_CONDUCTOR_KEY=<local-application-key>
```

This registration is complete. A connection key scoped to `sarvathra-pipeline`
and `websocket.connect` is stored in the private `conductor-runtime.env` file.
`sh scripts/start-pipeline.sh` loads that file plus `runtime.env`, and optionally
`processing.env` for model overrides. It defaults to the verified local models.
Stop an existing orchestrator before launching another copy.

Verified in the browser: one healthy executor, metadata-only mode, both public
sample jobs marked successful, and all 11 steps of the multi-chunk job visible
with timings. Local workflow execution remains independent of Conductor.

Stop these containers without deleting data:

```sh
docker compose --env-file "$HOME/.config/sarvathra-pipeline/conductor.env" \
  -f conductor/compose.yaml down
```
