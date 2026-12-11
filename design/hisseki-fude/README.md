# Hisseki Fude

Brush brand face from the Design System in Figma (page "01 · Brand & Design Tokens",
section "Tipografía de marca · Hisseki Fude"). 105 glyphs in Figma (Latin, Spanish, punctuation and 筆跡), 159 in the font.

- `glyphs.json`: the `Fude/*` glyph components exported from Figma (vector paths in px).
- `build.py`: builds the 105 Figma glyphs into an OTF (UPM 1000, 1 em = 120 px in Figma).
- `derive.py`: adds 54 glyphs composed only from existing Fude strokes (moved, scaled, rotated,
  mirrored): `+ = × < > ‹ › % ° $ @ # * _ | \ [ ] … • ~ ^ ´ ` ¨ ¸`, grave, circumflex, dieresis,
  cedilla and tilde vowels (`à â ä ç ã õ ÿ`…). Not in the Figma: review them there if the design changes.

```sh
python3 -m venv .venv && .venv/bin/pip install fonttools brotli
.venv/bin/python build.py glyphs.json /tmp/HissekiFude-Base
.venv/bin/python derive.py /tmp/HissekiFude-Base.otf fonts/HissekiFude-Regular
cp fonts/HissekiFude-Regular.woff2 ../../apps/web/src/app/fonts/
```

Use: headlines, hero and wordmark, from 32 px. Never in paragraphs or UI.
