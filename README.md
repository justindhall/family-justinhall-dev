# Hall Family Genealogy Explorer

Public static site for **family.justinhall.dev** — an interactive explorer for the Hall, Hatfield, Chaney, and Sparks families.

## Stack

- Vite + React + TypeScript (strict)
- Hash routing for GitHub Pages
- Leaflet (OpenStreetMap) for Places
- Checked-in JSON under `data/`, validated by `scripts/validate-data.mjs`
- Documents Archive metadata in `data/documents.json` and `data/transcripts/`; scans live on the orphan `docs-media` branch and are staged into `dist/docs/` at deploy

## Scripts

```bash
npm install
npm run validate          # schema + privacy checks
node scripts/validate-data.mjs data --docs .docs-media
node scripts/build-docs-index.mjs
npm run typecheck
npm run build             # media-free: validate → GEDCOM → typecheck → vite build (no scans required)
npm run stage-docs        # sha256-verify docs-media and stage indexes + scans into dist/docs
npm run build:pages       # npm run build + stage-docs + dist privacy scan (needed for preview/verify)
npm run preview           # serve dist/; run build:pages first so Documents Archive files exist
npm run verify            # Playwright against dist/ after build:pages (desktop 1440×900 + mobile 390×844)
```

## Privacy

Living people show **birth year only** everywhere (UI, search, print, GEDCOM). Do not add street addresses, contact details, or private file links to `data/`.
