# memex-chrome-extension

## Project

Chrome extension (Manifest V3) that syncs browser history to the memex-server API.

## Architecture

- `background.js` — service worker with `history.onVisited` listener, buffered sync every 30s
- `popup.html/js` — status display, manual sync trigger
- `options.html/js` — settings (backend URL, client name, sync interval)
- Target API: memex-server `/api/ingest/browser`

## Conventions

- Manifest V3, service worker (not background page)
- Client name configured in extension options
- Initial full export via `chrome.history.search()` in batches of 1000
- Permissions: `history`, `storage`, `host_permissions` for backend URL
