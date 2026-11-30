"""Regenerate the locally hosted Material Symbols subset.

Requires fonttools and brotli. Source font: npm package material-symbols.
"""
from pathlib import Path
import json
import re

from fontTools import subset
from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "node_modules/material-symbols/material-symbols-rounded.woff2"
FONT_OUT = ROOT / "public/material-symbols-subset.woff2"
MAP_OUT = ROOT / "icons.js"
NAMES = set()
NAMES.update(('picture_as_pdf', 'verified_user', 'conversion_path', 'space_dashboard', 'shield_lock'))
for path in (ROOT / "index.html", ROOT / "app.html"):
    NAMES.update(name for name in re.findall(r'<span class="material-symbols-rounded">([^<]+)</span>', path.read_text(encoding="utf-8")) if not name.startswith('&#x'))
catalog = (ROOT / "catalog.js").read_text(encoding="utf-8")
NAMES.update(re.findall(r"'([^']+)','#[0-9A-Fa-f]{6}'\]", catalog))

font = TTFont(SOURCE)
reverse = {glyph: code for code, glyph in font.getBestCmap().items()}
missing = NAMES - reverse.keys()
if missing:
    raise ValueError(f"Missing icons: {sorted(missing)}")
mapping = {name: chr(reverse[name]) for name in sorted(NAMES)}

options = subset.Options()
options.layout_features = []
options.layout_closure = False
subsetter = subset.Subsetter(options=options)
subsetter.populate(unicodes=[ord(char) for char in mapping.values()])
subsetter.subset(font)
font.flavor = "woff2"
FONT_OUT.parent.mkdir(exist_ok=True)
font.save(FONT_OUT)

MAP_OUT.write_text("export const icon = name => (" + json.dumps(mapping, ensure_ascii=False, separators=(",", ":")) + ")[name] || '';\n", encoding="utf-8")
for path in (ROOT / "index.html", ROOT / "app.html"):
    html = path.read_text(encoding="utf-8")
    html = re.sub(r'(<span class="material-symbols-rounded">)([^<]+)(</span>)', lambda m: m.group(1) + "&#x%X;" % reverse[m.group(2)] + m.group(3) if m.group(2) in reverse else m.group(0), html)
    path.write_text(html, encoding="utf-8")
print(f"Wrote {len(mapping)} icons to {FONT_OUT} ({FONT_OUT.stat().st_size} bytes)")
