export const DEFAULT_SERVER_URL = "https://memex.niklasgadau.uk";
export const DEFAULT_SYNC_INTERVAL_MIN = 15;
export const MIN_SYNC_INTERVAL_MIN = 5;
export const BATCH_SIZE = 500;
export const HISTORY_MAX_RESULTS = 10000;

export const SYNC_ALARM = "memex-sync";
export const FULL_EXPORT_ALARM = "memex-full-export";
export const FULL_EXPORT_INTERVAL_MIN = 1;

export const OVERLAP_MS = 60_000;
export const INITIAL_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;
export const FULL_EXPORT_SLICE_MS = 7 * 24 * 60 * 60 * 1000;
export const FULL_EXPORT_EMPTY_STREAK_DONE = 5;

export const INGEST_PATH = "/api/ingest/browser";
export const PROBE_PATH = "/api/stats";

export const STORAGE_KEYS = {
  settings: "memex.settings",
  syncState: "memex.syncState",
  clientId: "memex.clientId",
  lastError: "memex.lastError",
  fullExportProgress: "memex.fullExportProgress"
};

export const SOURCE_NAME = "chromium";
