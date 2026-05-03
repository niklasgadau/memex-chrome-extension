import { describe, it, expect, vi } from "vitest";
import { createChromeMock } from "../mocks/chrome.js";
import { startFullExport, runFullExportTick } from "../../src/lib/full-export.js";
import {
  setSettings,
  setFullExportProgress,
  getFullExportProgress
} from "../../src/lib/storage.js";
import {
  FULL_EXPORT_ALARM,
  FULL_EXPORT_EMPTY_STREAK_DONE,
  FULL_EXPORT_SLICE_MS
} from "../../src/lib/constants.js";

const NOW = 1700000000000;
const goodSettings = {
  server_url: "https://srv",
  cf_client_id: "id.access",
  cf_client_secret: "sec",
  client_name: "laptop"
};

const okFetch = () =>
  vi.fn().mockResolvedValue({
    ok: true, status: 200, type: "default", text: async () => "", headers: { get: () => null }
  });

describe("startFullExport", () => {
  it("creates the full-export alarm and sets cursor=now", async () => {
    const chrome = createChromeMock();
    await startFullExport({ chromeApi: chrome, now: NOW });
    const alarm = await chrome.alarms.get(FULL_EXPORT_ALARM);
    expect(alarm).not.toBeNull();
    const p = await getFullExportProgress(chrome);
    expect(p.cursor).toBe(NOW);
    expect(p.done).toBe(false);
  });
});

describe("runFullExportTick", () => {
  it("clears alarm and returns done=true when progress.done already set", async () => {
    const chrome = createChromeMock();
    await chrome.alarms.create(FULL_EXPORT_ALARM, { periodInMinutes: 1 });
    await setFullExportProgress(chrome, { done: true, cursor: NOW });
    const result = await runFullExportTick({ chromeApi: chrome, fetchImpl: okFetch() });
    expect(result.done).toBe(true);
    expect(await chrome.alarms.get(FULL_EXPORT_ALARM)).toBeNull();
  });

  it("processes one slice and walks cursor backward", async () => {
    const chrome = createChromeMock({
      historyItems: [
        { url: "https://a", lastVisitTime: NOW - 100 },
        { url: "https://b", lastVisitTime: NOW - 200 }
      ]
    });
    await setSettings(chrome, goodSettings);
    await setFullExportProgress(chrome, { cursor: NOW });

    const fetchImpl = okFetch();
    const result = await runFullExportTick({ chromeApi: chrome, fetchImpl });
    expect(result.ok).toBe(true);
    expect(result.sliceUploaded).toBe(2);

    const p = await getFullExportProgress(chrome);
    expect(p.cursor).toBe(NOW - FULL_EXPORT_SLICE_MS);
    expect(p.totalUploaded).toBe(2);
    expect(p.emptyStreak).toBe(0);
  });

  it("counts empty streak and marks done after threshold", async () => {
    const chrome = createChromeMock({ historyItems: [] });
    await setSettings(chrome, goodSettings);
    await setFullExportProgress(chrome, {
      cursor: NOW,
      emptyStreak: FULL_EXPORT_EMPTY_STREAK_DONE - 1
    });
    await chrome.alarms.create(FULL_EXPORT_ALARM, { periodInMinutes: 1 });

    const result = await runFullExportTick({ chromeApi: chrome, fetchImpl: okFetch() });
    expect(result.done).toBe(true);
    const p = await getFullExportProgress(chrome);
    expect(p.done).toBe(true);
    expect(await chrome.alarms.get(FULL_EXPORT_ALARM)).toBeNull();
  });

  it("resets emptyStreak when items found after dry slices", async () => {
    const chrome = createChromeMock({
      historyItems: [{ url: "https://x", lastVisitTime: NOW - 100 }]
    });
    await setSettings(chrome, goodSettings);
    await setFullExportProgress(chrome, { cursor: NOW, emptyStreak: 3 });
    await runFullExportTick({ chromeApi: chrome, fetchImpl: okFetch() });
    const p = await getFullExportProgress(chrome);
    expect(p.emptyStreak).toBe(0);
  });

  it("does NOT advance cursor on auth failure", async () => {
    const chrome = createChromeMock({
      historyItems: [{ url: "https://x", lastVisitTime: NOW - 100 }]
    });
    await setSettings(chrome, goodSettings);
    await setFullExportProgress(chrome, { cursor: NOW });
    const fetchImpl = vi.fn().mockResolvedValue({
      ok: false, status: 0, type: "opaqueredirect", text: async () => "", headers: { get: () => null }
    });
    const result = await runFullExportTick({ chromeApi: chrome, fetchImpl });
    expect(result.ok).toBe(false);
    expect(result.reason).toBe("invalid");
    const p = await getFullExportProgress(chrome);
    expect(p.cursor).toBe(NOW);
  });

  it("aborts with no-credentials and clears alarm", async () => {
    const chrome = createChromeMock({
      historyItems: [{ url: "https://x", lastVisitTime: NOW - 100 }]
    });
    await setFullExportProgress(chrome, { cursor: NOW });
    await chrome.alarms.create(FULL_EXPORT_ALARM, { periodInMinutes: 1 });
    const result = await runFullExportTick({ chromeApi: chrome, fetchImpl: okFetch() });
    expect(result.ok).toBe(false);
    expect(result.reason).toBe("no-credentials");
    expect(await chrome.alarms.get(FULL_EXPORT_ALARM)).toBeNull();
  });
});
