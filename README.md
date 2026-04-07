# memex-chrome-extension

Chrome extension for Memex — syncs browser history to the Memex server.

## Features

- Initial full export of browser history
- Ongoing sync via `history.onVisited` listener (buffered, every 30s)
- Configurable backend URL and client name

## Permissions

- `history` — read browser history
- `storage` — persist settings

## Related Repos

- [memex-server](https://github.com/niklasgadau/memex-server) — Backend API + Meilisearch
- [memex-linux-client](https://github.com/niklasgadau/memex-linux-client) — Shell & clipboard exporters
