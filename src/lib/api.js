import { BATCH_SIZE, INGEST_PATH, PROBE_PATH } from "./constants.js";

export class AuthError extends Error {
  constructor(mode, message) {
    super(message);
    this.name = "AuthError";
    this.mode = mode;
  }
}

export class IngestError extends Error {
  constructor(status, message) {
    super(message);
    this.name = "IngestError";
    this.status = status;
  }
}

function buildHeaders({ cf_client_id, cf_client_secret }) {
  return {
    "Content-Type": "application/json",
    "CF-Access-Client-Id": cf_client_id,
    "CF-Access-Client-Secret": cf_client_secret
  };
}

function categorizeAuthFailure(response, location) {
  if (response.status === 403) {
    return new AuthError(
      "forbidden",
      "Cloudflare Access reached but policy forbids this token — attach a Service-Auth policy to the application."
    );
  }
  if (response.status >= 300 && response.status < 400) {
    if (location && location.includes("cloudflareaccess.com")) {
      return new AuthError(
        "invalid",
        "Cloudflare Access rejected the request — credentials missing or invalid."
      );
    }
    return new AuthError("unknown", `Unexpected redirect to ${location ?? "<unknown>"}`);
  }
  return null;
}

export async function probe(settings, { fetchImpl = fetch } = {}) {
  if (!settings.cf_client_id || !settings.cf_client_secret) {
    throw new AuthError("no-credentials", "Service Token client_id or client_secret is missing.");
  }

  const url = `${trimSlash(settings.server_url)}${PROBE_PATH}`;
  let response;
  try {
    response = await fetchImpl(url, {
      method: "GET",
      headers: buildHeaders(settings),
      redirect: "manual"
    });
  } catch (e) {
    throw new AuthError("network", `Network failure: ${e?.message ?? e}`);
  }

  // In manual-redirect mode, fetch returns response.type === "opaqueredirect"
  // and status 0 in browsers; locally we may also see 30x with a body.
  if (response.type === "opaqueredirect") {
    throw new AuthError(
      "invalid",
      "Cloudflare Access rejected the request — credentials missing or invalid."
    );
  }

  const location = response.headers?.get?.("location");
  const authErr = categorizeAuthFailure(response, location);
  if (authErr) throw authErr;

  if (!response.ok) {
    throw new IngestError(response.status, `HTTP ${response.status} from ${PROBE_PATH}`);
  }
}

export async function postBrowserHistory(items, settings, { fetchImpl = fetch } = {}) {
  if (!settings.cf_client_id || !settings.cf_client_secret) {
    throw new AuthError("no-credentials", "Service Token client_id or client_secret is missing.");
  }
  if (items.length === 0) return 0;

  const url = `${trimSlash(settings.server_url)}${INGEST_PATH}`;
  let total = 0;

  for (let i = 0; i < items.length; i += BATCH_SIZE) {
    const batch = items.slice(i, i + BATCH_SIZE);

    let response;
    try {
      response = await fetchImpl(url, {
        method: "POST",
        headers: buildHeaders(settings),
        body: JSON.stringify(batch),
        redirect: "manual"
      });
    } catch (e) {
      throw new AuthError("network", `Network failure: ${e?.message ?? e}`);
    }

    if (response.type === "opaqueredirect") {
      throw new AuthError(
        "invalid",
        "Cloudflare Access rejected the request — credentials missing or invalid."
      );
    }

    const location = response.headers?.get?.("location");
    const authErr = categorizeAuthFailure(response, location);
    if (authErr) throw authErr;

    if (!response.ok) {
      const text = response.text ? await response.text().catch(() => "") : "";
      throw new IngestError(response.status, `HTTP ${response.status}: ${text.slice(0, 200)}`);
    }

    total += batch.length;
  }

  return total;
}

function trimSlash(url) {
  return (url ?? "").replace(/\/+$/, "");
}
