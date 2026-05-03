import {
  getSettings,
  setSettings,
  getSyncState,
  getOrCreateClientId,
  getLastError,
  getFullExportProgress
} from "../lib/storage.js";

const $ = (id) => document.getElementById(id);

function setResult(el, text, kind) {
  el.textContent = text;
  el.classList.remove("ok", "err");
  if (kind) el.classList.add(kind);
}

function fmtTime(ms) {
  if (!ms) return "never";
  return new Date(ms).toLocaleString();
}

async function refreshStatus() {
  const state = await getSyncState(chrome);
  const error = await getLastError(chrome);
  const clientId = await getOrCreateClientId(chrome);
  const fullExport = await getFullExportProgress(chrome);

  $("last_sync").textContent = fmtTime(state.lastSyncTime);
  $("last_count").textContent = String(state.lastSyncCount ?? 0);
  $("client_id").textContent = clientId;

  if (error) {
    $("last_error").textContent = `${error.mode}: ${error.message} (${fmtTime(error.at)})`;
  } else {
    $("last_error").textContent = "none";
  }

  if (fullExport.done) {
    $("full_export_progress").textContent = `done — ${fullExport.totalUploaded ?? 0} entries uploaded`;
  } else if (fullExport.cursor !== null) {
    $("full_export_progress").textContent =
      `running — cursor at ${fmtTime(fullExport.cursor)}, uploaded ${fullExport.totalUploaded ?? 0}`;
  } else {
    $("full_export_progress").textContent = "not started";
  }
}

async function loadSettings() {
  const s = await getSettings(chrome);
  $("server_url").value = s.server_url ?? "";
  $("cf_client_id").value = s.cf_client_id ?? "";
  $("cf_client_secret").value = s.cf_client_secret ?? "";
  $("client_name").value = s.client_name ?? "";
  $("sync_interval_minutes").value = String(s.sync_interval_minutes ?? 15);
}

async function ensureHostPermission(serverUrl) {
  try {
    const origin = new URL(serverUrl).origin + "/*";
    const has = await chrome.permissions.contains({ origins: [origin] });
    if (!has) {
      const granted = await chrome.permissions.request({ origins: [origin] });
      if (!granted) throw new Error(`Permission denied for ${origin}`);
    }
  } catch (e) {
    throw new Error(`Invalid server URL or permission denied: ${e.message}`);
  }
}

async function save() {
  const result = $("save_result");
  setResult(result, "saving…");
  try {
    const serverUrl = $("server_url").value.trim();
    if (serverUrl) await ensureHostPermission(serverUrl);

    await setSettings(chrome, {
      server_url: serverUrl,
      cf_client_id: $("cf_client_id").value.trim(),
      cf_client_secret: $("cf_client_secret").value.trim(),
      client_name: $("client_name").value.trim(),
      sync_interval_minutes: Math.max(5, parseInt($("sync_interval_minutes").value, 10) || 15)
    });
    await chrome.runtime.sendMessage({ type: "settings-updated" });
    setResult(result, "Saved.", "ok");
    await refreshStatus();
  } catch (e) {
    setResult(result, `Error: ${e.message}`, "err");
  }
}

async function testConnection() {
  const result = $("test_result");
  setResult(result, "testing…");
  await save(); // Persist values before testing — probe reads from storage
  try {
    const reply = await chrome.runtime.sendMessage({ type: "test-connection" });
    if (reply?.ok) {
      setResult(result, "Connection OK — reachable and authorized.", "ok");
    } else {
      setResult(result, `Failed: ${reply?.mode ?? "unknown"} — ${reply?.message ?? ""}`, "err");
    }
  } catch (e) {
    setResult(result, `Error: ${e.message}`, "err");
  }
  await refreshStatus();
}

async function syncNow() {
  setResult($("save_result"), "syncing…");
  try {
    const reply = await chrome.runtime.sendMessage({ type: "sync-now" });
    if (reply?.ok) {
      setResult($("save_result"), `Synced ${reply.uploaded} entries.`, "ok");
    } else {
      setResult($("save_result"), `Sync failed: ${reply?.reason ?? "unknown"}`, "err");
    }
  } catch (e) {
    setResult($("save_result"), `Error: ${e.message}`, "err");
  }
  await refreshStatus();
}

async function startFullExport() {
  const result = $("full_export_result");
  setResult(result, "starting…");
  try {
    const reply = await chrome.runtime.sendMessage({ type: "start-full-export" });
    if (reply?.ok) {
      setResult(result,
        reply.done
          ? `Done — ${reply.sliceUploaded ?? 0} uploaded.`
          : `First slice processed (${reply.sliceUploaded ?? 0} uploaded). Subsequent slices run every minute in the background.`,
        "ok"
      );
    } else {
      setResult(result, `Failed: ${reply?.reason ?? "unknown"}`, "err");
    }
  } catch (e) {
    setResult(result, `Error: ${e.message}`, "err");
  }
  await refreshStatus();
}

document.addEventListener("DOMContentLoaded", async () => {
  await loadSettings();
  await refreshStatus();

  $("save").addEventListener("click", save);
  $("test_connection").addEventListener("click", testConnection);
  $("sync_now").addEventListener("click", syncNow);
  $("start_full_export").addEventListener("click", startFullExport);

  // Live refresh every 5s while page is open
  setInterval(refreshStatus, 5000);
});
