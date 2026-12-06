#!/usr/bin/env python3
"""Print an XAPK inventory without extracting or executing its contents."""

import argparse
import hashlib
import io
import json
from pathlib import Path
import zipfile


def inspect(path):
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(chunk)
    with zipfile.ZipFile(path) as archive:
        bad_entry = archive.testzip()
        if bad_entry:
            raise ValueError(f"Archive CRC failed: {bad_entry}")
        manifest = json.loads(archive.read("manifest.json"))
        packages = []
        for name in archive.namelist():
            if not name.endswith(".apk"):
                continue
            with zipfile.ZipFile(io.BytesIO(archive.read(name))) as apk:
                bad_entry = apk.testzip()
                if bad_entry:
                    raise ValueError(f"APK CRC failed: {name}: {bad_entry}")
                entries = apk.infolist()
                packages.append({
                    "name": name,
                    "entries": len(entries),
                    "dex_files": [e.filename for e in entries if e.filename.endswith(".dex")],
                    "native_libraries": [
                        {"path": e.filename, "bytes": e.file_size}
                        for e in entries if e.filename.startswith("lib/")
                    ],
                    "assets": [e.filename for e in entries if e.filename.startswith("assets/")],
                })
    return {
        "file": path.name,
        "bytes": path.stat().st_size,
        "sha256": digest.hexdigest(),
        "archive_and_apk_crc_checks": "passed",
        "manifest": manifest,
        "packages": packages,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("xapk", type=Path)
    args = parser.parse_args()
    try:
        result = inspect(args.xapk)
    except (OSError, ValueError, KeyError, zipfile.BadZipFile) as error:
        parser.exit(1, f"Inspection failed: {error}\n")
    print(json.dumps(result, indent=2))


if __name__ == "__main__":
    main()
