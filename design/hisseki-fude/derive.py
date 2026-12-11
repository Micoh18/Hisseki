"""Extend Hisseki Fude with glyphs composed from its own brush strokes.

Reads the OTF that build.py makes, adds symbols and accented letters built by
moving, scaling, rotating and mirroring existing contours, and writes a new
OTF + WOFF2. Nothing here is drawn from scratch: every stroke is a Fude stroke.
"""
import math, sys
from fontTools.ttLib import TTFont
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.recordingPen import RecordingPen
from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.t2CharStringPen import T2CharStringPen
from fontTools.misc.transform import Transform, Identity

src, out = sys.argv[1], sys.argv[2]
base = TTFont(src)
gs = base.getGlyphSet()
cmap = dict(base.getBestCmap())
order = base.getGlyphOrder()
adv = {g: gs[g].width for g in order}


def rec(g):
    r = RecordingPen(); gs[g].draw(r); return r.value


def contours(g):
    cs, cur = [], []
    for op, a in rec(g):
        cur.append((op, a))
        if op in ("closePath", "endPath"):
            cs.append(cur); cur = []
    return cs


def bounds(ops):
    bp = BoundsPen(None)
    for op, a in ops: getattr(bp, op)(*a)
    return bp.bounds


def flat(cs):
    return [x for c in cs for x in c]


def xf(ops, t):
    r = RecordingPen(); tp = TransformPen(r, t)
    for op, a in ops: getattr(tp, op)(*a)
    return r.value


def place(ops, cx=None, cy=None, sx=1, sy=None, rot=0, mirror=False):
    """Scale/rotate/mirror ops about their own centre, then move the centre."""
    sy = sx if sy is None else sy
    x0, y0, x1, y1 = bounds(ops)
    ox, oy = (x0 + x1) / 2, (y0 + y1) / 2
    t = Identity.translate(ox if cx is None else cx, oy if cy is None else cy)
    t = t.rotate(math.radians(rot)).scale(-sx if mirror else sx, sy).translate(-ox, -oy)
    return xf(ops, t)


def split_top(g, n=1):
    """(base ops, top n contours) — the top ones are accents or dots."""
    cs = contours(g)
    cs_sorted = sorted(cs, key=lambda c: bounds(c)[1], reverse=True)
    top = cs_sorted[:n]
    return flat([c for c in cs if c not in top]), flat(top)


def centre_x(ops):
    x0, _, x1, _ = bounds(ops); return (x0 + x1) / 2


new = {}  # name -> (ops, advance, unicode)


def add(name, u, ops, width):
    new[name] = (ops, round(width), u)


H = flat(contours("hyphen")); E = flat(contours("endash"))
L = flat(contours("l")); SL = flat(contours("slash"))
MID = 330  # optical centre of operators, between baseline and x-height

# Operators and symbols
add("plus", 0x2B, place(H, 250, MID, 0.95) + place(H, 250, MID, 0.95, rot=90), 500)
add("equal", 0x3D, place(H, 250, MID + 95, 1, 0.8) + place(H, 250, MID - 95, 1, 0.8), 500)
add("multiply", 0xD7, place(H, 230, MID, 0.85, rot=45) + place(H, 230, MID, 0.85, rot=-45), 460)
chev_l = flat(contours("guillemotleft")[:1]); chev_r = flat(contours("guillemotright")[:1])
add("less", 0x3C, place(chev_l, 200, MID, 1.15), 400)
add("greater", 0x3E, place(chev_r, 200, MID, 1.15), 400)
add("guilsinglleft", 0x2039, place(chev_l, 140, 290), 280)
add("guilsinglright", 0x203A, place(chev_r, 140, 260), 280)
Z = flat(contours("zero"))
add("percent", 0x25, place(Z, 150, 610, 0.36) + place(SL, 330, 360, 0.75, 0.85) + place(Z, 510, 110, 0.36), 660)
add("degree", 0xB0, place(Z, 140, 660, 0.3), 280)
add("dollar", 0x24, rec("S") + place(L, 257, 370, 0.42, 1.18), adv["S"])
O = flat(contours("o")); A = flat(contours("a"))
C = flat(contours("C"))
add("at", 0x40, place(C, 370, 300, 1.0, 0.92) + place(A, 380, 285, 0.52), 720)
add("numbersign", 0x23, place(SL, 230, 360, 0.6, 0.85) + place(SL, 410, 360, 0.6, 0.85)
    + place(E, 320, 470, 0.95, 0.8) + place(E, 320, 250, 0.95, 0.8), 640)
add("asterisk", 0x2A, place(H, 200, 600, 0.55, 0.75, rot=90) + place(H, 200, 600, 0.55, 0.75, rot=30)
    + place(H, 200, 600, 0.55, 0.75, rot=-30), 400)
add("underscore", 0x5F, place(E, 281, -120), 562)
add("bar", 0x7C, place(L, 120, 360, 1, 1.15), 241)
add("backslash", 0x5C, place(SL, mirror=True), adv["slash"])
add("bracketleft", 0x5B, place(L, 120, 360, 0.8, 1.15) + place(H, 175, 805, 0.4, 0.7) + place(H, 175, -85, 0.4, 0.7), 290)
add("bracketright", 0x5D, place(L, 170, 360, 0.8, 1.15, mirror=True) + place(H, 115, 805, 0.4, 0.7) + place(H, 115, -85, 0.4, 0.7), 290)
P = flat(contours("period"))
add("ellipsis", 0x2026, place(P, 120) + place(P, 330) + place(P, 540), 660)
add("bullet", 0x2022, place(flat(contours("periodcentered")), 150, MID, 1.5), 300)
_, tilde = split_top("ntilde", 1)
add("asciitilde", 0x7E, place(tilde, 260, MID, 1.25), 520)

# Spacing accents (lowercase acute from á, dots from ü)
_, acute = split_top("aacute", 1)
_, dots = split_top("udieresis", 2)
grave = place(acute, mirror=True)
circ = place(acute, 0, 0, 0.7) + place(grave, 0, 0, 0.7)
# legs meet at the apex: shift halves apart so they form a ^
w_leg = bounds(place(acute, 0, 0, 0.7))[2] - bounds(place(acute, 0, 0, 0.7))[0]
circ = place(H, -52, 0, 0.42, 0.62, rot=48) + place(H, 52, 0, 0.42, 0.62, rot=-48)
acc_y = (bounds(acute)[1] + bounds(acute)[3]) / 2
add("acute", 0xB4, place(acute, 150), 300)
add("grave", 0x60, place(grave, 150), 300)
add("dieresis", 0xA8, place(dots, 160), 320)
add("asciicircum", 0x5E, place(circ, 220, acc_y - 60), 440)
add("cedilla", 0xB8, place(flat(contours("comma")), 140, -150, 0.8), 280)

# Accented letters
def regrave(acute_glyph, name, u):
    b, a = split_top(acute_glyph, 1)
    add(name, u, b + place(a, mirror=True), adv[acute_glyph])

for src_g, name, u in [("aacute", "agrave", 0xE0), ("eacute", "egrave", 0xE8), ("iacute", "igrave", 0xEC),
                       ("oacute", "ograve", 0xF2), ("uacute", "ugrave", 0xF9), ("Aacute", "Agrave", 0xC0),
                       ("Eacute", "Egrave", 0xC8), ("Iacute", "Igrave", 0xCC), ("Oacute", "Ograve", 0xD2),
                       ("Uacute", "Ugrave", 0xD9)]:
    regrave(src_g, name, u)

def circumflex(acute_glyph, name, u):
    b, a = split_top(acute_glyph, 1)
    ay = (bounds(a)[1] + bounds(a)[3]) / 2
    add(name, u, b + place(circ, centre_x(b), ay), adv[acute_glyph])

for src_g, name, u in [("aacute", "acircumflex", 0xE2), ("eacute", "ecircumflex", 0xEA),
                       ("iacute", "icircumflex", 0xEE), ("oacute", "ocircumflex", 0xF4),
                       ("uacute", "ucircumflex", 0xFB)]:
    circumflex(src_g, name, u)

def dieresis(base_g, name, u, dot_src="udieresis", scale=1.0):
    _, d = split_top(dot_src, 2)
    b = rec(base_g)
    dy = (bounds(d)[1] + bounds(d)[3]) / 2
    add(name, u, b + place(d, centre_x(b), dy, scale), adv[base_g])

dieresis("a", "adieresis", 0xE4); dieresis("e", "edieresis", 0xEB); dieresis("o", "odieresis", 0xF6)
dieresis("dotlessi", "idieresis", 0xEF, scale=0.85); dieresis("y", "ydieresis", 0xFF)
dieresis("A", "Adieresis", 0xC4, "Udieresis"); dieresis("E", "Edieresis", 0xCB, "Udieresis")
dieresis("O", "Odieresis", 0xD6, "Udieresis"); dieresis("I", "Idieresis", 0xCF, "Udieresis")

ced = flat(contours("comma"))
add("ccedilla", 0xE7, rec("c") + place(ced, centre_x(rec("c")), -150, 0.75), adv["c"])
add("Ccedilla", 0xC7, rec("C") + place(ced, centre_x(rec("C")), -150, 0.8), adv["C"])
_, ntl = split_top("ntilde", 1)
add("atilde", 0xE3, rec("a") + place(ntl, centre_x(rec("a"))), adv["a"])
add("otilde", 0xF5, rec("o") + place(ntl, centre_x(rec("o"))), adv["o"])

# Rebuild
glyph_order = order + list(new)
charstrings, lsb, widths = {}, {}, {}
for g in glyph_order:
    ops, w = (rec(g), adv[g]) if g in adv else new[g][:2]
    pen = T2CharStringPen(w, None)
    for op, a in ops: getattr(pen, op)(*a)
    charstrings[g] = pen.getCharString()
    b = bounds(ops) if ops else None
    lsb[g] = round(b[0]) if b else 0
    widths[g] = w
for g, (_, _, u) in new.items():
    cmap[u] = g

os2, hhea, name = base["OS/2"], base["hhea"], base["name"]
fb = FontBuilder(base["head"].unitsPerEm, isTTF=False)
fb.setupGlyphOrder(glyph_order)
fb.setupCharacterMap(cmap)
fb.setupCFF("HissekiFude-Regular", {"FullName": "Hisseki Fude Regular"}, charstrings, {})
fb.setupHorizontalMetrics({g: (widths[g], lsb[g]) for g in glyph_order})
fb.setupHorizontalHeader(ascent=hhea.ascent, descent=hhea.descent)
fb.setupNameTable({n: name.getDebugName(i) for n, i in [("familyName", 1), ("styleName", 2),
                   ("uniqueFontIdentifier", 3), ("fullName", 4), ("version", 5), ("psName", 6)]})
fb.setupOS2(version=4, sTypoAscender=os2.sTypoAscender, sTypoDescender=os2.sTypoDescender, sTypoLineGap=0,
            usWinAscent=os2.usWinAscent, usWinDescent=os2.usWinDescent, fsSelection=os2.fsSelection,
            sxHeight=os2.sxHeight, sCapHeight=os2.sCapHeight, achVendID=os2.achVendID)
fb.setupPost()
fb.save(out + ".otf")
fb.font.flavor = "woff2"; fb.font.save(out + ".woff2")
print(len(glyph_order), "glyphs;", len(new), "new:", " ".join(chr(v[2]) for v in new.values()))
