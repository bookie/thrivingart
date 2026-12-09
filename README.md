# Thriving Art — 3D Masterpiece Gallery

Interactive three.js 3D reconstructions of the top three famous paintings from [HandmadePiece’s Top 100 Most Famous Paintings](https://www.handmadepiece.com/most-popular/top-100-most-famous-paintings.html):

1. **01 — Starry Night** (*Vincent van Gogh, 1889*) — Displaced oil impasto relief with ~550 curved 3D brush ribbons along the swirling sky vortex, twinkling star and moon halos, and a sculpted foreground cypress.
2. **02 — The Kiss** (*Gustav Klimt, 1907–1908*) — PBR 24k gold-leaf robes (masked cleanly off skin and meadow), ~360 bevelled 3D metallic mosaic tiles, 3D wildflower buds, and drifting gold dust.
3. **03 — Girl with a Pearl Earring** (*Johannes Vermeer, c. 1665*) — Smooth chiaroscuro bas-relief portrait with Dutch oil varnish and a sculpted iridescent 3D baroque teardrop pearl (`LatheGeometry`).

## Inspection Controls

- **Gallery** — Balanced museum track lighting with full color, PBR materials, and gentle motion.
- **Raking Light** — Low-angle conservation side light revealing impasto ridges, gold mosaic bevels, and canvas relief.
- **3D Sculpt** — Unpainted museum-plaster view exposing the underlying 3D geometry.
- **Orbit / Zoom / Prev & Next** — Drag to orbit, use `+` / `−` / Reset buttons (page scroll is preserved), or switch pieces with the arrows or collection cards.

## Local Development

All three.js ES modules are vendored under `vendor/` so no bundler or build step is required.

```bash
python3 -m http.server 8080
```

To regenerate the PBR depth, normal, roughness, and gold-leaf metalness maps under `assets/` (requires Python 3 + Pillow):

```bash
python3 scripts/build_maps.py
```

## Hosting

Deployed via GitHub Pages on `main` (with `.nojekyll` and `CNAME` configured for `thrivingart.com`).
