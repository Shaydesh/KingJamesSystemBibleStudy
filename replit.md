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

### Data Visualization
- **D3.js v7** and **TopoJSON**: Used for map visualizations (likely biblical geography/historical maps)
- **GeoJSON types** included as a dependency

### Application Structure
- `src/App.tsx`: Root component wrapping Router → ErrorBoundary → BookProvider → AppLayout
- `src/context/BookContext`: React Context for managing current book/chapter state
- `src/components/AppLayout/`: Main layout component
- `src/components/ErrorBoundary/`: Error boundary for graceful error handling
- `src/components/UpdateToast/`: PWA update notification UI
- `src/hooks/useServiceWorkerUpdate`: Hook for detecting service worker updates

### Security
- Content Security Policy headers set in `index.html` (restrictive CSP: no inline scripts, no external sources)
- X-Frame-Options: DENY
- X-Content-Type-Options: nosniff
- Strict referrer policy
- Input sanitization in IndexedDB operations

### Build & Dev
- **Dev server**: `npm run dev` (Vite dev server on 0.0.0.0 with Replit-specific `allowedHosts` detection)
- **Build**: `npm run build` (Vite production build)
- **Preview**: `npm run preview`
- Vite config auto-detects Replit environment via `REPL_ID` env var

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