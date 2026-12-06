#!/bin/sh
set -eu
repo_dir=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
fixtures=$(mktemp -d "${TMPDIR:-/tmp}/sarvathra-android-fixtures.XXXXXX")
trap 'rm -r "$fixtures"' EXIT
openssl genrsa -out "$fixtures/rsa.pem" 2048 2>/dev/null
python3 "$repo_dir/tests/recorder/make_transfer_fixtures.py" "$fixtures"
SARVATHRA_ANDROID_FIXTURES="$fixtures" "$repo_dir/android/gradlew" -p "$repo_dir/android" :sarvathra-recorder:testReleaseUnitTest
