# Thriving Art

Thriving Art — interactive 3D sculpture website built with [three.js](https://threejs.org/).

## Features

- Interactive 3D stage with orbit drag rotation and three PBR finishes (`Terracotta`, `Gilded`, `Porcelain`).
- Three generative sculptures (`Bloom`, `Orbit`, `Lattice`) rendered live in the browser.
- Vendored ES modules under `vendor/` so the site works as plain static files without a build step.

## Local Preview

Serve the repository root with any static HTTP server:

```bash
python3 -m http.server 8080
```

Then open `http://localhost:8080`.

## GitHub Pages & Custom Domain

This repository is ready for static hosting on GitHub Pages (with `.nojekyll`).

To later point `thrivingart.com` / `www.thrivingart.com` to GitHub Pages, configure your DNS records and set the custom domain in GitHub repository **Settings → Pages**.
