# Hall Family Genealogy Explorer

Public static site for **family.justinhall.dev** — an interactive explorer for the Hall, Hatfield, Chaney, and Sparks families.

## Stack

- Vite + React + TypeScript (strict)
- Hash routing for GitHub Pages
- Leaflet (CartoDB Positron) for Places
- Checked-in JSON under `data/`, validated by `scripts/validate-data.mjs`

## Scripts

```bash
npm install
npm run validate          # schema + privacy checks
npm run typecheck
npm run build             # validate → GEDCOM → typecheck → vite build → dist privacy scan
npm run preview
npm run verify            # Playwright against dist/ (desktop 1440×900 + mobile 390×844)
```

## Privacy

Living people show **birth year only** everywhere (UI, search, print, GEDCOM). Do not add street addresses, contact details, or private file links to `data/`.
