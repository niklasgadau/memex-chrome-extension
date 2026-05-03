import { describe, it, expect, beforeEach } from "vitest";
import { createChromeMock } from "../mocks/chrome.js";
import {
  getSettings,
  setSettings,
  getSyncState,
  setSyncState,
  getOrCreateClientId,
  recordError,
  clearError,
  getLastError,
  getFullExportProgress,
  setFullExportProgress,
  resetFullExportProgress
} from "../../src/lib/storage.js";
import {
  DEFAULT_SERVER_URL,
  DEFAULT_SYNC_INTERVAL_MIN,
  MIN_SYNC_INTERVAL_MIN
} from "../../src/lib/constants.js";

describe("storage.getSettings", () => {
  it("returns defaults on first read", async () => {
    const chrome = createChromeMock();
    const s = await getSettings(chrome);
    expect(s.server_url).toBe(DEFAULT_SERVER_URL);
    expect(s.sync_interval_minutes).toBe(DEFAULT_SYNC_INTERVAL_MIN);
    expect(s.cf_client_id).toBe("");
    expect(s.cf_client_secret).toBe("");
  });

  it("merges partial overrides with defaults", async () => {
    const chrome = createChromeMock();
    await setSettings(chrome, { cf_client_id: "abc.access" });
    const s = await getSettings(chrome);
    expect(s.cf_client_id).toBe("abc.access");
    expect(s.server_url).toBe(DEFAULT_SERVER_URL);
  });

  it("clamps sync_interval below minimum", async () => {
    const chrome = createChromeMock();
    const next = await setSettings(chrome, { sync_interval_minutes: 1 });
    expect(next.sync_interval_minutes).toBe(MIN_SYNC_INTERVAL_MIN);
  });
});

describe("storage.getOrCreateClientId", () => {
  it("creates a UUID on first call", async () => {
    const chrome = createChromeMock();
    const id = await getOrCreateClientId(chrome);
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);
  });

  it("returns the same UUID on subsequent calls", async () => {
    const chrome = createChromeMock();
    const a = await getOrCreateClientId(chrome);
    const b = await getOrCreateClientId(chrome);
    expect(b).toBe(a);
  });
});

describe("storage.syncState", () => {
  it("returns initial state when unset", async () => {
    const chrome = createChromeMock();
    const s = await getSyncState(chrome);
    expect(s.lastSyncTime).toBeNull();
    expect(s.lastSyncCount).toBe(0);
  });

  it("merges partial updates", async () => {
    const chrome = createChromeMock();
    await setSyncState(chrome, { lastSyncTime: 12345 });
    const s = await getSyncState(chrome);
    expect(s.lastSyncTime).toBe(12345);
    expect(s.lastSyncCount).toBe(0);
  });
});

describe("storage.errors", () => {
  it("records and clears errors", async () => {
    const chrome = createChromeMock();
    await recordError(chrome, { mode: "invalid", message: "rejected" });
    const e = await getLastError(chrome);
    expect(e.mode).toBe("invalid");
    expect(e.message).toBe("rejected");
    expect(typeof e.at).toBe("number");

    await clearError(chrome);
    expect(await getLastError(chrome)).toBeNull();
  });
});

describe("storage.fullExportProgress", () => {
  let chrome;
  beforeEach(() => { chrome = createChromeMock(); });

  it("returns default when unset", async () => {
    const p = await getFullExportProgress(chrome);
    expect(p.cursor).toBeNull();
    expect(p.emptyStreak).toBe(0);
    expect(p.done).toBe(false);
  });

  it("merges partial updates", async () => {
    await setFullExportProgress(chrome, { cursor: 5000, emptyStreak: 2 });
    const p = await getFullExportProgress(chrome);
    expect(p.cursor).toBe(5000);
    expect(p.emptyStreak).toBe(2);
    expect(p.done).toBe(false);
  });

  it("reset wipes progress", async () => {
    await setFullExportProgress(chrome, { cursor: 5000, done: true, totalUploaded: 100 });
    await resetFullExportProgress(chrome);
    const p = await getFullExportProgress(chrome);
    expect(p.cursor).toBeNull();
    expect(p.done).toBe(false);
    expect(p.totalUploaded).toBe(0);
  });
});
