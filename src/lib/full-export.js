import {
  FULL_EXPORT_ALARM,
  FULL_EXPORT_EMPTY_STREAK_DONE,
  FULL_EXPORT_INTERVAL_MIN,
  FULL_EXPORT_SLICE_MS,
  HISTORY_MAX_RESULTS
} from "./constants.js";
import {
  getSettings,
  getOrCreateClientId,
  getFullExportProgress,
  setFullExportProgress,
  resetFullExportProgress,
  recordError,
  clearError
} from "./storage.js";
import { mapAndFilter } from "./mapper.js";
import { postBrowserHistory, AuthError } from "./api.js";
import { setBadgeOk, setBadgeSyncing, setBadgeError } from "./badge.js";

export async function startFullExport({ chromeApi, now = Date.now }) {
  await resetFullExportProgress(chromeApi);
  const nowMs = typeof now === "function" ? now() : now;
  await setFullExportProgress(chromeApi, { cursor: nowMs });
  await chromeApi.alarms.create(FULL_EXPORT_ALARM, {
    delayInMinutes: 0.05,
    periodInMinutes: FULL_EXPORT_INTERVAL_MIN
  });
}

export async function runFullExportTick({ chromeApi, fetchImpl = fetch }) {
  const progress = await getFullExportProgress(chromeApi);
  if (progress.done || progress.cursor === null) {
    await chromeApi.alarms.clear(FULL_EXPORT_ALARM);
    return { ok: true, done: true, sliceUploaded: 0 };
  }

  const settings = await getSettings(chromeApi);
  if (!settings.cf_client_id || !settings.cf_client_secret) {
    await chromeApi.alarms.clear(FULL_EXPORT_ALARM);
    await recordError(chromeApi, { mode: "no-credentials", message: "Configure Service Token in options" });
    await setBadgeError(chromeApi);
    return { ok: false, reason: "no-credentials", sliceUploaded: 0 };
  }

  const endTime = progress.cursor;
  const startTime = endTime - FULL_EXPORT_SLICE_MS;

  await setBadgeSyncing(chromeApi);

  const clientId = await getOrCreateClientId(chromeApi);
  const clientName = settings.client_name || "chromium";

  let rawItems;
  try {
    rawItems = await chromeApi.history.search({
      text: "",
      startTime,
      endTime,
      maxResults: HISTORY_MAX_RESULTS
    });
  } catch (e) {
    await recordError(chromeApi, { mode: "history-api", message: e?.message ?? String(e) });
    await setBadgeError(chromeApi);
    return { ok: false, reason: "history-api", sliceUploaded: 0 };
  }

  const items = mapAndFilter(rawItems, { clientName, clientId });

  if (items.length === 0) {
    const emptyStreak = (progress.emptyStreak ?? 0) + 1;
    const done = emptyStreak >= FULL_EXPORT_EMPTY_STREAK_DONE;
    await setFullExportProgress(chromeApi, {
      cursor: startTime,
      emptyStreak,
      done
    });
    if (done) {
      await chromeApi.alarms.clear(FULL_EXPORT_ALARM);
      await clearError(chromeApi);
      await setBadgeOk(chromeApi);
    }
    return { ok: true, done, sliceUploaded: 0 };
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
    return { ok: false, reason: e instanceof AuthError ? e.mode : "ingest", sliceUploaded: 0 };
  }

  const totalUploaded = (progress.totalUploaded ?? 0) + uploaded;
  await setFullExportProgress(chromeApi, {
    cursor: startTime,
    emptyStreak: 0,
    totalUploaded
  });
  await clearError(chromeApi);
  return { ok: true, done: false, sliceUploaded: uploaded, totalUploaded };
}
