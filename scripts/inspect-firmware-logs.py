#!/usr/bin/env python3
"""Read Plaud's current-process logs; emit only firmware metadata, never raw logs.

Usage: python3 scripts/inspect-firmware-logs.py [adb device serial]
Does not clear logs, restart apps, download files, or modify the phone.
"""

import json
import re
import subprocess
import sys
from urllib.parse import urlsplit, urlunsplit


def extract_metadata(logs):
    urls, checksums, versions, models = set(), set(), set(), set()
    query_removed = False
    for line in logs.splitlines():
        if not re.search(r"firmware|checkFirmwareVersion|downloadFirmware|bin_md5", line, re.I):
            continue
        for raw in re.findall(r'https://[^\s<>"\x27]+', line):
            try:
                url = urlsplit(raw.rstrip(",);]}"))
                if url.username or url.password or not url.hostname:
                    continue
                if not url.path.lower().endswith(".bin"):
                    continue
                query_removed |= bool(url.query or url.fragment)
                urls.add(urlunsplit((url.scheme, url.netloc, url.path, "", "")))
            except ValueError:
                continue
        checksums.update(re.findall(r"\b([a-fA-F0-9]{32})\.bin\b", line))
        versions.update(re.findall(r"\bwholeVersion=([A-Za-z0-9._-]{1,40})\b", line))
        models.update(re.findall(r"\bmodel=(\d{3})\b", line))
    return {
        "firmware_urls_without_query": sorted(urls),
        "url_query_or_fragment_removed": query_removed,
        "cached_bin_md5_names": sorted(checksums),
        "whole_versions": sorted(versions),
        "models": sorted(models),
    }


def main():
    if len(sys.argv) > 2:
        raise SystemExit("Usage: inspect-firmware-logs.py [adb device serial]")
    adb = ["adb"] + (["-s", sys.argv[1]] if len(sys.argv) == 2 else [])

    def run(*args):
        return subprocess.run(adb + list(args), capture_output=True, text=True, timeout=45)

    try:
        state = run("get-state")
        if state.returncode or state.stdout.strip() != "device":
            raise SystemExit("No authorized ADB device is available. Check adb devices.")
        pid_result = run("shell", "pidof", "ai.plaud.android.plaud")
        pids = pid_result.stdout.split()
        if not pids or any(not pid.isdecimal() for pid in pids):
            raise SystemExit("Plaud is not running. Open the app and run this check again.")
        reports = []
        for pid in pids:
            result = run("logcat", "-d", "-v", "brief", "--pid=" + pid)
            if result.returncode:
                raise SystemExit("ADB could not read the app logs. No raw logs were saved.")
            reports.append(extract_metadata(result.stdout))
        print(json.dumps({"process_reports": reports, "note":
            "Only current-process logs were checked. Empty results do not prove absence "
            "of a downloaded image. URL queries/fragments are removed; signed URLs may "
            "therefore be incomplete. No raw logs were saved."}, indent=2))
    except FileNotFoundError:
        raise SystemExit("adb is not installed or is not on PATH.")
    except subprocess.TimeoutExpired:
        raise SystemExit("ADB timed out. No raw logs were saved.")


if __name__ == "__main__":
    main()
