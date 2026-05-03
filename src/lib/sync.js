import {
  HISTORY_MAX_RESULTS,
  INITIAL_WINDOW_MS,
  OVERLAP_MS
} from "./constants.js";
import {
  getSettings,
  getSyncState,
  setSyncState,
  getOrCreateClientId,
  recordError,
  clearError
} from "./storage.js";
import { mapAndFilter } from "./mapper.js";
import { postBrowserHistory, AuthError } from "./api.js";
import { setBadgeOk, setBadgeSyncing, setBadgeError } from "./badge.js";

export async function runSync({ chromeApi, fetchImpl = fetch, now = Date.now }) {
  const nowMs = typeof now === "function" ? now() : now;
  const settings = await getSettings(chromeApi);

  if (!settings.cf_client_id || !settings.cf_client_secret) {
    await recordError(chromeApi, { mode: "no-credentials", message: "Configure Service Token in options" });
    await setBadgeError(chromeApi);
    return { ok: false, reason: "no-credentials", uploaded: 0 };
  }

  const state = await getSyncState(chromeApi);
  const startTime = (state.lastSyncTime ?? (nowMs - INITIAL_WINDOW_MS)) - OVERLAP_MS;

  await setBadgeSyncing(chromeApi);

  const clientId = await getOrCreateClientId(chromeApi);
  const clientName = settings.client_name || "chromium";

  let rawItems;
  try {
    rawItems = await chromeApi.history.search({
      text: "",
      startTime,
      endTime: nowMs,
      maxResults: HISTORY_MAX_RESULTS
    });
  } catch (e) {
    await recordError(chromeApi, { mode: "history-api", message: e?.message ?? String(e) });
    await setBadgeError(chromeApi);
    return { ok: false, reason: "history-api", uploaded: 0 };
  }

  const items = mapAndFilter(rawItems, { clientName, clientId });

  if (items.length === 0) {
    await setSyncState(chromeApi, { lastSyncTime: nowMs, lastSyncCount: 0 });
    await clearError(chromeApi);
    await setBadgeOk(chromeApi);
    return { ok: true, uploaded: 0 };
  }

  let uploaded = 0;
  try {
    uploaded = await postBrowserHistory(items, settings, { fetchImpl });
  } catch (e) {
    if (e instanceof AuthError) {
      await recordError(chromeApi, e);
    } else {
      await recordError(chromeApi, { mode: "ingest", message: e?.message ?? String(e) });
    }
    await setBadgeError(chromeApi);
    return { ok: false, reason: e instanceof AuthError ? e.mode : "ingest", uploaded: 0 };
  }

  await setSyncState(chromeApi, { lastSyncTime: nowMs, lastSyncCount: uploaded });
  await clearError(chromeApi);
  await setBadgeOk(chromeApi);
  return { ok: true, uploaded };
}
