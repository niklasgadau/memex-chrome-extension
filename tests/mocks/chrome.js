export function createChromeMock({ storage = {}, historyItems = [] } = {}) {
  const state = {
    storage: { ...storage },
    historyItems: [...historyItems],
    alarms: new Map(),
    badgeText: "",
    badgeColor: null,
    optionsPageOpened: 0,
    permissionsGranted: new Set()
  };

  const listeners = {
    onAlarm: [],
    onInstalled: [],
    onStartup: [],
    onMessage: [],
    onActionClicked: []
  };

  const chromeApi = {
    storage: {
      local: {
        async get(keys) {
          if (keys === null || keys === undefined) {
            return { ...state.storage };
          }
          if (typeof keys === "string") {
            return keys in state.storage ? { [keys]: state.storage[keys] } : {};
          }
          if (Array.isArray(keys)) {
            const out = {};
            for (const k of keys) {
              if (k in state.storage) out[k] = state.storage[k];
            }
            return out;
          }
          if (typeof keys === "object") {
            const out = {};
            for (const [k, def] of Object.entries(keys)) {
              out[k] = k in state.storage ? state.storage[k] : def;
            }
            return out;
          }
          return {};
        },
        async set(values) {
          Object.assign(state.storage, values);
        },
        async remove(keys) {
          const list = Array.isArray(keys) ? keys : [keys];
          for (const k of list) delete state.storage[k];
        }
      }
    },
    history: {
      async search({ text = "", startTime = 0, endTime = Date.now(), maxResults = 100 } = {}) {
        return state.historyItems
          .filter(h =>
            (h.lastVisitTime ?? 0) >= startTime &&
            (h.lastVisitTime ?? 0) < endTime &&
            (text === "" || (h.title ?? "").includes(text) || (h.url ?? "").includes(text))
          )
          .slice(0, maxResults);
      }
    },
    alarms: {
      async create(name, alarmInfo) {
        state.alarms.set(name, { name, ...alarmInfo });
      },
      async get(name) {
        return state.alarms.get(name) ?? null;
      },
      async getAll() {
        return [...state.alarms.values()];
      },
      async clear(name) {
        return state.alarms.delete(name);
      },
      onAlarm: {
        addListener(fn) { listeners.onAlarm.push(fn); }
      }
    },
    action: {
      async setBadgeText({ text }) { state.badgeText = text ?? ""; },
      async setBadgeBackgroundColor({ color }) { state.badgeColor = color ?? null; },
      onClicked: {
        addListener(fn) { listeners.onActionClicked.push(fn); }
      }
    },
    runtime: {
      async openOptionsPage() { state.optionsPageOpened++; },
      onInstalled: {
        addListener(fn) { listeners.onInstalled.push(fn); }
      },
      onStartup: {
        addListener(fn) { listeners.onStartup.push(fn); }
      },
      onMessage: {
        addListener(fn) { listeners.onMessage.push(fn); }
      }
    },
    permissions: {
      async contains({ origins = [] }) {
        return origins.every(o => state.permissionsGranted.has(o));
      },
      async request({ origins = [] }) {
        for (const o of origins) state.permissionsGranted.add(o);
        return true;
      }
    },

    // Test helpers
    async __triggerAlarm(name) {
      const alarm = state.alarms.get(name) ?? { name };
      for (const fn of listeners.onAlarm) await fn(alarm);
    },
    async __triggerInstalled(reason = "install") {
      for (const fn of listeners.onInstalled) await fn({ reason });
    },
    async __triggerStartup() {
      for (const fn of listeners.onStartup) await fn();
    },
    async __sendMessage(message) {
      for (const fn of listeners.onMessage) {
        let respondedWith;
        const sendResponse = (val) => { respondedWith = val; };
        const result = fn(message, { id: "test-sender" }, sendResponse);
        if (result === true) {
          // Listener will call sendResponse asynchronously — wait for it.
          await new Promise(r => setTimeout(r, 10));
        }
        if (respondedWith !== undefined) return respondedWith;
      }
      return undefined;
    },
    async __triggerActionClicked(tab = { id: 1 }) {
      for (const fn of listeners.onActionClicked) await fn(tab);
    },
    __setHistoryItems(items) { state.historyItems = [...items]; },
    __getState() {
      return {
        storage: { ...state.storage },
        alarms: [...state.alarms.values()],
        badgeText: state.badgeText,
        badgeColor: state.badgeColor,
        optionsPageOpened: state.optionsPageOpened,
        permissionsGranted: [...state.permissionsGranted]
      };
    }
  };

  return chromeApi;
}
