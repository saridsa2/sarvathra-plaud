#!/usr/bin/env python3
"""Generate ignored icon subsets from a developer's licensed Font Awesome SVGs."""
import argparse
import json
from pathlib import Path
import xml.etree.ElementTree as ET


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--svg-root", type=Path, required=True,
                        help="Licensed package's svgs folder containing regular/ and solid/")
    args = parser.parse_args()
    root = Path(__file__).resolve().parents[1]
    manifest = json.loads((root / "scripts/icon-manifest.json").read_text())
    outputs = {}
    for destination, spec in manifest.items():
        icons = {}
        for name, icon in spec["icons"].items():
            source = args.svg_root / icon["style"] / (icon["name"] + ".svg")
            if not source.is_file():
                parser.error(f"Missing licensed SVG: {source}")
            svg = ET.parse(source).getroot()
            viewbox = [float(v) for v in svg.attrib["viewBox"].split()]
            paths = [p.attrib["d"] for p in svg.iter()
                     if p.tag.rsplit("}", 1)[-1] == "path" and "d" in p.attrib]
            if len(viewbox) != 4 or viewbox[:2] != [0, 0] or not paths:
                parser.error(f"Unsupported SVG: {source}")
            icons[name] = {"width": int(viewbox[2]), "height": int(viewbox[3]), "paths": paths}
        payload = json.dumps(icons, separators=(",", ":"))
        if spec["global"]:
            payload = ("// Licensed local assets. Do not commit or redistribute.\n"
                       + f'window.{spec["global"]}={payload};')
        outputs[root / destination] = payload + "\n"
    # Validate the entire input set before writing any generated files.
    for path, content in outputs.items():
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(content)
    print(f"Generated {len(outputs)} ignored icon subsets. Your license still applies.")


if __name__ == "__main__":
    main()
