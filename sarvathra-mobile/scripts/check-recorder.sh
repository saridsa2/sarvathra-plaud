#!/bin/sh
set -eu
repo_dir=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
test_dir=$(mktemp -d /private/tmp/sarvathra-ble-check.XXXXXX)
trap 'rm -rf "$test_dir"' EXIT
xcrun swiftc -module-cache-path "$test_dir/modules" \
  "$repo_dir/modules/sarvathra-recorder/ios/Core/RecorderProtocol.swift" \
  "$repo_dir/tests/recorder/RecorderProtocolTests.swift" \
  -o "$test_dir/check"
"$test_dir/check"
xcrun swiftc -module-cache-path "$test_dir/modules" \
  "$repo_dir/modules/sarvathra-recorder/ios/Core/RecorderProtocol.swift" \
  "$repo_dir/modules/sarvathra-recorder/ios/Core/RecorderCredentials.swift" \
  "$repo_dir/modules/sarvathra-recorder/ios/Core/Protocol20Authentication.swift" \
  "$repo_dir/tests/recorder/Protocol20AuthenticationTests.swift" \
  -o "$test_dir/check-auth"
openssl genrsa -out "$test_dir/rsa.pem" 2048 2>/dev/null
openssl genrsa -out "$test_dir/other.pem" 2048 2>/dev/null
"$test_dir/check-auth" "$test_dir"
python3 "$repo_dir/tests/recorder/make_transfer_fixtures.py" "$test_dir"
xcrun swiftc -O -module-cache-path "$test_dir/modules" \
  "$repo_dir/modules/sarvathra-recorder/ios/Core/RecorderCredentials.swift" \
  "$repo_dir/modules/sarvathra-recorder/ios/Core/RecorderTransfer.swift" \
  "$repo_dir/modules/sarvathra-recorder/ios/Core/RecorderAudio.swift" \
  "$repo_dir/tests/recorder/RecorderTransferTests.swift" \
  -o "$test_dir/check-transfer"
"$test_dir/check-transfer" "$test_dir"
xcrun swiftc -module-cache-path "$test_dir/modules" \
  "$repo_dir/modules/sarvathra-recorder/ios/Core/RecorderTransfer.swift" \
  "$repo_dir/modules/sarvathra-recorder/ios/Core/RecorderLiveProbe.swift" \
  "$repo_dir/tests/recorder/RecorderLiveProbeTests.swift" \
  -o "$test_dir/check-live"
"$test_dir/check-live"
python3 - "$test_dir/processing.wav" <<'PY'
import struct
import sys
import wave

with wave.open(sys.argv[1], "wb") as audio:
    audio.setparams((1, 2, 16000, 0, "NONE", "not compressed"))
    audio.writeframes(b"".join(struct.pack("<h", (i % 2000) - 1000) for i in range(760280)))
PY
xcrun swiftc -module-cache-path "$test_dir/modules" \
  "$repo_dir/modules/sarvathra-recorder/ios/Core/ProcessingPCM.swift" \
  "$repo_dir/tests/recorder/ProcessingPCMTests.swift" \
  -o "$test_dir/check-pcm"
"$test_dir/check-pcm" "$test_dir/processing.wav"
xcrun swiftc -module-cache-path "$test_dir/modules" \
  "$repo_dir/modules/sarvathra-recorder/ios/Core/SkillCompletion.swift" \
  "$repo_dir/tests/recorder/SkillCompletionTests.swift" \
  -o "$test_dir/check-skills"
"$test_dir/check-skills"
