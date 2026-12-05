# replit.md

## Overview

This is a Progressive Web Application (PWA) called "King James System Bible Study," inspired by the 1927 Edition of "The System Bible Study." It provides an interactive Bible study tool featuring the full King James Version text with Strong's Concordance numbers (Hebrew H-codes and Greek G-codes) linked to each word. The app supports offline usage via a service worker, bookmarking via IndexedDB, and includes features like historical digest entries and map visualizations using D3.

Live site: https://kingjamessystembiblestudy.org/

## User Preferences

Preferred communication style: Simple, everyday language.

## System Architecture

### Frontend-Only SPA
- **Framework**: React 18 with TypeScript, bundled with Vite
- **Routing**: React Router DOM v6 for client-side SPA routing
- **Styling**: CSS Modules (`.module.css` files with TypeScript declarations in `custom.d.ts`)
- **No backend server**: This is a purely static frontend application. All data is served as static JSON files from the `public/` directory.

### Bible Data Storage
- **Problem**: Need to serve the entire KJV Bible with Strong's Concordance word-level mappings
- **Solution**: Each of the 66 books of the Bible is stored as an individual JSON file in `public/books/` (e.g., `Genesis.json`, `Matthew.json`)
- **Data structure**: Each book JSON contains chapters → verses, where each verse has:
  - `text`: The plain text of the verse
  - `k`: A numeric key (sequential verse identifier across the entire Bible)
  - `v`: An array of word/phrase tuples, each paired with Strong's Concordance numbers (H-prefix for Hebrew/OT, G-prefix for Greek/NT)
- **Rationale**: Splitting by book keeps individual file sizes manageable and allows lazy loading

### Progressive Web App (PWA)
- **Service Worker** (`public/serviceWorker.js`): Production-only network-first caching with offline fallback; cache writes cannot fail a successful download. Cache is versioned (`bible-study-v152`). Development modules are excluded. Preview startup unregisters only this app's worker and removes its disposable caches without touching bookmarks.
- **Offline books**: Users explicitly save the current complete book from the reader. Ordinary reading does not persist new books and there is no whole-Bible prefetch. The app shell and compiled assets still cache automatically; existing saved books remain usable.
- **Manifest** (`public/manifest.json`): Configured for standalone display mode with portrait orientation
- **Update mechanism**: `useServiceWorkerUpdate` manages production registration and update checks with listener cleanup. First installation does not reload the page; later worker replacements reload once.

### Client-Side Database (IndexedDB)
- **Problem**: Need persistent local storage for user bookmarks without a backend
- **Solution**: IndexedDB via the `src/DB.ts` module, database named "SystemBibleStudy"
- **Features**: Input validation and sanitization for all bookmark data (book name, chapter, verse, topic, verse ID) with length limits and HTML injection prevention
- **Data model**: Bookmarks contain book, chapter, verse, topic, and verseId fields

### Bible places and the map
- **What the reader sees**: tapping a place word (e.g. "Horeb" in Exodus 3:1) shows "Map: Show Horeb on the map" in the Strong's definition dialog. The link opens `/Map?place=<id>&name=<as read>&from=<page>`. The address carries everything, so map links can be shared and reloaded.
  - The map draws a town or mountain as a dot, a river as a line, and a region, sea or island as a shaded shape. Uncertain regions are shaded in confidence bands, darker where the region most likely was.
  - Above the map: the place's kind, its modern site, how sure scholars are, and a Back link to the verse.
- **Links follow the verse**: a word links to the place it names in the tapped verse, using each verse's unique number `k`.
  - "Dan" the son of Jacob gets no link, while the city of Dan does.
  - H5488 is the Red Sea in Exodus 13:18 but the reeds ("flags") in Exodus 2:3.
  - An entry reached through an etymology link lists every place it is the proper name of.
  - The Sacred Times verse objects must carry the same `k` as `public/books/*.json`; a test checks this.
- **Data** (built by `npm run places`, never edited by hand):
  - `src/data/Strong_Dict.json`:
    - Each place-name entry has a `places` field (place id, name as the KJV writes it, modern site, coordinates, and the verses it applies to).
    - The top-level `locations` table stores each place's location and shape once.
    - `meta.places` records the source and license.
  - `src/data/map/countries.json`: the regional base map (Natural Earth 50m, cut to the countries around the places) plus a faint layer of lakes and rivers.
  - Both load on demand as their own `assets/` files, which the service worker saves, so the map also works offline.
- **Source**: OpenBible.info Bible Geocoding Data (`ancient.json` in the project root, git-ignored at 25 MB), pinned to commit 7eb18a5.
  - Each place uses OpenBible's highest-rated modern site.
  - Exceptions are listed in `scripts/places/location-overrides.json`. By the owner's preference, Mount Horeb, Mount Sinai, the Wilderness of Sinai and Mount Paran use Jabal al-Lawz (Arabia), the Red Sea crossing uses the Gulf of Aqaba, and Rithmah uses Wadi er Retame.
  - OpenBible lists no Arabian sites for the other Exodus stops. Add one with the file's second form (`lonlat`, `site`, `source`), then run `npm run places`.
- **Rebuilding**: `npm run places` downloads any missing OpenBible shape files and world-atlas `countries-50m.json` into `.cache/places-build/` (git-ignored). `npm run places -- --offline` uses only that cache.
  - The build checks its output and fails on anything suspect.
  - Re-running gives byte-identical files.
  - Review `.cache/places-build/report.md` after a rebuild (overrides, unlinked places, every place with its chosen site).
- **Neutral labels**: sites in Israel and the Palestinian territories show only their modern site name, with no country. The map does not label those two, N. Cyprus, W. Sahara or Somaliland.
- **Licenses**:
  - Place data is CC BY 4.0 (OpenBible.info), credited on the map page.
  - Shapes marked `credit: "osm"` are © OpenStreetMap contributors under ODbL, credited when shown. Changed copies of that data should stay under ODbL.
  - Natural Earth is public domain.
- **Tests**: `tests/strongs-places-data.test.cjs`, `tests/strongs-place-links.test.cjs`, `tests/map-place.test.cjs`.

### Application Structure
- `src/App.tsx`: Root component wrapping Router → ErrorBoundary → BookProvider → AppLayout
- `src/context/BookContext`: React Context for managing current book/chapter state
- `src/components/AppLayout/`: Main layout component
- `src/components/ErrorBoundary/`: Error boundary for graceful error handling
- `src/components/UpdateToast/`: PWA update notification UI
- `src/hooks/useServiceWorkerUpdate`: Hook for detecting service worker updates

### Security
- Content Security Policy in an `index.html` `<meta>` tag (restrictive CSP: no inline scripts, no external sources)
- Anti-framing and MIME-sniffing protection are HTTP response headers sent by the deployment (`[[deployment.responseHeaders]]` in `.replit`): `X-Frame-Options: DENY`, `Content-Security-Policy: frame-ancestors 'none'`, `X-Content-Type-Options: nosniff`. Browsers ignore these in `<meta>` tags. Changes take effect after republishing.
- Strict referrer policy (`<meta name="referrer">`)
- Input sanitization in IndexedDB operations

### Build & Dev
- **Dev server**: `npm run dev` (Vite dev server on 0.0.0.0 with Replit-specific `allowedHosts` detection)
- **Build**: `npm run build` (Vite production build)
- **Preview**: `npm run preview`
- **Places data**: `npm run places` rebuilds the place links in the Strong's dictionary and the map's base layer (see "Bible places and the map")
- Vite config auto-detects Replit environment via `REPL_ID` env var
- **Deployment**: Replit static deployment of `dist/`. `[[deployment.rewrites]]` in `.replit` serves `index.html` for app routes (e.g. `/Book/Genesis`), so shared links and refreshes work; Replit does not read `public/_redirects`.

## External Dependencies

### Runtime Dependencies
| Package | Purpose |
|---------|---------|
| `react-router-dom` v6 | Client-side routing |
| `d3` v7 | Data visualization / maps |
| `topojson-client` v3 | TopoJSON map data parsing |
| `@types/geojson` | GeoJSON type definitions |

### Dev Dependencies
| Package | Purpose |
|---------|---------|
| `react` / `react-dom` v18 | UI framework |
| `typescript` v5 | Type safety |
| `vite` v7 | Build tool / dev server |
| `@vitejs/plugin-react` v5 | React support for Vite |

### Browser APIs Used
- **IndexedDB**: Local bookmark persistence
- **Service Worker API**: Offline caching and PWA support
- **Cache API**: Used by service worker for offline content

### No External Services
- No backend API or database server
- No authentication system
- No third-party analytics or tracking
- All data is self-contained in static JSON files