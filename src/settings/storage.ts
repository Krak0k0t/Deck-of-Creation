/** localStorage that never throws (private mode, sandboxed iframes). */
export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export function memoryStorage(): KeyValueStorage {
  const map = new Map<string, string>();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => void map.set(key, value),
    removeItem: (key) => void map.delete(key),
  };
}

export function safeStorage(): KeyValueStorage {
  const fallback = memoryStorage();
  const local = (): Storage | null => {
    try {
      return globalThis.localStorage ?? null;
    } catch {
      return null;
    }
  };
  return {
    getItem(key) {
      try {
        return local()?.getItem(key) ?? fallback.getItem(key);
      } catch {
        return fallback.getItem(key);
      }
    },
    setItem(key, value) {
      fallback.setItem(key, value);
      try {
        local()?.setItem(key, value);
      } catch {
        // Quota or security errors: the in-memory copy still works this session.
      }
    },
    removeItem(key) {
      fallback.removeItem(key);
      try {
        local()?.removeItem(key);
      } catch {
        // Ignored for the same reason as above.
      }
    },
  };
}

export function readJson(storage: KeyValueStorage, key: string): unknown {
  const raw = storage.getItem(key);
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}
