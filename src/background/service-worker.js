// MV3 Service Worker. ALL listeners must be registered at top-level so Chrome
// can re-attach them when the SW is woken up after suspension. Do not move
// these into an init function — that breaks event delivery.

import {
  SYNC_ALARM,
  FULL_EXPORT_ALARM,
  FULL_EXPORT_INTERVAL_MIN
} from "../lib/constants.js";
import { getSettings } from "../lib/storage.js";
import { runSync } from "../lib/sync.js";
import { runFullExportTick, startFullExport } from "../lib/full-export.js";
import { probe } from "../lib/api.js";

async function ensureSyncAlarm() {
  const settings = await getSettings(chrome);
  const existing = await chrome.alarms.get(SYNC_ALARM);
  if (!existing || existing.periodInMinutes !== settings.sync_interval_minutes) {
    await chrome.alarms.create(SYNC_ALARM, {
      periodInMinutes: settings.sync_interval_minutes,
      delayInMinutes: settings.sync_interval_minutes
    });
  }
}

chrome.runtime.onInstalled.addListener(async () => {
  await ensureSyncAlarm();
});

chrome.runtime.onStartup.addListener(async () => {
  await ensureSyncAlarm();
});

chrome.alarms.onAlarm.addListener(async (alarm) => {
  try {
    if (alarm.name === SYNC_ALARM) {
      await runSync({ chromeApi: chrome, fetchImpl: fetch });
    } else if (alarm.name === FULL_EXPORT_ALARM) {
      await runFullExportTick({ chromeApi: chrome, fetchImpl: fetch });
    }
  } catch (e) {
    console.error("[memex] alarm handler failed:", alarm.name, e);
  }
});

chrome.action.onClicked.addListener(async () => {
  await chrome.runtime.openOptionsPage();
});

// Async message handler. Must `return true` so Chrome keeps the SW alive
// until we call sendResponse — otherwise the SW may suspend mid-fetch.
chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type === "test-connection") {
    (async () => {
      try {
        const settings = await getSettings(chrome);
        await probe(settings);
        sendResponse({ ok: true });
      } catch (e) {
        sendResponse({ ok: false, mode: e?.mode ?? "unknown", message: e?.message ?? String(e) });
      }
    })();
    return true;
  }

  if (message?.type === "sync-now") {
    (async () => {
      const result = await runSync({ chromeApi: chrome, fetchImpl: fetch });
      sendResponse(result);
    })();
    return true;
  }

  if (message?.type === "start-full-export") {
    (async () => {
      await startFullExport({ chromeApi: chrome });
      // First tick immediately so the user sees progress without waiting 1 min
      const result = await runFullExportTick({ chromeApi: chrome, fetchImpl: fetch });
      sendResponse(result);
    })();
    return true;
  }

  if (message?.type === "settings-updated") {
    (async () => {
      // Re-create alarm with the new interval
      await chrome.alarms.clear(SYNC_ALARM);
      await ensureSyncAlarm();
      sendResponse({ ok: true });
    })();
    return true;
  }

  return false;
});

export { ensureSyncAlarm };
export const SYNC_ALARM_NAME = SYNC_ALARM;
export const FULL_EXPORT_ALARM_NAME = FULL_EXPORT_ALARM;
export const FULL_EXPORT_PERIOD_MIN = FULL_EXPORT_INTERVAL_MIN;
