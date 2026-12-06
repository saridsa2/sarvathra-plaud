#!/bin/sh
# Read-only Android firmware-cache inventory. No downloads or device changes.
# Usage: sh scripts/inspect-firmware-cache.sh [adb device serial]
set -eu

command -v adb >/dev/null 2>&1 || {
    echo 'adb is not installed or is not on PATH.' >&2
    exit 1
}

if [ "$#" -gt 1 ]; then
    echo "Usage: $0 [adb device serial]" >&2
    exit 1
fi

if [ "$#" -eq 1 ]; then
    set -- -s "$1"
fi

adb "$@" get-state >/dev/null

echo 'Plaud package location:'
adb "$@" shell pm path ai.plaud.android.plaud

echo 'External Plaud storage and Downloads: firmware filename candidates only'
adb "$@" shell "find /sdcard/Android/data/ai.plaud.android.plaud /sdcard/Download -type f -name '*.bin'" || true

echo 'Private cache: accessible only if this app permits run-as'
adb "$@" shell "run-as ai.plaud.android.plaud find cache -type f -name '*.bin'" || true

echo 'Inspection finished. Permission errors mean inaccessible, not empty.'
