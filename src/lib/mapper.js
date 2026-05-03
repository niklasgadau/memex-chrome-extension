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
  return {
    url: historyItem.url ?? "",
    title: historyItem.title ?? "",
    visit_time: historyItem.lastVisitTime ?? 0,
    visit_count: historyItem.visitCount ?? 1,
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
