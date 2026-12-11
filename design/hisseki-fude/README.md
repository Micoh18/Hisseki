# Hisseki Fude

Brush brand face from the Design System in Figma (page "01 · Brand & Design Tokens",
section "Tipografía de marca · Hisseki Fude"). 105 glyphs: Latin, Spanish, punctuation and 筆跡.

- `glyphs.json`: the `Fude/*` glyph components exported from Figma (vector paths in px).
- `build.py`: builds `fonts/HissekiFude-Regular.otf` and `.woff2` (UPM 1000, 1 em = 120 px in Figma).

```sh
python3 -m venv .venv && .venv/bin/pip install fonttools brotli
.venv/bin/python build.py glyphs.json fonts/HissekiFude-Regular
cp fonts/HissekiFude-Regular.woff2 ../../apps/web/src/app/fonts/
```

Use: headlines, hero and wordmark, from 32 px. Never in paragraphs or UI.
