import { describe, it, expect, vi } from "vitest";
import { probe, postBrowserHistory, AuthError, IngestError } from "../../src/lib/api.js";

const settings = {
  server_url: "https://memex.example",
  cf_client_id: "abc.access",
  cf_client_secret: "secret",
  client_name: "n"
};

function mockFetch(handler) {
  return vi.fn().mockImplementation(handler);
}

function mkResponse({ status = 200, ok = status >= 200 && status < 300, headers = {}, text = "" } = {}) {
  return {
    ok,
    status,
    type: "default",
    text: async () => text,
    headers: { get: (name) => headers[name.toLowerCase()] ?? null }
  };
}

describe("api.probe", () => {
  it("sends correct headers and resolves on 200", async () => {
    const fetchImpl = mockFetch(async () => mkResponse({ status: 200 }));
    await probe(settings, { fetchImpl });
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe("https://memex.example/api/stats");
    expect(init.method).toBe("GET");
    expect(init.headers["CF-Access-Client-Id"]).toBe("abc.access");
    expect(init.headers["CF-Access-Client-Secret"]).toBe("secret");
    expect(init.redirect).toBe("manual");
  });

  it("throws AuthError(invalid) on opaqueredirect", async () => {
    const fetchImpl = mockFetch(async () => ({ type: "opaqueredirect", status: 0, headers: { get: () => null } }));
    await expect(probe(settings, { fetchImpl })).rejects.toMatchObject({
      name: "AuthError",
      mode: "invalid"
    });
  });

  it("throws AuthError(invalid) on 302 → cloudflareaccess.com", async () => {
    const fetchImpl = mockFetch(async () =>
      mkResponse({
        status: 302,
        ok: false,
        headers: { location: "https://niklasgadau.cloudflareaccess.com/cdn-cgi/access/login/..." }
      })
    );
    await expect(probe(settings, { fetchImpl })).rejects.toMatchObject({
      name: "AuthError",
      mode: "invalid"
    });
  });

  it("throws AuthError(forbidden) on 403", async () => {
    const fetchImpl = mockFetch(async () => mkResponse({ status: 403, ok: false }));
    await expect(probe(settings, { fetchImpl })).rejects.toMatchObject({
      name: "AuthError",
      mode: "forbidden"
    });
  });

  it("throws AuthError(network) on fetch rejection", async () => {
    const fetchImpl = mockFetch(async () => { throw new Error("ENOTFOUND"); });
    await expect(probe(settings, { fetchImpl })).rejects.toMatchObject({
      name: "AuthError",
      mode: "network"
    });
  });

  it("throws AuthError(no-credentials) when credentials are empty", async () => {
    const fetchImpl = mockFetch(async () => mkResponse({}));
    await expect(probe({ ...settings, cf_client_id: "" }, { fetchImpl })).rejects.toMatchObject({
      mode: "no-credentials"
    });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("throws IngestError on non-auth 5xx", async () => {
    const fetchImpl = mockFetch(async () => mkResponse({ status: 502, ok: false }));
    await expect(probe(settings, { fetchImpl })).rejects.toBeInstanceOf(IngestError);
  });
});

describe("api.postBrowserHistory", () => {
  it("returns 0 and skips fetch when no items", async () => {
    const fetchImpl = mockFetch(async () => mkResponse({}));
    const total = await postBrowserHistory([], settings, { fetchImpl });
    expect(total).toBe(0);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("posts a single batch when items < BATCH_SIZE", async () => {
    const fetchImpl = mockFetch(async () => mkResponse({ status: 200 }));
    const items = Array.from({ length: 10 }, (_, i) => ({ url: `https://x/${i}` }));
    const total = await postBrowserHistory(items, settings, { fetchImpl });
    expect(total).toBe(10);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe("https://memex.example/api/ingest/browser");
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body)).toHaveLength(10);
  });

  it("splits into multiple batches when items > BATCH_SIZE", async () => {
    const fetchImpl = mockFetch(async () => mkResponse({ status: 200 }));
    const items = Array.from({ length: 1500 }, (_, i) => ({ url: `https://x/${i}` }));
    const total = await postBrowserHistory(items, settings, { fetchImpl });
    expect(total).toBe(1500);
    expect(fetchImpl).toHaveBeenCalledTimes(3);
  });

  it("trims trailing slashes from server_url", async () => {
    const fetchImpl = mockFetch(async () => mkResponse({ status: 200 }));
    await postBrowserHistory([{ url: "x" }], { ...settings, server_url: "https://memex.example//" }, { fetchImpl });
    expect(fetchImpl.mock.calls[0][0]).toBe("https://memex.example/api/ingest/browser");
  });

  it("propagates AuthError on auth failure mid-batch (does not advance count past the failed batch)", async () => {
    let call = 0;
    const fetchImpl = mockFetch(async () => {
      call++;
      if (call === 2) return mkResponse({ status: 403, ok: false });
      return mkResponse({ status: 200 });
    });
    const items = Array.from({ length: 700 }, (_, i) => ({ url: `https://x/${i}` }));
    await expect(postBrowserHistory(items, settings, { fetchImpl })).rejects.toMatchObject({
      name: "AuthError",
      mode: "forbidden"
    });
  });
});

describe("AuthError shape", () => {
  it("carries mode and message", () => {
    const e = new AuthError("forbidden", "policy");
    expect(e.mode).toBe("forbidden");
    expect(e.message).toBe("policy");
    expect(e instanceof Error).toBe(true);
  });
});
