import { SOURCE_NAME } from "./constants.js";

const NON_SYNCABLE_PROTOCOLS = [
  "chrome:",
  "chrome-extension:",
  "chrome-search:",
  "chrome-untrusted:",
  "edge:",
  "about:",
  "file:",
  "view-source:",
  "javascript:",
  "data:"
];

export function isSyncableUrl(url) {
  if (!url || typeof url !== "string") return false;
  const lower = url.toLowerCase();
  return !NON_SYNCABLE_PROTOCOLS.some(p => lower.startsWith(p));
}

export function mapHistoryItemToMemex(historyItem, { clientName, clientId }) {
  // chrome.history.HistoryItem.lastVisitTime is a double in milliseconds.
  // The server expects int **seconds** to match every other client (linux
  // fish/bash/gpaste/daemon all send seconds). Convert here.
  return {
    url: historyItem.url ?? "",
    title: historyItem.title ?? "",
    visit_time: Math.floor((historyItem.lastVisitTime ?? 0) / 1000),
    visit_count: Math.floor(historyItem.visitCount ?? 1),
    source: SOURCE_NAME,
    client: clientName,
    client_id: clientId
  };
}

export function mapAndFilter(historyItems, ctx) {
  return historyItems
    .filter(h => isSyncableUrl(h.url))
    .map(h => mapHistoryItemToMemex(h, ctx));
}
