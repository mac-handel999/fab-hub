# CHANGELOG

## Web-to-APK Builder — Phase 3 (build job management)
- New Vercel API routes under `api/apk/` (old unused `api/apk.js` proxy removed):
  - `POST /api/apk/build` — validates config, creates a `queued` `apk_builds` row, returns `{ jobId }` (202).
  - `GET /api/apk/status/:jobId` — status, progress, stage, error tail, `downloadReady`, size + signing fingerprint.
  - `GET /api/apk/history` — the device's 50 most recent builds.
  - `GET /api/apk/download/:jobId` — 302 to a 5-minute signed Supabase Storage URL (completed builds only).
  - `DELETE /api/apk/job/:jobId` — removes the row and its stored source/APK objects.
  - `POST /api/apk/upload` — returns a short-lived signed upload URL; the client PUTs the `.zip` directly to Storage, then builds with `sourcePath`.
- **Auth & scoping**: every route requires a client-generated device UUID (`x-fabhub-uid`); the server uses the Supabase service-role key and always filters by that uid. Missing/invalid → 401; unconfigured → 503; bad input → 400; >10 builds/hour → 429. The service key is never returned to the client.
- **Validation** (`api/apk/_lib.js`): HTTPS-only public URLs, SSRF/private-IP blocking, package-id regex, version code, theme/orientation/colors, WebView flags; uploaded zips are re-validated on the worker.
- **Frontend progress UI** (Step 4): **Generate APK** now uploads (files mode) → `POST /api/apk/build` → polls `/api/apk/status` every 3s with a real progress bar + stage label → reveals **Download APK** on completion; failures/timeouts show a clear message. Config is still cached to `localStorage`. Device id persisted in `fabhub.uid`.
- Schema: `apk_builds.user_id` is a device UUID (FK to `auth.users` dropped); RLS still blocks direct client table access (all access goes through the service-role API).
- Verified: all API + app JS `node --check` clean; auth/validation paths return 401/503/400 correctly; pages serve 200. Live build/queue flow requires Supabase env + the Phase 2 worker.

## Web-to-APK Builder — Phase 2 (Android build infrastructure)
- New `worker/` Node.js service that compiles, signs and verifies **real signed APKs** — never in a Vercel function or the browser. Flow: `Fab Hub frontend → Vercel API → apk_builds queue → worker → Supabase Storage`.
- **Fixed Kotlin WebView template** (`worker/template/`): Gradle 8 / AGP 8.5 / Kotlin, `MainActivity.kt` with JS + DOM storage, safe file chooser, `DownloadManager`, runtime camera/location permission requests, external-link handling (system browser / Chrome custom tab / in-app), offline fallback, Back navigation and optional fullscreen. Uploaded static sites load via `WebViewAssetLoader` (`https://appassets.androidplatform.net/assets/…`).
- **Per-job preparation** (`src/prepare.js`): copies the template, substitutes `__TOKEN__` placeholders (package id, version, colors, theme, orientation, WebView flags, source URL/entry), and extracts uploaded zips into `assets/` with **ZIP-Slip** protection plus 20 MB / 500-file caps (re-validated on the worker, never trusting the client).
- **Build stages** (`src/build.js`): prepare → configure → `gradle assembleRelease` → sign → verify → upload → complete, writing `build_progress`/`build_stage`/append-only `build_log` back to the row. Stages map to the spec's 9 steps.
- **Signing** (`src/sign.js`): `keytool` keystore auto-created from env secrets (kept out of git, stable identity), `apksigner sign`, then `apksigner verify --print-certs`; the SHA-256 fingerprint is stored on the build row. A build is only marked `completed` after the APK exists and passes verification.
- **Queue + storage** (`src/queue.js`, `src/storage.js`): Supabase REST claim (`queued→building` guarded), progress/log/complete/fail, and private-bucket upload/download.
- **Schema** (`supabase/apk_builds.sql`): `apk_builds` table, queue/user indexes, append-log trigger, RLS (own rows; updates only via service role), private `apk-builds` bucket + per-user object policy.
- **Config/docs**: `worker/.env.example`, `worker/README.md` (worker host needs JDK 17 + Android SDK + Gradle), `.gitignore` excludes secrets/work/node_modules.
- Verified statically: all worker JS `node --check` clean, all template XML well-formed, `prepare()` substitutes every token, asset extraction works and rejects `../` paths. **Actual compilation was not run** — this sandbox has no Android SDK/Gradle; builds run on the worker host.

## Web-to-APK Builder — Phase 1 (UI & configuration)
- New **Web-to-APK Builder** screen (`#/apk`, full-screen, responsive) with a 4-step workflow: **1 Website → 2 Android → 3 WebView → 4 Review**, a stepper header, per-step hints, Back/Continue/Generate actions and full keyboard/screen-reader labelling.
- **Step 1 – Source**: segmented *Website URL* / *Upload files*. URL mode normalizes and validates the address (private/localhost blocked via the existing `isLocalBlocked`), debounced `/api/meta` lookup fills the title, favicon and a live preview. Files mode accepts a `.zip` (drag & drop or picker) and performs real client-side validation: 20 MB / 500-file caps, uncompressed-size cap, **ZIP-Slip** path checks, and automatic `index.html` detection (minimal central-directory parser, no external library) with an editable entry file.
- **Step 2 – Android config**: app name, package ID (validated `com.example.app` regex), version name/code, icon upload (192 px, reused `dataUrlFromFile`) or site icon, theme (system/light/dark), orientation, status/nav bar colors and an optional splash color.
- **Step 3 – WebView settings** with secure defaults: JavaScript + DOM storage on; file uploads, downloads, camera, location and offline fallback off; external links open in the system browser; Back navigation and fullscreen on. Runtime permissions are never auto-granted.
- **Step 4 – Review**: icon, name, package, source (URL or file + entry), version, appearance, system bars, requested permissions and build type, then a prominent **Generate APK** button.
- **Honest about compilation**: Phase 1 only captures configuration. *Generate APK* validates every step, persists the config to `localStorage` (`fabhub.apk.draft`) and states that the Android build worker (Phase 2) will compile/sign/verify a real `.apk` — no fake progress or APK is produced.
- **Entry points**: new **Tools** dock item, a **Tools** card on the home screen, a **Tools** section in Settings, plus the existing Add App ("Make an Android app") and per-app Edit ("Android app") actions.
- Reuses existing components/routing/theme (`screen`, `field`, `toggle`, `segmented`, `preview-tile`, `createIconEl`, `renderPreviewTile`, hash router) and adds `.apk-*` / `.tool-card` styles with responsive dock rules for the 6th item.

## APK export — install any app/website as an Android app
- New **APK screen** (`#/apk`, full-screen sheet) reachable from the per-app **Edit** dialog ("Build Android app") and the Add screen ("Make an Android app"): editable app name, URL and package id (`com.<reversed-host>.app`), live icon preview, and a status line.
- **Real cloud build** via a new serverless proxy `api/apk.js` (PWABuilder / Bubblewrap TWA). A real APK cannot be compiled in the browser or a Vercel function, so the proxy: discovers the site's `manifest`/`theme-color`/icon (bounded 4s fetch, SSRF-guarded via `safeUrl`), enqueues a job at `pwabuilder-cloudapk.azurewebsites.net/enqueuePackageJob`, polls `getPackageJob`, and streams the finished zip from `downloadPackageZip`.
- **Job authorization**: PWABuilder authorizes status/download with `Authorization: Bearer <accessToken>` (returned by enqueue). The proxy forwards the token (query `token` or `Authorization` header) and the client stores `accessToken`, passing it on every poll and on the download link — no server-side session needed.
- **Client flow** (`app.js`): `startApkBuild` → `pollApk` every 5s (up to 60 tries) reads `status` (`Complete`/`Failed`/…), then reveals a **Download .zip** button; failures/timeouts surface a clear message and point to pwabuilder.com. `pkgIdFromUrl` derives a stable package id.
- Output is the standard Bubblewrap Android Studio project zip (TWA); the APK/AAB is generated from it in Android Studio — the UI states this explicitly.

## Catalog — popular apps with brand glyphs
- Added 16 well-known apps (Instagram, YouTube, WhatsApp, X, Facebook, TikTok, Spotify, Netflix, Gmail, Google Maps, LinkedIn, Telegram, Discord, Reddit, GitHub, Notion) to `catalog.json`, each with `url`, `color`, `bg` and an inline `glyph` (Simple Icons-style marks, CC0).
- The app now renders catalog entries that carry a `glyph` as a brand-colored inline-SVG tile (`createIconEl`/`iconHtml` + `.app-glyph` CSS) — the same look as the landing mockups — in Library search results.
- The landing page (`index.html`) now sources the phone mockups from `catalog.json` (merged over the built-in fallback list), so both surfaces share one data source.

## Phase 4 — Add / Library / Settings screens (WebNest-style flow, own look)
- **Add App screen** (`#/add`, full-screen sheet on phones / centered on desktop): close X + "Add App" header; upload custom icon (resized 192px, data URL) with live preview, paste icon URL, reset to detected; URL field with normalization (adds `https://`, strips tracking params), inline validation, private/localhost blocked via a client `isLocalBlocked` + server `safeUrl`, debounced auto-fetch of icon + cleaned name via `/api/meta`; App Name (auto-filled, cleaned of " | Home"/" - Official Site"); "Save current page location" toggle; "Enable offline mode" toggle + Offline URL field; Save disabled until URL valid; success toast + highlighted tile.
- **App Library screen** (`#/search`): back button + segmented Active | Trash (Trash has Restore / Delete forever / Empty, auto-purge after 30 days); alphabetical list grouped by letter with sticky letter headers; rows = icon + name + domain + chevron (chevron/long-press opens per-app settings); right-edge A-Z index (tap or drag to jump, `#` for non-letters, hidden ≤560px); bottom floating rounded search that filters my apps first, then catalog, then web (falls back to catalog when `/api/search` is unavailable).
- **Settings screen** (`#/settings`): theme segmented System / Light / Dark (sun/moon icons) + status chip ("System active (Dark)") persisted and syncing `theme-color`; Data — Clear Fab Hub cache (Cache Storage + icon cache only, with confirm), Export apps as JSON, Import apps from JSON (schema + 2MB size limit, merges without duplicates, summary toast), Reset all data (double confirm); About — Fab Hub v1 + links to landing/privacy/terms; back button + hash routing.
- **Per-app settings** (edit dialog) extended with save-location + offline URL/offline toggles.
- **Bridge + offline**: new `fabhub-bridge.js` (repo root, served automatically at `/fabhub-bridge.js` — no rewrite) posts `{type:'fabhub:location',href,scrollY}` on load/history/scroll and listens for `fabhub:restore`. Fab Hub accepts a message only if `event.source === iframe.contentWindow` AND `event.origin === new URL(app.url).origin` AND the href is same-origin and small; saved href + scrollY are restored on reopen. Offline: `navigator.onLine` + online/offline events + a 15s iframe load watchdog; when offline/failed loads the app's Offline URL if set, else the built-in offline page with Retry / Open in new tab.
- **Routing**: `#/add`, `#/search`, `#/settings` now open the new screens; Home closes them.

## Phase 3 — Fullscreen navigation button (viewer)
- **Prominent logo FAB**: replaced the 4px pill handle with a 56px (48px ≤360px) fully-round button containing the Fab Hub logo as inline SVG (new `icons/logo.svg`), with a white/translucent ring, soft shadow and a subtle pulse ring so it stays visible on any light/dark site. Idle opacity never below 0.9.
- **Draggable + persisted**: drag snaps to the nearest screen edge, position saved in `localStorage` (`fabhub.viewerHandle`), clamped by `env(safe-area-inset-*)` so it never sits over the iOS home indicator or notch.
- **Interaction-aware toolbar timing**: new `NAV_AUTOHIDE_MS = 7000`. The countdown **resets** on every tap/drag inside the toolbar, is **paused** while the pointer/finger is over the toolbar or a toolbar button has focus, and only then collapses with a 200ms fade. Tapping the logo again, Esc, or tapping outside collapses immediately. Focus returns to the FAB on collapse.
- **A11y**: `aria-expanded` toggles, `aria-label="Open Fab Hub controls"`, 200ms scale/fade (disabled under `prefers-reduced-motion`).
- **Kept**: Android/browser Back closes the viewer, Esc exits native fullscreen, iPhone Safari pseudo-fullscreen fallback, blocked-site panel, best-effort cross-origin Back/Forward.

## Phase 2 — Landing page (index.html)
- **Root cause fixed (CSS leak)**: `index.html` loaded the app's `style.css`, whose bare element selectors `header{position:sticky;top:0}`, `nav{position:fixed;bottom:0}` and `main{max-width:900px}` leaked onto the landing page — every footer `<nav>` column was fixed to the viewport bottom and the header was covered. Fixed by **separating stylesheets**: new self-contained `landing.css` (linked only by index.html) and scoping the app's bare `header`/`nav`/`main`/`nav button` rules under `.app-shell` in `style.css` (app.html `<body class="app-shell">`).
- **Header**: single sticky 64px bar (`.container` aligned) — logo left, nav center, theme toggle + "Open Fab Hub" right; hamburger + slide-down menu under 768px.
- **Footer**: normal flow at end of page, 4-column grid (brand + Product/Company/Legal), 2 columns ≤1024px, 1 column ≤560px; bottom bar reads "© 2026 Fab Hub. Built by FABIAN CODES HQ".
- **Shared `.container`**: `width:min(1200px,100% - 48px);margin-inline:auto` used by header, every section and the footer so everything lines up; no horizontal scroll down to 360px.
- **Ambient gradients**: removed the hard-edged hero gradient box. Added a full-page `.bg-orbs` layer (`position:absolute;inset:0;z-index:-1;overflow:hidden`) with 8 soft orbs (blur 90px, 460–600px, radial gradients in blue/violet/pink/cyan/orange) spread down the whole page, opacity ~0.32 light / ~0.48 dark, slow 28–42s transform-only drift (disabled under `prefers-reduced-motion`). All sections are transparent; cards use translucent surface + `backdrop-filter:blur(12px)` + 1px border.
- **Phone mockup**: replaced demo tiles with 16 well-known apps (Instagram, YouTube, WhatsApp, X, Facebook, TikTok, Spotify, Netflix, Gmail, Google Maps, LinkedIn, Telegram, Discord, Reddit, GitHub, Notion) — each a rounded brand-color/gradient tile with a white inline-SVG glyph and an 11px ellipsized label, in a 4-column grid that fits fully inside the phone (status bar: time left, signal/wifi/battery right). Footnote: "Brand names and logos belong to their owners and are shown for illustration only."
- **Preview tabs**: Light mode / Dark mode / App library (A-Z list) reuse the same phone; each tab switches the phone theme or layout.
- **Copy**: kept the "Works in any browser" badge; "No sign-up needed" retained (true — no accounts); headings use sentence case; CTA is a rounded 28px card.
- **No third-party icon requests** on the landing page anymore (the old hardcoded `…/icon.png` catalog URLs were removed with the mockup rewrite).

## Phase 1 — Critical bugs in the main app
- **`/api/icon` never 404s**: `api/icon.js` now resolves in order — page `<link rel="icon">`/apple-touch-icon/manifest icons (server-side fetch, `safeUrl` SSRF checks, 3s timeout) → `/favicon.ico` → Google s2 favicons → generated SVG letter tile (HTTP 200, `image/svg+xml`, hue hashed from the domain). Always sends `Cache-Control: public, max-age=86400, stale-while-revalidate=604800`. Fixes the `GET /api/icon?domain=… 404` console errors.
- **No third-party icon requests**: `resolveIcon()` now only ever returns a `data:` URL (uploaded) or a same-origin `/api/icon?domain=…` / letter-tile URL — never a third-party absolute URL. `api/meta.js` and `_lib.resolveApp()` return same-origin `/api/icon?domain=…` icons. Fixed all client call sites (`createSearchResult`, `renderTabSwitcher`, library tiles). Eliminates `GET https://…/icon.png 404` and CORP `ERR_BLOCKED_BY_RESPONSE.NotSameOrigin` errors.
- **One request per icon per session**: in-memory `Map` + `localStorage` (`fabhub-icons:<domain>`, success/failure + timestamp, 24h retry) and `renderPages()` now reuses page nodes with a keyed diff so the grid no longer re-renders (and re-requests icons) on every action.
- **Dock buttons work again**: root cause was `.dock { pointer-events:none }` with no `.dock-inner` wrapper, so every `.dock-item` was click-through. Wrapped the dock in `.dock-inner` (re-enables pointer events) and added `pointer-events:auto` + 44px min target to `.dock-item`.
- **Hash router**: delegated click listener on `#dock` + `#/home|#/add|#/search|#/settings` hash routes (Back button works), `aria-current="page"` on the active button. Home closes viewer/sheets and scrolls top; Add/Search/Settings open their screens; Current reopens the last app or the tab switcher.
- **Missing helpers defined**: added the referenced-but-undefined `addSite()` and `edit()` (latent `ReferenceError`s).
- **Desktop home grid**: `.page` now uses `repeat(auto-fill, minmax(88px,1fr))`, centered, `max-width:960px`, 24px padding (no more top-left tiles with big gaps).

## Part A — Global Theme System
- **CSS variables**: All colors defined on `:root` (light) and `:root[data-theme="dark"]` — no hardcoded colors in stylesheet.
- **Three theme modes**: System (default, follows OS), Light, Dark. Persisted in `localStorage` as `fabhub-theme`.
- **No-flash theme**: Inline script in `<head>` applies theme before first paint on every page (landing, app, offline, privacy, terms).
- **Theme toggle**: Sun/moon button in landing header and app header. Cycles System → Dark → Light.
- **`<meta name="theme-color">` sync**: Updates on theme change; keeps per-app brand color when viewer tab is active.
- **200ms transitions** on background/color only. Respects `prefers-reduced-motion`.
- **Input visibility**: Search input and all form fields have explicit `caret-color`, `-webkit-text-fill-color`, placeholder styling for both themes.
- **Landing theme preview**: "Try Light / Dark" button in hero toggles page theme live.

## Fixes — Search & Icons
- **Search input stability**: Search input (`#q`) is created once in HTML and never re-rendered. Debounced at 250ms with request sequence guard to ignore stale responses. Falls back to local `catalog.json` filtering when `/api/search` fails.
- **Keyed tile rendering**: `fill()` now reuses existing tile elements by `data-url` instead of `replaceChildren()` + new elements. Prevents `NS_BINDING_ABORTED` on favicon loads during typing; only updates changed tiles.
- **Icon proxy endpoint**: `/api/icon?domain=` fetches favicons server-side (with SSRF checks via `safeUrl`), tries `<link rel="icon">`, `/favicon.ico`, then Google favicon service. Returns image bytes directly with `Cache-Control: public, max-age=86400` — no redirects, no CORP blocks.
- **Client icon resolution**: `resolveIcon()` prefers custom user icon → cached favicon URL → `/api/icon?domain=` → generated letter tile. `onerror` falls back to letter tile.
- **All API paths relative**: No hardcoded ports; works on any origin.

## Part C — Main App Shell Redesign (iPhone-style Home)
- **Home screen grid**: 4-col on phones, 5-col ≥600px, 6-col ≥900px, 7-col ≥1200px. Rounded-square icons with real favicons, names underneath, wobble animation in edit mode.
- **Pull-down search**: Pull the home grid down to reveal search bar with live results (apps + recents + web). Also accessible via Search dock button and `/` keyboard shortcut.
- **Floating bottom dock**: 5 buttons — Home, Add (+), Current app (shows its favicon), Search, Settings. Center button highlights active app. Respects `safe-area-inset-bottom`.
- **App Library**: Auto-grouped categories (Social, Work, Tools, School, Other) + A-Z list. Searchable. Opens from dock or swipe gesture.
- **Add flow**: Paste URL → auto-fetch favicon, clean name (strips "Home |", " - Official Site", etc.), brand color → preview tile → edit name/icon/color → confirm. Upload custom icon (resized to 192px, stored as data URL).
- **Fullscreen viewer**: Edge-to-edge iframe with floating handle. Tap handle or swipe down to reveal controls (back, reload, tab switcher, close). Shows app title + URL.
- **Tab switcher**: Card grid with live previews, close buttons. Keyboard shortcut `T`.
- **Settings sheet**: Theme (System/Light/Dark), search engine, export/import JSON, clear all data, about/links.
- **Per-app settings**: Open fullscreen by default, force dark mode, keep awake (Wake Lock API), lock (placeholder).
- **Keyboard shortcuts overlay**: Press `?` to see all shortcuts (`/` search, `Esc` close, `N` add, `S` search, `,` settings, `←/→` back/forward, `R` reload, `T` tabs, `W` close tab).
- **Toasts**: Non-blocking notifications for add, remove, restore, import/export, errors.
- **Edit mode**: Press-and-hold any tile → wobble + delete buttons → drag to reorder across pages. Order persists.
- **Page dots**: Indicator when multiple home pages exist.
- **Responsive**: Works at 360px and 1280px in both themes. `prefers-reduced-motion` disables animations.

## Phase 1 — Core Upgrades
- **Custom icons and names**: Edit mode opens a sheet to rename the app, paste an icon URL, upload an image (resized to 192px, stored as data URL), pick a brand color, and reset to the detected icon.
- **Trash**: Removing an app moves it to Trash. Trash view with Restore and Delete forever. Auto-purge after 30 days.
- **Search My Apps**: Typing filters My Apps and Recents, shown above Store and Web results.
- **Restore session**: Open tabs and active tab saved to localStorage and reopened on launch (start URLs only).
- **Brand status bar**: `<meta name="theme-color">` set to active tab's app color; restored on viewer close.
- **Offline page**: `offline.html` precached by service worker. Shown in viewer when offline or page fails to load, with Retry and Open in new tab.
- **Share target**: Added `share_target` to `manifest.json` (GET, params `url` and `text`) so shared URLs open Fab Hub's add flow.
- **App shortcuts**: Added manifest `shortcuts` for My Apps and Search.

## Phase 0 — Fixes
- **API fallback**: Search falls back to filtering `/catalog.json` locally when `/api/*` fails, with notice "Running without the API, so web search and site details are unavailable".
- **Loading state**: Shows "Searching…" while searching; clear empty/error states after.
- **Stale response guard**: Ignores stale search responses via request ID counter.
- **Dev script**: Added `npm run local` script running `vercel dev`; documented in README.