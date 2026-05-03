import { describe, it, expect, beforeEach, vi } from "vitest";
import { createChromeMock } from "../mocks/chrome.js";
import { setSettings } from "../../src/lib/storage.js";
import { SYNC_ALARM, FULL_EXPORT_ALARM, DEFAULT_SYNC_INTERVAL_MIN } from "../../src/lib/constants.js";

// The SW imports `chrome` and `fetch` as globals — install them before importing.
let chrome;

const goodSettings = {
  server_url: "https://srv",
  cf_client_id: "id.access",
  cf_client_secret: "sec",
  client_name: "test"
};

async function loadServiceWorker() {
  // Reset the import cache so we re-execute the SW module against the new mocks
  vi.resetModules();
  return await import("../../src/background/service-worker.js");
}

describe("service-worker lifecycle", () => {
  beforeEach(() => {
    chrome = createChromeMock();
    globalThis.chrome = chrome;
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true, status: 200, type: "default", text: async () => "", headers: { get: () => null }
    });
  });

  it("registers SYNC alarm on onInstalled", async () => {
    await loadServiceWorker();
    await chrome.__triggerInstalled();
    const alarm = await chrome.alarms.get(SYNC_ALARM);
    expect(alarm).not.toBeNull();
    expect(alarm.periodInMinutes).toBe(DEFAULT_SYNC_INTERVAL_MIN);
  });

  it("registers SYNC alarm on onStartup", async () => {
    await loadServiceWorker();
    await chrome.__triggerStartup();
    expect(await chrome.alarms.get(SYNC_ALARM)).not.toBeNull();
  });

  it("re-creates alarm when sync_interval_minutes changes", async () => {
    await loadServiceWorker();
    await chrome.__triggerInstalled();
    expect((await chrome.alarms.get(SYNC_ALARM)).periodInMinutes).toBe(DEFAULT_SYNC_INTERVAL_MIN);

    await setSettings(chrome, { sync_interval_minutes: 30 });
    await chrome.__sendMessage({ type: "settings-updated" });
    expect((await chrome.alarms.get(SYNC_ALARM)).periodInMinutes).toBe(30);
  });

  it("routes SYNC alarm to runSync", async () => {
    await loadServiceWorker();
    await setSettings(chrome, goodSettings);
    chrome.__setHistoryItems([]);
    await chrome.__triggerAlarm(SYNC_ALARM);
    // Empty history → state advances. Verify by reading state.
    const stored = await chrome.storage.local.get("memex.syncState");
    expect(stored["memex.syncState"]).toBeTruthy();
    expect(typeof stored["memex.syncState"].lastSyncTime).toBe("number");
  });

  it("ignores unknown alarms", async () => {
    await loadServiceWorker();
    await setSettings(chrome, goodSettings);
    await chrome.__triggerAlarm("some-other-alarm");
    const stored = await chrome.storage.local.get("memex.syncState");
    expect(stored["memex.syncState"]).toBeUndefined();
  });

  it("test-connection message replies with ok=true on probe success", async () => {
    await loadServiceWorker();
    await setSettings(chrome, goodSettings);
    const reply = await chrome.__sendMessage({ type: "test-connection" });
    expect(reply.ok).toBe(true);
  });

  it("test-connection message replies with ok=false + mode on auth failure", async () => {
    await loadServiceWorker();
    await setSettings(chrome, goodSettings);
    globalThis.fetch.mockResolvedValueOnce({
      ok: false, status: 0, type: "opaqueredirect", text: async () => "", headers: { get: () => null }
    });
    const reply = await chrome.__sendMessage({ type: "test-connection" });
    expect(reply.ok).toBe(false);
    expect(reply.mode).toBe("invalid");
  });

  it("start-full-export creates the full-export alarm", async () => {
    await loadServiceWorker();
    await setSettings(chrome, goodSettings);
    chrome.__setHistoryItems([]);
    await chrome.__sendMessage({ type: "start-full-export" });
    expect(await chrome.alarms.get(FULL_EXPORT_ALARM)).not.toBeNull();
  });

  it("action click opens options page", async () => {
    await loadServiceWorker();
    await chrome.__triggerActionClicked();
    expect(chrome.__getState().optionsPageOpened).toBe(1);
  });
});
