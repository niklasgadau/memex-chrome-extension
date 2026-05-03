import { describe, it, expect, vi } from "vitest";
import { createChromeMock } from "../mocks/chrome.js";
import { runSync } from "../../src/lib/sync.js";
import { setSettings, getSyncState, getLastError } from "../../src/lib/storage.js";
import { INITIAL_WINDOW_MS, OVERLAP_MS } from "../../src/lib/constants.js";

const NOW = 1700000000000;
const okFetch = vi.fn().mockResolvedValue({
  ok: true,
  status: 200,
  type: "default",
  text: async () => "",
  headers: { get: () => null }
});

const goodSettings = {
  server_url: "https://srv",
  cf_client_id: "id.access",
  cf_client_secret: "sec",
  client_name: "test-laptop"
};

describe("runSync", () => {
  it("aborts with no-credentials when CF token missing", async () => {
    const chrome = createChromeMock();
    const result = await runSync({ chromeApi: chrome, fetchImpl: okFetch, now: NOW });
    expect(result.ok).toBe(false);
    expect(result.reason).toBe("no-credentials");
    const err = await getLastError(chrome);
    expect(err.mode).toBe("no-credentials");
    expect(chrome.__getState().badgeText).toBe("!");
  });

  it("first sync queries history with INITIAL_WINDOW window", async () => {
    const chrome = createChromeMock();
    await setSettings(chrome, goodSettings);
    const historySpy = vi.spyOn(chrome.history, "search");
    const result = await runSync({ chromeApi: chrome, fetchImpl: okFetch, now: NOW });
    expect(result.ok).toBe(true);
    expect(historySpy).toHaveBeenCalledTimes(1);
    const args = historySpy.mock.calls[0][0];
    expect(args.endTime).toBe(NOW);
    expect(args.startTime).toBe(NOW - INITIAL_WINDOW_MS - OVERLAP_MS);
  });

  it("incremental sync uses lastSyncTime - OVERLAP_MS as startTime", async () => {
    const chrome = createChromeMock();
    await setSettings(chrome, goodSettings);
    chrome.storage.local.set({ "memex.syncState": { lastSyncTime: NOW - 1_000_000, lastSyncCount: 0 } });
    const historySpy = vi.spyOn(chrome.history, "search");
    await runSync({ chromeApi: chrome, fetchImpl: okFetch, now: NOW });
    const args = historySpy.mock.calls[0][0];
    expect(args.startTime).toBe(NOW - 1_000_000 - OVERLAP_MS);
  });

  it("advances lastSyncTime even when there are zero items", async () => {
    const chrome = createChromeMock();
    await setSettings(chrome, goodSettings);
    const result = await runSync({ chromeApi: chrome, fetchImpl: okFetch, now: NOW });
    expect(result.uploaded).toBe(0);
    expect((await getSyncState(chrome)).lastSyncTime).toBe(NOW);
    expect(chrome.__getState().badgeText).toBe("");
  });

  it("uploads items and advances state on success", async () => {
    const chrome = createChromeMock({
      historyItems: [
        { url: "https://example.com/a", title: "A", lastVisitTime: NOW - 1000, visitCount: 1 },
        { url: "https://example.com/b", title: "B", lastVisitTime: NOW - 2000, visitCount: 2 }
      ]
    });
    await setSettings(chrome, goodSettings);
    const fetchImpl = vi.fn().mockResolvedValue({
      ok: true, status: 200, type: "default", text: async () => "", headers: { get: () => null }
    });
    const result = await runSync({ chromeApi: chrome, fetchImpl, now: NOW });
    expect(result.ok).toBe(true);
    expect(result.uploaded).toBe(2);
    expect((await getSyncState(chrome)).lastSyncTime).toBe(NOW);

    const body = JSON.parse(fetchImpl.mock.calls[0][1].body);
    expect(body).toHaveLength(2);
    expect(body[0].source).toBe("chromium");
    expect(body[0].client).toBe("test-laptop");
  });

  it("filters non-syncable URLs before upload", async () => {
    const chrome = createChromeMock({
      historyItems: [
        { url: "https://x", title: "ok", lastVisitTime: NOW - 1000 },
        { url: "chrome://settings", title: "skip", lastVisitTime: NOW - 1000 },
        { url: "file:///x", title: "skip", lastVisitTime: NOW - 1000 }
      ]
    });
    await setSettings(chrome, goodSettings);
    const fetchImpl = vi.fn().mockResolvedValue({
      ok: true, status: 200, type: "default", text: async () => "", headers: { get: () => null }
    });
    await runSync({ chromeApi: chrome, fetchImpl, now: NOW });
    const body = JSON.parse(fetchImpl.mock.calls[0][1].body);
    expect(body).toHaveLength(1);
  });

  it("does NOT advance state when CF rejects with auth-invalid", async () => {
    const chrome = createChromeMock({
      historyItems: [{ url: "https://x", lastVisitTime: NOW - 1000 }]
    });
    await setSettings(chrome, goodSettings);
    const fetchImpl = vi.fn().mockResolvedValue({
      ok: false, status: 0, type: "opaqueredirect", text: async () => "", headers: { get: () => null }
    });
    const result = await runSync({ chromeApi: chrome, fetchImpl, now: NOW });
    expect(result.ok).toBe(false);
    expect(result.reason).toBe("invalid");
    expect((await getSyncState(chrome)).lastSyncTime).toBeNull();
    expect(chrome.__getState().badgeText).toBe("!");
    expect((await getLastError(chrome)).mode).toBe("invalid");
  });

  it("does NOT advance state on 5xx server error", async () => {
    const chrome = createChromeMock({
      historyItems: [{ url: "https://x", lastVisitTime: NOW - 1000 }]
    });
    await setSettings(chrome, goodSettings);
    const fetchImpl = vi.fn().mockResolvedValue({
      ok: false, status: 502, type: "default", text: async () => "bad", headers: { get: () => null }
    });
    const result = await runSync({ chromeApi: chrome, fetchImpl, now: NOW });
    expect(result.ok).toBe(false);
    expect(result.reason).toBe("ingest");
    expect((await getSyncState(chrome)).lastSyncTime).toBeNull();
  });
});
