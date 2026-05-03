import { describe, it, expect } from "vitest";
import { isSyncableUrl, mapHistoryItemToMemex, mapAndFilter } from "../../src/lib/mapper.js";

describe("isSyncableUrl", () => {
  it.each([
    ["https://example.com", true],
    ["http://localhost:3000", true],
    ["https://memex.niklasgadau.uk/api/stats", true],
    ["chrome://settings", false],
    ["chrome-extension://abcdef/popup.html", false],
    ["about:blank", false],
    ["file:///home/niklas/notes.txt", false],
    ["view-source:https://example.com", false],
    ["javascript:void(0)", false],
    ["data:text/html,<h1>x</h1>", false],
    ["edge://settings", false],
    ["", false],
    [null, false],
    [undefined, false]
  ])("isSyncableUrl(%s) → %s", (url, expected) => {
    expect(isSyncableUrl(url)).toBe(expected);
  });
});

describe("mapHistoryItemToMemex", () => {
  const ctx = { clientName: "chromium-laptop", clientId: "uuid-123" };

  it("maps the standard chrome.history.HistoryItem fields", () => {
    const item = {
      id: "1",
      url: "https://example.com/article",
      title: "Article",
      lastVisitTime: 1700000000000,
      visitCount: 3,
      typedCount: 0
    };
    expect(mapHistoryItemToMemex(item, ctx)).toEqual({
      url: "https://example.com/article",
      title: "Article",
      visit_time: 1700000000,
      visit_count: 3,
      source: "chromium",
      client: "chromium-laptop",
      client_id: "uuid-123"
    });
  });

  it("defaults missing optional fields", () => {
    const item = { url: "https://example.com" };
    const mapped = mapHistoryItemToMemex(item, ctx);
    expect(mapped.title).toBe("");
    expect(mapped.visit_time).toBe(0);
    expect(mapped.visit_count).toBe(1);
  });

  it("converts lastVisitTime ms→s and floors to integer (server schema requires int seconds)", () => {
    const item = { url: "https://x", lastVisitTime: 1777815079105.157, visitCount: 3.7 };
    const mapped = mapHistoryItemToMemex(item, ctx);
    expect(mapped.visit_time).toBe(1777815079);
    expect(Number.isInteger(mapped.visit_time)).toBe(true);
    expect(mapped.visit_count).toBe(3);
    expect(Number.isInteger(mapped.visit_count)).toBe(true);
  });
});

describe("mapAndFilter", () => {
  const ctx = { clientName: "n", clientId: "uid" };

  it("drops non-syncable protocols and maps the rest", () => {
    const items = [
      { url: "https://example.com", title: "ok", lastVisitTime: 100 },
      { url: "chrome://settings", title: "skip", lastVisitTime: 200 },
      { url: "https://memex.dev", title: "ok2", lastVisitTime: 300 },
      { url: "file:///etc/hosts", title: "skip2", lastVisitTime: 400 }
    ];
    const out = mapAndFilter(items, ctx);
    expect(out).toHaveLength(2);
    expect(out.map(o => o.url)).toEqual(["https://example.com", "https://memex.dev"]);
  });
});
