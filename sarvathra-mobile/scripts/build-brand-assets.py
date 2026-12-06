"""Prepare the transparent mark from fal's Recraft SVG export (no raster embedding)."""
import json
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

root = Path(__file__).resolve().parent.parent
svg = ET.parse(sys.argv[1]).getroot()
ET.register_namespace('', 'http://www.w3.org/2000/svg')
for element in list(svg):
    if element.attrib.get('d') == 'M 0 0 L 2048 0 L 2048 2048 L 0 2048 L 0 0 z':
        svg.remove(element)
# Replace raster tracing's color patches with a single continuous brand gradient.
for element in list(svg):
    if element.tag.endswith('defs'):
        svg.remove(element)
    elif element.tag.endswith('path'):
        element.set('fill', 'url(#brandGradient)')
ns = '{http://www.w3.org/2000/svg}'
defs = ET.Element(ns + 'defs')
gradient = ET.SubElement(defs, ns + 'linearGradient', {'id': 'brandGradient', 'x1':'450', 'y1':'350', 'x2':'1550', 'y2':'1700', 'gradientUnits':'userSpaceOnUse'})
for offset, color in [('0','#72C3F1'),('0.5','#95EDD8'),('1','#FEE7C9')]:
    ET.SubElement(gradient, ns + 'stop', {'offset':offset, 'stop-color':color})
svg.insert(0, defs)
svg.attrib = {'viewBox': '330 280 1390 1490', 'width': '256', 'height': '256', 'fill': 'none'}
xml = ET.tostring(svg, encoding='unicode')
assert '<image' not in xml and 'data:image' not in xml
(root / 'assets/images/sarvathra-mark.svg').write_text(xml + '\n')
(root / 'app/features/companion/brandMarkData.ts').write_text('// Generated from assets/images/sarvathra-mark.svg by scripts/build-brand-assets.py.\nexport const brandMarkSVG = ' + json.dumps(xml) + '\n')
