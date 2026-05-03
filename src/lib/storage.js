import {
  DEFAULT_SERVER_URL,
  DEFAULT_SYNC_INTERVAL_MIN,
  MIN_SYNC_INTERVAL_MIN,
  STORAGE_KEYS
} from "./constants.js";

const SETTINGS_DEFAULTS = {
  server_url: DEFAULT_SERVER_URL,
  cf_client_id: "",
  cf_client_secret: "",
  client_name: "",
  sync_interval_minutes: DEFAULT_SYNC_INTERVAL_MIN
};

export async function getSettings(chromeApi) {
  const stored = await chromeApi.storage.local.get(STORAGE_KEYS.settings);
  const partial = stored[STORAGE_KEYS.settings] ?? {};
  return { ...SETTINGS_DEFAULTS, ...partial };
}

export async function setSettings(chromeApi, partial) {
  const current = await getSettings(chromeApi);
  const next = { ...current, ...partial };
  if (next.sync_interval_minutes < MIN_SYNC_INTERVAL_MIN) {
    next.sync_interval_minutes = MIN_SYNC_INTERVAL_MIN;
  }
  await chromeApi.storage.local.set({ [STORAGE_KEYS.settings]: next });
  return next;
}

export async function getSyncState(chromeApi) {
  const stored = await chromeApi.storage.local.get(STORAGE_KEYS.syncState);
  return stored[STORAGE_KEYS.syncState] ?? { lastSyncTime: null, lastSyncCount: 0 };
}

export async function setSyncState(chromeApi, partial) {
  const current = await getSyncState(chromeApi);
  const next = { ...current, ...partial };
  await chromeApi.storage.local.set({ [STORAGE_KEYS.syncState]: next });
  return next;
}

export async function getOrCreateClientId(chromeApi) {
  const stored = await chromeApi.storage.local.get(STORAGE_KEYS.clientId);
  if (stored[STORAGE_KEYS.clientId]) return stored[STORAGE_KEYS.clientId];
  const id = generateUuid();
  await chromeApi.storage.local.set({ [STORAGE_KEYS.clientId]: id });
  return id;
}

export async function recordError(chromeApi, error) {
  const entry = {
    mode: error?.mode ?? "unknown",
    message: error?.message ?? String(error),
    at: Date.now()
  };
  await chromeApi.storage.local.set({ [STORAGE_KEYS.lastError]: entry });
  return entry;
}

export async function clearError(chromeApi) {
  await chromeApi.storage.local.remove(STORAGE_KEYS.lastError);
}

export async function getLastError(chromeApi) {
  const stored = await chromeApi.storage.local.get(STORAGE_KEYS.lastError);
  return stored[STORAGE_KEYS.lastError] ?? null;
}

const FULL_EXPORT_DEFAULT = { cursor: null, emptyStreak: 0, done: false, totalUploaded: 0 };

export async function getFullExportProgress(chromeApi) {
  const stored = await chromeApi.storage.local.get(STORAGE_KEYS.fullExportProgress);
  return stored[STORAGE_KEYS.fullExportProgress] ?? { ...FULL_EXPORT_DEFAULT };
}

export async function setFullExportProgress(chromeApi, partial) {
  const current = await getFullExportProgress(chromeApi);
  const next = { ...current, ...partial };
  await chromeApi.storage.local.set({ [STORAGE_KEYS.fullExportProgress]: next });
  return next;
}

export async function resetFullExportProgress(chromeApi) {
  await chromeApi.storage.local.set({
    [STORAGE_KEYS.fullExportProgress]: { ...FULL_EXPORT_DEFAULT }
  });
}

function generateUuid() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  // Fallback for older environments
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, c => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}
