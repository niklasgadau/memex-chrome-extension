# memex-chrome-extension

Chrome extension (Manifest V3) that syncs browser history to a [memex-server](https://github.com/niklasgadau/memex-server) instance, authenticated via Cloudflare Access service tokens — same auth as the [linux-client](https://github.com/niklasgadau/memex-linux-client) and the [gnome-extension](https://github.com/niklasgadau/memex-gnome-extension).

Pure upload — no search UI, no popup. Use the gnome-extension or web UI to query the server.

## Install

### Manual (unpacked or `.crx`)

Download the latest `.zip` from [Releases](https://github.com/niklasgadau/memex-chrome-extension/releases), unpack it, then in Chrome:

1. Open `chrome://extensions`
2. Enable **Developer mode** (top right)
3. Click **Load unpacked** and pick the unpacked folder

Releases also ship a signed `.crx` (auto-updating via `https://niklasgadau.github.io/memex-chrome-extension/updates.xml`). Drag it into `chrome://extensions` to install.

### Force-install via Chromium policy (Helium, Chromium, managed Chrome)

Extension ID: `koocnoglchlnegnocilbpfikbingbfgn`

```json
{
  "ExtensionInstallForcelist": [
    "koocnoglchlnegnocilbpfikbingbfgn;https://niklasgadau.github.io/memex-chrome-extension/updates.xml"
  ]
}
```

Write the JSON to `/etc/chromium/policies/managed/memex-extensions.json` (Linux) and restart the browser. The dotfiles repo at [niklas-dotfiles](https://github.com/niklasgadau/niklas-dotfiles) wires this up automatically via chezmoi.

## Configure

After install, click the toolbar icon — opens the options page.

1. **Server URL** — defaults to `https://memex.niklasgadau.uk`. Change to your own instance if needed (Chrome will prompt for permission to access the new host).
2. **CF-Access-Client-Id** + **CF-Access-Client-Secret** — your Cloudflare Service Token credentials. Same pair as in `~/.config/memex/config.toml` for the linux-client.
3. **Client name** — human-readable identifier (e.g. `chromium-thinkpad`).
4. **Sync interval** — minutes between background syncs (default 15, minimum 5).
5. Click **Test connection** — should report `reachable and authorized`.

## Initial full export

The extension uploads **only the last 7 days** of history on its first scheduled sync. To backfill the rest, click **Start full export** in the options page — it walks the browser history backward in 7-day slices, one slice per minute, surviving service-worker suspension and browser restarts.

## How it works

- A persistent `chrome.alarms` (default 15 min) wakes the service worker.
- The worker calls `chrome.history.search(startTime: lastSync - 60s)` and POSTs new items in batches of 500 to `/api/ingest/browser`.
- The server deduplicates server-side via SHA256 over `(url, visit_time, client_id)`, so retries and overlaps are safe.
- A persistent `client_id` UUID (per Chrome profile) is generated on first run and stored in `chrome.storage.local`.
- URL filter: `chrome://`, `about:`, `file://`, `chrome-extension://`, `view-source:`, `javascript:`, `data:` are skipped.

## Dev

```bash
npm install
npm test          # vitest watch
npm run test:run  # one-shot
```

CI builds a `.zip` and a signed `.crx`, creates a GitHub Release, and deploys `updates.xml` + landing page to GitHub Pages on every push to `main` using semantic versioning via [svu](https://github.com/caarlos0/svu). The CRX is signed with the RSA key stored in the `EXTENSION_SIGNING_KEY` repository secret — losing that key means a new extension ID (and forced uninstall/reinstall for every user).

## Status badge

The toolbar action shows a small badge:
- empty — last sync OK
- `…` — sync in progress
- `!` — last sync failed (open options page to see the error mode: `invalid` / `forbidden` / `network` / `no-credentials`)

## Related

- [memex-server](https://github.com/niklasgadau/memex-server) — backend (FastAPI + Meilisearch)
- [memex-linux-client](https://github.com/niklasgadau/memex-linux-client) — shell history + clipboard sync
- [memex-gnome-extension](https://github.com/niklasgadau/memex-gnome-extension) — GNOME Shell search popup
