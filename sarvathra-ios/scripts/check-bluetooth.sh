#!/bin/sh
set -eu
repo_dir=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
test_dir=$(mktemp -d /private/tmp/sarvathra-ble-check.XXXXXX)
trap 'rm -rf "$test_dir"' EXIT
xcrun swiftc -module-cache-path "$test_dir/modules" \
  "$repo_dir/Sarvathra/Bluetooth/RecorderProtocol.swift" \
  "$repo_dir/Tests/RecorderProtocolTests.swift" \
  -o "$test_dir/check"
"$test_dir/check"
xcrun swiftc -module-cache-path "$test_dir/modules" \
  "$repo_dir/Sarvathra/Bluetooth/RecorderProtocol.swift" \
  "$repo_dir/Sarvathra/Bluetooth/RecorderCredentials.swift" \
  "$repo_dir/Sarvathra/Bluetooth/Protocol20Authentication.swift" \
  "$repo_dir/Tests/Protocol20AuthenticationTests.swift" \
  -o "$test_dir/check-auth"
openssl genrsa -out "$test_dir/rsa.pem" 2048 2>/dev/null
openssl genrsa -out "$test_dir/other.pem" 2048 2>/dev/null
"$test_dir/check-auth" "$test_dir"
python3 "$repo_dir/Tests/make_transfer_fixtures.py" "$test_dir"
xcrun swiftc -O -module-cache-path "$test_dir/modules" \
  "$repo_dir/Sarvathra/Bluetooth/RecorderCredentials.swift" \
  "$repo_dir/Sarvathra/Bluetooth/RecorderTransfer.swift" \
  "$repo_dir/Sarvathra/Bluetooth/RecorderAudio.swift" \
  "$repo_dir/Tests/RecorderTransferTests.swift" \
  -o "$test_dir/check-transfer"
"$test_dir/check-transfer" "$test_dir"
xcrun swiftc -module-cache-path "$test_dir/modules" \
  "$repo_dir/Sarvathra/Bluetooth/RecorderTransfer.swift" \
  "$repo_dir/Sarvathra/Bluetooth/RecorderLiveProbe.swift" \
  "$repo_dir/Tests/RecorderLiveProbeTests.swift" \
  -o "$test_dir/check-live"
"$test_dir/check-live"
