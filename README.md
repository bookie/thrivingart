# Thriving Art — Pure 3D three.js Masterpiece Gallery

Interactive **100% pure three.js 3D synthesis** (zero photo or image textures) of the top three famous paintings from [HandmadePiece’s Top 100 Most Famous Paintings](https://www.handmadepiece.com/most-popular/top-100-most-famous-paintings.html):

1. **01 — Starry Night** (*Vincent van Gogh, 1889*, [`paintings/starryNight.js`](paintings/starryNight.js)) — Over 2,500 curved 3D impasto brushstrokes flowing along an analytical double sky vortex, extruded crescent moon, 11 glowing 3D stars, mountain ridges, 14 miniature gabled cottages with lit windows, church steeple, and a 3D twisting foreground cypress.
2. **02 — The Kiss** (*Gustav Klimt, 1907–1908*, [`paintings/theKiss.js`](paintings/theKiss.js)) — Sculpted porcelain lovers with ivy wreath wrapped in 24k metallic gold-leaf robes, 760+ bevelled 3D mosaic rectangles and circular floral medallions, 480 wildflower meadow blooms, golden vine tendrils, and drifting gold motes.
3. **03 — Girl with a Pearl Earring** (*Johannes Vermeer, c. 1665*, [`paintings/pearlEarring.js`](paintings/pearlEarring.js)) — Bust sculpted as signed-distance fields (blended anatomical primitives) and meshed at load time with a custom surface-nets polygonizer, with baked chiaroscuro + SDF ambient-occlusion vertex colours: round youthful face, 3D eyes with almond eyelids and lash lines gazing at the viewer, parted lips, ultramarine band and ochre crown turban, long hanging ochre cloth with blue lining, tilted white collar, olive-ochre jacket over a turned shoulder, and a silvery teardrop pearl (`LatheGeometry`).

## Inspection Modes

- **Gallery** — Balanced museum track lighting with full synthesized colors and PBR shaders.
- **Raking** — Low-angle side spotlight revealing brushstroke depth, mosaic bevels, and sculpted contours.
- **Sculpt** — Unpainted museum-plaster clay view exposing the pure 3D geometry.
- **Wireframe** — Live polygon wireframe view of every synthesized mesh.

## Local Development

All three.js ES modules are vendored under `vendor/` so no bundler or build step is required, and card thumbnails are rendered live on startup directly from WebGL.

```bash
python3 -m http.server 8080
```

## Hosting

Deployed via GitHub Pages on `main` (with `.nojekyll` and `CNAME` configured for `thrivingart.com`).
