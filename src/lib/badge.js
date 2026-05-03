const COLORS = {
  ok: "#2e7d32",
  syncing: "#1976d2",
  error: "#c62828",
  none: [0, 0, 0, 0]
};

export async function setBadgeOk(chromeApi) {
  await chromeApi.action.setBadgeText({ text: "" });
  await chromeApi.action.setBadgeBackgroundColor({ color: COLORS.none });
}

export async function setBadgeSyncing(chromeApi) {
  await chromeApi.action.setBadgeText({ text: "…" });
  await chromeApi.action.setBadgeBackgroundColor({ color: COLORS.syncing });
}

export async function setBadgeError(chromeApi) {
  await chromeApi.action.setBadgeText({ text: "!" });
  await chromeApi.action.setBadgeBackgroundColor({ color: COLORS.error });
}
