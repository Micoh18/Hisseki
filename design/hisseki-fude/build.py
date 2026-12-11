"""Build Hisseki Fude from the Fude/* glyph components exported from Figma.

Each component is a 151.2px-tall box; the kanji are 120px wide (1 em), so
1 em = 120px and the box is ascent 1000 + descent 260 units at UPM 1000,
with the baseline 120px from the top.
"""
import json, sys
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.t2CharStringPen import T2CharStringPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.boundsPen import BoundsPen
from fontTools.svgLib.path import parse_path
from fontTools.agl import toUnicode

UPM, EM_PX, BASELINE_PX = 1000, 120.0, 120.0
S = UPM / EM_PX
ASC, DESC = 1000, -260

data = json.load(open(sys.argv[1]))
out = sys.argv[2]

order = [".notdef", "space"]
advances = {".notdef": 500, "space": 280}
charstrings = {}
cmap = {0x20: "space", 0xA0: "space"}

# .notdef: empty box
p = T2CharStringPen(500, None)
for (x0, y0, x1, y1) in [(50, 0, 450, 700), (100, 50, 400, 650)]:
    pts = [(x0, y0), (x1, y0), (x1, y1), (x0, y1)]
    if x0 == 100: pts = pts[::-1]
    p.moveTo(pts[0]); [p.lineTo(q) for q in pts[1:]]; p.closePath()
charstrings[".notdef"] = p.getCharString()
charstrings["space"] = T2CharStringPen(280, None).getCharString()

for key, (name, w, vx, vy, paths) in sorted(data.items()):
    g = name.split("/", 1)[1]
    adv = round(w * S)
    pen = T2CharStringPen(adv, None)
    # px -> font units, flip y about the baseline
    tp = TransformPen(pen, (S, 0, 0, -S, vx * S, (BASELINE_PX - vy) * S))
    for wind, d in paths:
        if wind == "NONE":  # open hairline, not ink
            continue
        parse_path(d, tp)
    charstrings[g] = pen.getCharString()
    advances[g] = adv
    order.append(g)
    u = toUnicode(g)
    if not u or len(u) != 1:
        raise SystemExit(f"no unicode for {g}")
    cmap[ord(u)] = g

fb = FontBuilder(UPM, isTTF=False)
fb.setupGlyphOrder(order)
fb.setupCharacterMap(cmap)
fb.setupCFF("HissekiFude-Regular", {"FullName": "Hisseki Fude Regular"}, charstrings, {})
fb.setupHorizontalMetrics({g: (advances[g], 0) for g in order})
lsb = {}
gs = fb.font.getGlyphSet()
for g in order:
    bp = BoundsPen(gs); gs[g].draw(bp)
    lsb[g] = bp.bounds[0] if bp.bounds else 0
fb.setupHorizontalMetrics({g: (advances[g], round(lsb[g])) for g in order})
fb.setupHorizontalHeader(ascent=ASC, descent=DESC)
fb.setupNameTable({
    "familyName": "Hisseki Fude",
    "styleName": "Regular",
    "uniqueFontIdentifier": "HissekiFude-Regular-1.0",
    "fullName": "Hisseki Fude Regular",
    "psName": "HissekiFude-Regular",
    "version": "Version 1.000",
})
fb.setupOS2(version=4, sTypoAscender=ASC, sTypoDescender=DESC, sTypoLineGap=0,
            usWinAscent=1100, usWinDescent=320, fsSelection=0x40 | 0x80,
            sxHeight=round((BASELINE_PX - 54) * S), sCapHeight=round((BASELINE_PX - 26) * S),
            achVendID="HSKI")
fb.setupPost()
fb.save(out + ".otf")
fb.font.flavor = "woff2"
fb.font.save(out + ".woff2")
print(len(order), "glyphs;", len(cmap), "codepoints")
