# memex-chrome-extension

## Project

Chrome extension (Manifest V3) that syncs browser history to the memex-server API. Pure upload — no search UI, no popup.

## Architecture

- `manifest.json` — MV3, type:module service worker, host_permissions on `memex.niklasgadau.uk`
- `src/background/service-worker.js` — top-level listeners only (onInstalled, onStartup, onAlarm, onMessage, onClicked). Routes alarms to `runSync` or `runFullExportTick`.
- `src/lib/sync.js` — incremental periodic sync via `chrome.history.search(startTime: lastSync - 60s)`.
- `src/lib/full-export.js` — opt-in backward walker in 7-day slices, resumable through SW suspension.
- `src/lib/api.js` — fetch wrapper with `AuthError` categorization (`invalid` / `forbidden` / `network` / `no-credentials`).
- `src/lib/storage.js` — `chrome.storage.local` wrapper for settings, sync state, client_id (UUID), errors, full-export progress.
- `src/lib/mapper.js` — `chrome.history.HistoryItem` → memex `BrowserHistoryItem` mapping + protocol filter.
- `src/options/options.{html,js,css}` — settings, test-connection, sync-now, start-full-export.

## Conventions

- **No popup.** Toolbar action opens the options page directly.
- **Storage:** `chrome.storage.local` only — never `sync` (credentials must stay device-local).
- **Listeners:** registered at top-level of `service-worker.js` so Chrome can re-attach them after SW suspension.
- **Pull-only sync** via `chrome.alarms` — no `history.onVisited` listener (unreliable in MV3 SW lifecycle).
- **Item-ID:** computed server-side as SHA256 over `(url, visit_time, client_id)`. Client just sends raw items.
- **Batch size:** 500 (matches linux-client).
- **Default sync interval:** 15 min, minimum 5 (MV3 limit).

## Authentication

Auth handled at the Cloudflare Access edge. Requests must include a service token:
```
CF-Access-Client-Id: <service-token-id>
CF-Access-Client-Secret: <service-token-secret>
```
Configured in the extension options page alongside the backend URL. Same auth model as memex-linux-client and memex-gnome-extension.

## Build & test

- `npm install` — fetch vitest + jsdom
- `npm test` — vitest watch
- `npm run test:run` — one-shot
- No bundler — Chrome loads `src/` directly. CI zips `manifest.json + src + icons + README` for sideloading.

## CI

`.github/workflows/ci.yml` mirrors `google-takeout-extension`:
- Test on every push/PR (Node 22, `npm ci`, `npm test -- --run`)
- Release on push to main: svu next → zip → GitHub Release with `make_latest: true`
