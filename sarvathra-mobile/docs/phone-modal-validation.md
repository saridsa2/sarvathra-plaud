# iPhone → Modal validation

Verified on a physical iPhone on 4 December 2026 with a 47.5175-second saved
recording. The app received 11 timestamped transcript segments, three suggested
titles, six tags, and a summary. The completed job persisted on the phone and
synced to the configured Mac knowledge service. No realtime/SFU path was used.

## Fixes verified

- `AVAudioFile.read` returned 759,808 of 760,280 requested frames, followed by
  the remaining 472 frames on another read. `ProcessingPCM.read` now collects
  bounded reads until the complete chunk is available, rejecting premature EOF.
- Cold language-model startup exceeded Cloudflare's origin response window.
  Metadata now uses spawned Modal jobs and authenticated, signed-ticket polling
  inside the Worker. The phone receives the final response; tickets stay server-side.
- The fixed player uses the conversation's background, an inset divider, and
  content-aligned margins instead of a contrasting full-width cream strip.

## Checks

`sh scripts/check-recorder.sh` covers PCM boundaries and EOF alongside the native
recorder tests. TypeScript, ESLint, and the signed iPhone build passed. The backend
suite passed 20 tests and the edge suite passed 11 tests, including job polling
and altered-ticket rejection.

Cold starts can still take several minutes. Keep the app open during processing.
Completed transcript chunks remain saved if metadata fails; retry does not upload
or transcribe those chunks again. Physical Android validation remains outstanding.
