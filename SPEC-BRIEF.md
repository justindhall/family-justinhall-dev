# family.justinhall.dev: Engineering & Design Brief (v1)

Public-safe build brief for the static family-tree site at **family.justinhall.dev**. It distills the product requirements, data model, and design system into one document a build agent can implement from. Where this brief is silent, keep the behavior described here consistent across views.

---

## 1. Product summary

A public, interactive family-history site for the Hall family. Visitors explore the tree, open any person, follow the family's movement across places and time, and read a short sourced family history. Living relatives are shown by name. Only tree facts appear: names, relationships, dates, and places at town, county, or state level.

Content keeps growing as family members send new details. Adding a person, story, source, or confidence change is a small edit to the JSON data, not a code change.

## 2. Scope

### In v1
- Static site on **GitHub Pages** with **Cloudflare DNS** for `family.justinhall.dev`.
- Every page includes `<meta name="robots" content="noindex, nofollow">`.
- Hash routing, so deep links work on GitHub Pages without server rewrites.
- Checked-in JSON data, validated at build time (schema, referential integrity, evidence, privacy).
- Views: **Tree**, **Person Profile Drawer**, **Timeline**, **Places** (with migration arcs), **Summary** (with the printable **Family Gazette**), **Open Questions**.
- One-click **Export GEDCOM (.ged)** download.
- Global search (⌘K / Ctrl+K / tap).
- Desktop and mobile layouts.

### Out of v1 (v2 candidates)
- In-app editing, login, CMS, or a submission form.
- Site-wide Artifacts view and manuscript transcription (the per-person `media` slot is supported, see §11).
- Photo gallery. v1 shows initials avatars unless cleared photos are supplied.
- GEDCOM import.
- Other branches of the family not in the dataset.
- DNA or ethnicity views.

## 3. Data

### 3.1 Files (`data/`)
| File | Shape |
|---|---|
| `people.json` | `Person[]` |
| `unions.json` | `Union[]` (marriages and partnerships; children attach here) |
| `events.json` | `LifeEvent[]` |
| `places.json` | `Place[]` |
| `sources.json` | `Source[]` |
| `stories.json` | `Story[]` |
| `chapters.json` | `Chapter[]` (Summary view) |
| `openQuestions.json` | `OpenQuestion[]` (public questions only) |
| `meta.json` | `{ rootPersonId, lineages, lastUpdated }` |

- IDs are stable lowercase hyphenated slugs matching `^[a-z0-9-]+$`. Never reuse or rename an ID.
- Dates are ISO partials (`"1932"`, `"1932-01"`, `"1932-01-30"`) or `FuzzyDate` objects. Never free text.

### 3.2 Types
```ts
export type Confidence = "verified" | "probable";

export type FuzzyDate =
  | string
  | { year: number; month?: number; day?: number; qualifier?: "about" | "before" | "after"; endYear?: number };

export type LineageId = "hall" | "hatfield" | "chaney" | "sparks" | "root";

export interface Citation { sourceId: string; locator?: string; note?: string }

export interface Person {
  id: string;
  names: {
    given: string;
    surname: string;            // surname at birth; may be "" only when display is set (spouse known by first name only)
    marriedSurnames?: string[];
    middle?: string;
    nickname?: string;
    suffix?: string;
    display?: string;
  };
  sex?: "male" | "female" | "unknown";
  living: boolean;              // true => no death or burial, birth year only
  birth?: { date?: FuzzyDate; placeId?: string; citations?: Citation[]; confidence?: Confidence };
  death?: { date?: FuzzyDate; placeId?: string; citations?: Citation[]; confidence?: Confidence };
  burial?: { placeId: string; citations?: Citation[] };
  parentIds?: string[];         // max 2
  linkConfidence: Confidence;
  disputed?: boolean;
  lineage: LineageId;
  generation?: number;          // 0 = root; compute at build if omitted
  occupation?: string[];
  military?: MilitaryService[];
  storyIds?: string[];
  photoUrl?: string;
  media?: MediaItem[];
  externalIds?: { findagrave?: string; wikitree?: string; familysearch?: string };
  notes?: ResearchNote[];
  openQuestionIds?: string[];
}

export interface MediaItem {
  id: string;
  kind: "photo" | "video" | "audio" | "document";
  title: string;
  url: string;                  // public, cleared https URL or static asset only
  caption?: string;
  date?: FuzzyDate;
  sourceId?: string;
}

export interface MilitaryService {
  conflict: "civil-war" | "spanish-american-war" | "wwi" | "wwii" | "korea" | "vietnam" | "other";
  side?: "union" | "confederate" | "us";
  unit?: string;
  rank?: string;
  enlisted?: FuzzyDate;
  status: Confidence | "disputed";
  citations: Citation[];
}

export interface ResearchNote { text: string; citations?: Citation[] }

export interface Union {
  id: string;
  partnerIds: [string] | [string, string];   // one entry when the other partner is unknown
  type?: "marriage" | "partnership" | "unknown";
  start?: { date?: FuzzyDate; placeId?: string; citations?: Citation[] };
  end?: { date?: FuzzyDate; reason?: "death" | "divorce" | "separation" | "unknown" };
  children?: { personId: string; relation?: "biological" | "adopted" | "step"; confidence: Confidence; citations?: Citation[] }[];
  order?: number;
  confidence: Confidence;
  disputed?: boolean;
  citations?: Citation[];
}

export type EventType = "birth" | "baptism" | "marriage" | "residence" | "migration" | "occupation"
  | "military" | "census" | "death" | "burial" | "other";

export interface LifeEvent {
  id: string;
  type: EventType;
  personIds: string[];
  date?: FuzzyDate;
  placeId?: string;
  fromPlaceId?: string;         // migration
  toPlaceId?: string;           // migration
  title: string;
  description?: string;
  highlight?: boolean;          // true = Key Story on the Timeline
  confidence: Confidence;
  citations?: Citation[];
}

export interface Place {
  id: string;
  name: string;
  county?: string;
  state?: string;
  country?: string;
  kind: "town" | "county" | "state" | "cemetery" | "region" | "country";
  lat: number;                  // town/county centroid
  lng: number;
  historicalNote?: string;
}

export type SourceType = "obituary" | "death-notice" | "census" | "vital-record" | "marriage-record"
  | "draft-card" | "military-record" | "court-record" | "will" | "findagrave"
  | "compiled-genealogy" | "user-tree" | "family-source" | "reference";

export interface Source {
  id: string;
  title: string;
  type: SourceType;
  url?: string;                 // public URL only; some sources are cited by publication and date with no URL
  publisher?: string;
  date?: string;
  visibility: "public" | "private";
  informant?: { name: string; date: string };
  notes?: string;
}

export interface Story {
  id: string;
  title: string;
  body: string;                 // Markdown; inline citations as [@source-id]
  personIds: string[];
  placeIds?: string[];
  confidence: Confidence;
  citations?: Citation[];
}

export interface Chapter { id: string; order: number; title: string; body: string; personIds?: string[] }

export interface OpenQuestion {
  id: string;
  question: string;
  askedOf: ("sherry" | "justin" | "records")[];
  personIds: string[];
  priority?: number;
  status: "open" | "partly-answered" | "answered";
  answer?: string;
  answerCitations?: Citation[];
  origin: string;
}
```

### 3.3 Derived relationships
- **Ancestors:** walk `parentIds` upward from the root. The fan and pedigree charts use only ancestors.
- **Spouses, children, siblings, half-siblings, step-siblings:** derived from `unions.json`. Half-siblings share exactly one parent. Step-siblings share none but are joined through a parent's union. A child listed in a union whose other partner is unknown is still a child of the known partner.
- `parentIds` must agree with the unions that list the person as a child.
- **Relationship to the root** ("Maternal great-grandfather") is computed from the path, never stored. The root's own line reads "Root of this tree".
- **Twins** are recorded in notes ("Twin brother of …"). Show a "Twin brother" label with a small paired-rings icon on each twin's sibling row in the other's Family tab.

### 3.4 Confidence
- Badges: **Verified** and **Probable** only, from `linkConfidence`. `disputed: true` adds a **Disputed** marker.
- "Compiled genealogy" and "Family source" are source-type labels on source cards, not badges.
- Probable claims in prose are worded "likely" or "probably".
- Family-supplied information defaults to Probable unless a record agrees.

### 3.5 Living relatives
- Living people show **birth year only**, everywhere: drawer, tree slices and tooltips, search results, Family rows, Timeline, Summary, print, page titles and meta, search index, and the GEDCOM export. Format: "b. 1934 · Living". Deceased people keep full dates when known.
- Format all dates through one helper that takes `living`.
- `living` is set explicitly on every person. Living status gates the year-only rule.

## 4. Visual system

### 4.1 Direction
Warm printed family book meets a quiet museum exhibit. Cream canvas, white raised surfaces, near-black warm ink, muted earthy lineage colors. Serif for names, years, and reading; sans for controls, badges, and tabular data. Chrome floats over a full-bleed canvas. Copy is plain and friendly ("Help fill in the gaps", "Still a question"). Never show "error", "null", or "N/A"; unknown is written "Unknown".

### 4.2 Color tokens
| Token | Value | Use |
|---|---|---|
| `--canvas` | `#F9F7F2` | Page and chart background |
| `--canvas-sunk` | `#F2EFE8` | Grouped lists, Notes blocks, callouts |
| `--surface` | `#FFFFFF` | Pills, drawers, cards, sheets |
| `--surface-hover` | `#F6F3EC` | Row hover |
| `--ink` | `#1F1D1A` | Primary text, active nav label |
| `--ink-2` | `#5B564E` | Secondary text, dates |
| `--ink-3` | `#8A847A` | Tertiary, placeholders (never body text) |
| `--line` | `#E6E1D6` | Hairlines, card borders |
| `--line-strong` | `#CFC8BA` | Input borders, strong separators |
| `--tooltip-bg` | `#1F1D1A` | Hover pill tooltip, white text |
| `--focus` | `#2F5D8A` | Focus ring, 2 px, 2 px offset |
| `--link` | `#3E5C3A` | Inline links, underlined |

**Lineage palette**

| `lineage` | Legend label | Fill | Tint (hover) | Label text |
|---|---|---|---|---|
| `hall` | Hall (incl. Mullins) | `#E9DFC9` tan | `#DCCFB2` | `#3E3322` |
| `hatfield` | Hatfield (incl. Foster) | `#EAD6D0` dusty rose | `#DDC2BA` | `#4A2F2A` |
| `chaney` | Chaney (incl. Syck, McClanahan, Raines, Smith/Slone) | `#DCE3D3` sage | `#CBD6BF` | `#2E3A28` |
| `sparks` | Sparks (incl. Cordle, Brown, Duggins, Langford, Christian, Whitt, Hankins) | `#D6E0E6` slate blue | `#C3D2DB` | `#26353D` |
| `root` | Justin | `#FFFFFF` | `#F6F3EC` | `#1F1D1A` |

- Sub-branches keep their grandparent lineage color. Each generation ring is 4% lighter than the one inside it (mix 4% `--canvas`), capped at generation 8.
- Unknown parent slots: transparent fill, 1 px dashed `--line-strong` outline, "Unknown" in `--ink-3`.

**Confidence tokens** (shape and label carry meaning; color is secondary)

| State | Pill background | Pill text/icon | Icon | Slice treatment |
|---|---|---|---|---|
| `verified` | `#E3EBDD` | `#2F4A2C` | filled check-in-circle, 12 px | solid slice, solid 1 px white separators |
| `probable` | `#F3E8D2` | `#6B4E1E` | half-filled circle, 12 px | fill lightened 35% toward canvas, outer arc dashed 3/3 |
| `disputed: true` | `#F1DDD6` | `#7A3326` | small flag, 12 px | 6 px filled triangle notch on the inner arc; "Disputed" in tooltip |

**Map:** land `#F4F1EA`, water `#E3EAEC`, borders `#D9D3C6`, cluster badge `#2B2A27` with white numeral, single-place dot `#2B2A27` 8 px.

### 4.3 Typography
- Editorial serif: **Source Serif 4** (variable, optical sizing), fallback Georgia, "Times New Roman", serif.
- UI sans: **Inter** (variable), fallback system-ui, -apple-system, "Segoe UI", sans-serif.
- Self-host both as woff2, `font-display: swap`.

| Style | Font | Size/line height | Weight | Use |
|---|---|---|---|---|
| Display | Serif | 48/54 desktop, 34/40 mobile | 400 | Summary and reading-view titles |
| H1 | Serif | 32/38 | 500 | Chapter titles; drawer name 28/34 |
| H2 | Serif | 24/30 | 500 | Section heads |
| Year | Serif | 40/44 desktop, 28/32 mobile | 300 | Timeline left column |
| Body (reading) | Serif | 18/30 | 400 | Summary, story bio, story cards |
| Body (UI) | Sans | 15/22 | 400 | Lists, tabular parts |
| Label | Sans | 13/18 | 500 | Buttons, nav, tabs |
| Caption | Sans | 12/16 | 500 | Badges, slice years, legend |
| Chart label | Serif | scales with slice | 400 | Names on fan slices |

- `font-variant-numeric: tabular-nums` for dates and zoom %.
- Deceased full dates display as "Mar 12, 1934". Partial dates as "1904", "about 1911", "before 1950", "after 1940" (with `endYear`: "after 1940, before 1950").

### 4.4 Spacing, radius, elevation, motion
- Spacing (px): 4, 8, 12, 16, 24, 32, 48, 64, 96.
- Radius: `--r-xs` 6 (badges), `--r-sm` 10 (cards, inputs), `--r-md` 16, `--r-pill` 999.
- Shadows: `--shadow-float: 0 1px 2px rgba(31,29,26,.06), 0 6px 20px rgba(31,29,26,.08)`; `--shadow-drawer: -8px 0 32px rgba(31,29,26,.10)`; `--shadow-sheet: 0 -8px 32px rgba(31,29,26,.12)`.
- Tap targets at least 44×44 px, including small slices (expand the hit area).
- Easing `cubic-bezier(.2,.8,.2,1)`; 160 ms hover/dim, 240 ms drawer/sheet, 420 ms camera moves and chart crossfade. Hover dim to 45% over 160 ms. Semantic-zoom labels fade in over 120 ms. Clusters split over 200 ms.
- `prefers-reduced-motion: reduce`: no camera animation, no fades longer than 80 ms.

## 5. Shell and routing

### 5.1 Desktop (≥ 768 px)
- Top-left: title pill "Hall Family Tree" (serif italic, 15 px).
- Top-right: "Search ⌘K" pill, then the quiet **Export GEDCOM** icon button, 8 px gap.
- Bottom-left: floating pill nav **Tree · Timeline · Places · Summary · Open Questions**. Active item `--ink` weight 600. Open Questions shows a count of `open` + `partly-answered` questions.
- Bottom-right: context controls for the current view.
- Tree legend always visible on Tree: four lineage swatches plus Verified / Probable / Disputed / Unknown samples.
- Reading views scroll under the chrome with 96 px bottom padding.

### 5.2 Mobile (< 768 px)
- Top bar: title left; search icon button and a "⋯" more button on the right (44 px each). "⋯" opens a menu with **Export GEDCOM (.ged)** and, on Summary, **Print Family Gazette**. Respect `env(safe-area-inset-top)`.
- Bottom bar, full width, 5 items with icon and 11 px label, height 56 px + `env(safe-area-inset-bottom)`. Labels: Tree, Timeline, Places, Summary, Questions.
- Context controls above the bottom bar, right-aligned, 12 px gap.
- Search is a full-screen sheet. Use `100dvh`.

### 5.3 Hash routes
| Route | Opens |
|---|---|
| `#/` or empty | Tree, fan, centered on root |
| `#/tree?chart=fan|pedigree&gens=4|6|all&focus=<personId>` | Tree state (for example `#/tree?chart=pedigree&gens=6`) |
| `#/timeline?lineage=hall,chaney&type=military` | Timeline with filters |
| `#/places` · `#/places/<placeId>` | Places, optionally with place drawer |
| `#/summary` · `#/summary/<chapterId>` | Summary, scrolled to chapter |
| `#/questions` · `#/questions/<openQuestionId>` | Open Questions (for example `#/questions/oq-earl-mother`) |
| `#/person/<personId>` · `#/person/<personId>/<story|family|sources|notes>` | Drawer over the current view (default Tree) |

Browser Back closes the drawer first, then returns to the previous view. Unknown IDs fall back to the parent view without showing an error string.

## 6. Tree

- **Fan (default):** semi-circular, 180° sweep opening upward, anchored on the root in a half-disc at bottom center. Generation 1 is the first ring, split left (paternal) and right (maternal). Ancestors radiate outward by generation.
- **Pedigree:** left-to-right ancestor chart, root at left, one row band per lineage. Same colors, badges, unknown slots, and tap behavior.
- Collateral relatives are not drawn in either chart; they appear in the Family tab.
- Geometry: ring thickness 72 px for generations 1–2 and 64 px for generations 3+ at 100% zoom. Slice angle per side = 90° / 2^(g−1). The fan extends to the deepest generation in the data. Default selector "all". Initial camera frames generations 0–6 on desktop and 0–4 on mobile.
- **Semantic zoom:**
  - Overview (< ~60%): lineage colors only, or surname on generations 1–3. Tooltip on hover/tap.
  - Mid (~60–140%): name plus life years ("1904 – 1987", "b. 1934 · Living"). Radial text on side slices, horizontal on top slices.
  - Close (> ~140%): full display name, years, birth place at town/county level, confidence dot, Disputed notch, outer-rim sub-branch labels.
  - Text that doesn't fit is hidden, never clipped mid-word. Text uses the lineage label color.
- **Confidence on slices:** verified solid; probable lighter with dashed outer arc; disputed triangle notch on the inner arc.
- **Unknown parents:** dashed "Unknown" slot. If an open question lists the child in `personIds`, the slot shows "?" and opens `#/questions/<id>`. A disputed parent link is shown as a Disputed slice, not an empty slot.
- **Interaction:** drag or one-finger pan; wheel, pinch, or − % + zoom; double-tap zooms one step. Hover (desktop) or first tap (mobile) dims others to 45%, highlights the path to the root, and shows a dark pill tooltip (name, lifespan or "Living", relationship, badge). Click or second tap opens the drawer.
- "Show in tree" centers and highlights the person; for a collateral, center on their nearest direct ancestor and open their drawer.
- **Control pill (bottom-right):** [N generations ▾] [Fan chart / Pedigree ▾] [− NN% +] [◎ re-center]. Mobile: [gens ▾] [chart ▾] [◎].

## 7. Search
- Searches given, middle, nickname, surname, `marriedSurnames`, and places.
- Results grouped People and Places. Person rows: initials avatar in lineage fill, display name, life span or "Living", relationship to root, confidence pill.
- Selecting a person opens the drawer and centers them in the tree. Selecting a place opens Places with its drawer.
- ↑↓ move, Enter opens, Esc closes. Empty state: "No one by that name yet."

## 8. Person Profile Drawer

### 8.1 Container
- Desktop: right slide-over, 440 px, `--surface`, `--shadow-drawer`, 16 px inset, 16 px radius. Background stays interactive; clicking another slice swaps content.
- Mobile: bottom sheet, snap points 55% and full (leaves 56 px at top), drag handle 36×4 px, swipe down to close, background dimmed 20%.
- Close: ×, Esc, Back.

### 8.2 Header
1. Top row: "⋯" (Copy link) and ×.
2. Avatar: 72 px circle, lineage fill, serif initials from `names.given` + `names.surname`. Use `photoUrl` if set, else the first `media` photo.
3. Name: `names.display` if present, else "Given Middle "Nickname" (Surname) MarriedSurname". Serif 28/34.
4. Meta line (sans 13): relationship · lifespan, for example "Maternal grandfather · 1932 – 2024" or "Paternal grandfather · b. 1934 · Living".
5. Pills: confidence, Disputed marker, military tags (for example "Union · 39th Kentucky Infantry", "Confederate · 1st Corporal, Co. H "Danbury Blues", 53rd North Carolina Infantry", "Spanish-American War", "U.S. Army"), with "· Disputed" when the service status is disputed.
6. **Show in tree** (dark pill, full width) and **Copy link**.

### 8.3 Tabs: Story · Family · Sources · Notes
Segmented control on `--canvas-sunk`, active tab white pill.

- **Story:** short bio from the person's `storyIds` (serif 18/30) with numbered citations; optional media strip (§11); life-events timeline (birth and death from `Person` merged with `LifeEvent`s, no duplicates, ordered by date, town/county/state places); evidence callouts (§8.4) after the events when disputed or when unanswered questions are linked.
- **Family:** groups in order Parents, Spouses (marriage date/place, "First marriage"), Children, Siblings, Half-siblings, Step-siblings. Rows: avatar, name, years, relationship label, confidence pill of the linking entry, chevron. Twin label as in §3.3. Unknown parents show "Unknown" with a link to the matching question.
- **Sources:** one card per source cited by the person, their events, or their unions: title, type label, publisher/date, locator, and "View source ↗" only when `url` exists and `visibility: "public"`. Plain-language confidence note under the list.
- **Notes:** evidence callouts first, then `notes[]` with citations, then linked questions with status pills. If empty, the tab reads "No research notes yet."

### 8.4 Evidence & uncertainty callouts
- **Conflict callout** (when `disputed: true` or notes record two versions of a fact): `--canvas-sunk` background, 1 px `--line`, 3 px left border `#7A3326`, `--r-sm`, padding 16. Header: flag icon + serif 16 "Records disagree" + caption naming the fact. Body: side-by-side record cards (two columns on desktop, stacked on mobile), each with source-type label, value in serif 20, source title and citation, and "View source ↗" if public. Footer: one plain sentence from `notes[]` and the linked question.
  - Derive the cards from the person's notes and citations that state the conflicting values; if they cannot be parsed, show the note text as the footer.
- **Open-question callout** (linked questions that are `open` or `partly-answered`): same container, left border `--line-strong`, "?" in a 16 px circle + "Still a question". Question text, status pill, "Asked of …" label, and for partly answered, the partial answer under "What we know so far". Links to `#/questions/<id>`. Answered questions appear as a quiet "Answered" row in Notes.

## 9. Timeline
- Desktop: two columns; left (~22%) large serif year and dot on a vertical hairline; right stacked cards. Mobile: single column with a sticky small serif year label.
- Toggle: **Key Stories** · **All Events**, default Key Stories. Key Stories = `LifeEvent` entries with `highlight: true`. All Events = every `LifeEvent` plus births and deaths from `Person`.
- Filters: lineage chips (Hall, Hatfield, Chaney, Sparks; multi-select) and event-type chips. Chips 32 px tall on desktop, 44 px tap area on mobile, horizontally scrollable on mobile.
- Eras (serif italic, `--ink-2`): Colonial Maryland & Virginia (before 1776), Early Republic & Appalachian settlement (1776–1860), Civil War & after (1861–1899), Coal country (1900–1945), Moving to Florida (1946–1979), Today (1980–present).
- Cards: optional media thumbnail, serif title, description, person chips that open the drawer, confidence pill, citation superscripts.
- Key Stories include both Civil War sides, placed next to each other under "Civil War & after" and told evenly: the Union soldier (Jonathan H. Chaney, 39th Kentucky Infantry) and the Confederate corporal (Noah Wilson Brown, 1st Corporal, Co. H "Danbury Blues", 53rd North Carolina Infantry).

## 10. Places
- Full-bleed light archival basemap, attribution bottom-center in 11 px. Only `Place` entries (towns, counties, states, regions, historic cemeteries). Cemeteries get a small cross marker.
- Initial frame: eastern US, including England and Maryland when compiled colonial places are present.
- Clusters: dark circle with white count, 28/36/44 px by count; split smoothly on zoom into labeled dots.
- Place drawer (right slide-over desktop, bottom sheet mobile): name, county, state, `historicalNote`, people with events there (event type, date), each opening the person drawer.
- **Migration arcs**, drawn from `migration` events using `fromPlaceId` and `toPlaceId`, colored by the lineage of the people in `personIds`.
  - Toggle "Migration arcs" in the bottom-right controls, **on by default**; remembered for the session.
  - Quadratic Bézier curves between centroids, bowed about 18% of the length, always to the same side of travel direction so back-and-forth legs separate.
  - Stroke 2 px (1.5 px mobile), round caps. Colors: Hall `#9C8456`, Hatfield `#A8786C`, Chaney `#6F8560`, Sparks `#5F7E8E`. Opacity 70%; probable legs dashed 6/4 at 60%. Legs shared by several lineages use `--ink-2`.
  - 8 px filled triangular arrowhead at the destination. Stops get a 6 px ring in the lineage color; stop numbers appear only when a lineage filter is active.
  - Hover/tap an arc: 100% opacity, 3 px, label "Big Rock, VA → Pikeville, KY · 1930" with people chips; other arcs dim to 30%.
  - Arcs draw under clusters and dots; at world zoom they fade to 40%.
  - Controls: [All years ▾], [Migration arcs], lineage chips, [− % +], [fit]. On mobile, lineage chips move into a popover.
- Never plot anything finer than town level.

## 11. Media strip (per person)
- Uses `Person.media` and `photoUrl`. If both are empty, nothing media-related renders: no strip, heading, or placeholder.
- Avatar: `photoUrl`, else first `media` photo, else initials.
- Strip in the Story tab between bio and life events: heading "Photos & recordings" with count; horizontal scroll-snap cards, 120×90 px desktop, 104×78 mobile, `--r-xs`, 1 px `--line`, 8 px gap. Photo thumbnails lazy-load with `alt` = title; documents show a paper icon; video a play tile; audio a waveform tile labeled "Audio". Title (sans 12) and date beneath.
- Tap opens a lightbox (desktop dark surround `#1F1D1A` at 92%; mobile full-screen sheet) with title, caption, date, and source card. Native `<video controls>` / `<audio controls>`, no autoplay. Prev/next, Esc, swipe.
- Only public, cleared assets. The validator rejects private file-host and local links in `media.url` and `photoUrl`.

## 12. Summary and Family Gazette
- Book-style page on `--canvas`. Centered small-caps kicker "The Hall Family", Display serif title "The Hall Family Tree", short intro.
- Chapters from `chapters.json` in `order`: Overview · Hall & Hatfield · Chaney & Syck · Sparks · Cordle & Brown · Military Service · Migration · Open Questions. Italic kicker ("Chapter 2 · Hall & Hatfield"), centered serif H1, body serif 18/30, measure 640 px.
- Person names in text may link to drawers. Inline `[@source-id]` citations render as superscript numbers linking to chapter footnotes.
- Left-edge tick tracker on desktop ≥ 1024 px; hidden on mobile.
- The Military Service chapter names both Civil War ancestors, plus the Spanish-American War and U.S. Army service, and labels disputed Revolutionary War claims as Disputed.
- Exclude as fact: any connection between a family surname and a famous feud of the same name, unlinked immigrant lines for a surname, and disputed Revolutionary War service.
- The last chapter links to Open Questions, followed by the link "Download the family tree (GEDCOM .ged)" (hidden in print).
- **Print Family Gazette** button (printer icon 16 px + label, sans 13, `--ink-2`, 1 px `--line-strong` outline, pill, 36 px desktop / 44 px mobile) sits right of the title block on desktop and under the intro on mobile, and calls `window.print()`.

### 12.1 Family Gazette print stylesheet (`@media print`)
- `@page { size: letter portrait; margin: 0.6in; }`; optional tabloid variant `size: tabloid portrait; margin: 0.75in`. Fluid layout, monochrome-safe.
- Masthead on the first page: double rules (2 px + 0.5 px, `#1F1D1A`, 4 px apart) top and bottom; small-caps line "FAMILY HISTORY · THE HALL, HATFIELD, CHANEY & SPARKS FAMILIES" (sans 9 pt, letter-spacing .12em); title "The Hall Family Gazette" serif 40 pt letter / 54 pt tabloid; dateline row between thin rules: "family.justinhall.dev" left, "Compiled <month year from meta.lastUpdated>" center, "For the family" right.
- Body: `column-count: 2`, `column-gap: 0.35in`, `column-rule: 0.5pt solid #8A847A`. Serif 10.5/14.5 pt letter (11.5 pt tabloid), justified, `hyphens: auto`.
- Chapter kickers small caps; chapter titles serif 18 pt centered; optional 2-line drop cap on each chapter's first paragraph.
- Force `color: #000; background: #fff`. Links print as plain black text; external URLs are not expanded. Confidence prints as "(Probable)" / "(Disputed)" in small caps.
- Superscript citations kept; chapter footnotes at the end of each chapter in 8.5 pt after a 1 in rule; sources list at the end.
- Hide: top bar, Search, Export GEDCOM, nav, context controls, tick tracker, drawer, toasts, Print button, GEDCOM link, legend, maps and interactive embeds.
- `break-after: avoid` on headings and kickers; `break-inside: avoid` on footnotes, conflict callouts, tables, images; `orphans: 3; widows: 3`. Chapters flow continuously; the Open Questions chapter may start a new page.
- Running footer via `@page` margin boxes where supported; otherwise omitted.

## 13. Open Questions
- Header: serif title **Open Questions**, subtitle "Some parts of our family story are still missing. If you remember something, tell Justin and we'll add it here."
- Progress line computed from `status`, for example "1 answered · 2 partly answered · 11 still open".
- Filter chips: For Sherry · For Justin · For record research (from `askedOf`), plus a Show answered toggle. Answered questions stay visible when shown.
- Sort by `priority`, then status (open, partly-answered, answered).
- Card: status pill (Open outline; Partly answered in Probable colors; Answered in Verified colors), "Asked of …" label, question in serif 18, linked people chips, answer with citations when present, "See in tree" link. Footer: "Know the answer? Share it with Justin." No submission form.
- Only questions present in `openQuestions.json` are public. The dataset already omits internal-only questions.

## 14. GEDCOM export
- Generated at build time from the validated public JSON into `hall-family-tree.ged` (GEDCOM 5.5.1).
- Desktop: 40 px round icon button right of Search, download-into-tray icon 16 px, 1.5 px stroke, `--ink-2`; tooltip and accessible name "Export GEDCOM (.ged)". Mobile: row in the "⋯" menu with caption "For genealogy apps". Summary: text link at the end.
- One click downloads via an anchor with `download`; no dialog. Toast above the bottom nav: "Family tree downloaded" with a check icon; on failure "Couldn't download the file. Try again." `aria-live="polite"`.
- Mapping: `INDI` per person (names with maiden surname and married names, sex, birth, death, burial); `FAM` per union (`HUSB`/`WIFE` by `sex`, `CHIL`, marriage date/place); sources as `SOUR` records.
- Living people carry birth year only; places are town level or coarser; sources without a public URL are cited by title; no internal questions.

## 15. Build, validation, and privacy
- Run `node scripts/validate-data.mjs` before every build, and `node scripts/validate-data.mjs --dist dist` after the build. A non-zero exit blocks the deploy.
- The validator checks schema and required fields, ID format and uniqueness, date validity, referential integrity, parent limits, ancestor cycles, agreement between `parentIds` and unions, reachability from the root, citations on verified claims, the living-person year-only rule, media URL safety, and a privacy blocklist (street-address patterns, ZIP codes beside addresses, phone numbers, email addresses, identity-document references, private file-host links, local file paths, and excluded private material). It also checks locked content invariants.
- Privacy rules for the site: no street-level places, contact details, identity documents, private correspondence, private file links, or local paths anywhere in data, UI text, alt text, tooltips, search index, metadata, URLs, the GEDCOM file, or print output. Places are towns, counties, states, regions, and historic cemeteries only.
- Sources without a URL are shown by title, publisher, and date only.
- Deploy: GitHub Pages with a `CNAME` for `family.justinhall.dev`, DNS record in Cloudflare, HTTPS enforced. Provide a preview for review before launch.

## 16. Acceptance criteria

**Content**
- [ ] Every person in `data/people.json` renders with the confidence recorded there.
- [ ] Kelley M. Hall renders as "b. 1934 · Living" and as twin brother of Dewey E. Hall (and Dewey as twin brother of Kelley).
- [ ] Badges show only Verified or Probable; disputed links are marked.
- [ ] Military tags: Jonathan H. Chaney (Union, 39th Kentucky Infantry); Noah Wilson Brown (Confederate, 1st Corporal, Co. H "Danbury Blues", 53rd North Carolina Infantry); Alexander Hamilton Sparks (Spanish-American War); Dewey E. Hall (U.S. Army). Hezekiah Chaney appears only as Disputed. Both Civil War ancestors appear in the Timeline and the Summary.
- [ ] Every question in `openQuestions.json` appears with the right status.

**Views**
- [ ] Tree opens as a semi-circular fan on the root, with lineage colors matching §4.2, legend, generation selector (4 / 6 / All), Fan/Pedigree toggle, pan/zoom, semantic zoom, hover/tap highlight, tooltip, and re-center. Probable slices lighter with dashed outer arc; disputed links show the notch; unknown parents show "Unknown", with "?" when a question exists.
- [ ] ⌘K / Ctrl+K opens search on desktop; the search button opens a full-screen sheet on mobile. Maiden and married names are searchable.
- [ ] Drawer: 440 px slide-over on desktop, bottom sheet with two snap points on mobile; header, Show in tree, Copy link, four tabs, life events, evidence callouts.
- [ ] Timeline: Key Stories / All Events toggle, lineage and type chips, era headings.
- [ ] Places: clustered, town-level only; migration arcs on by default with arrowheads, dashed probable legs, toggle and lineage chips, arc labels on tap.
- [ ] Summary: serif chapters, superscript citations, tick tracker, person links; Print Family Gazette produces the two-column broadsheet on letter and tabloid.
- [ ] Export GEDCOM downloads `hall-family-tree.ged` with living people at birth year only.
- [ ] No media strip or placeholder while `media` is empty.
- [ ] Living people show birth year only everywhere.
- [ ] Hash routes in §5.3 open the right view; Back closes the drawer first.

**Devices and accessibility**
- [ ] Desktop 1440×900 and mobile 390×844 (iPhone Safari/WebKit) pass visual checks with screenshots; nothing clipped; tap targets at least 44 px.
- [ ] Body text and badges at least 4.5:1 contrast; visible keyboard focus ring; reduced motion honored.
- [ ] No "undefined", "null", "N/A", or empty tabs.

**Automated**
- [ ] `validate-data.mjs` exits 0 on data and built output.
- [ ] Page source contains the `noindex, nofollow` robots meta tag.
