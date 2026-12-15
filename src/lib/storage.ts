/**
 * Safe wrappers around localStorage / sessionStorage and window events.
 * Every persistence module in the app goes through here, so quota errors,
 * private mode and SSR are handled in exactly one place.
 */

type Area = "local" | "session";

function area(kind: Area): Storage | null {
  if (typeof window === "undefined") return null;
  try {
    return kind === "local" ? window.localStorage : window.sessionStorage;
  } catch {
    return null;
  }
}

export function readJson<T>(key: string, fallback: T, kind: Area = "local"): T {
  try {
    const raw = area(kind)?.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

/** Returns false when the write failed (quota exceeded, storage disabled…). */
export function writeJson(key: string, value: unknown, kind: Area = "local"): boolean {
  const store = area(kind);
  if (!store) return false;
  try {
    store.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function removeKey(key: string, kind: Area = "local"): void {
  try {
    area(kind)?.removeItem(key);
  } catch {
    /* storage unavailable */
  }
}

/** Reads a JSON array and drops anything that is not an array. */
export function readList<T>(key: string, kind: Area = "local"): T[] {
  const value = readJson<unknown>(key, [], kind);
  return Array.isArray(value) ? (value as T[]) : [];
}

export function emit(eventName: string): void {
  if (typeof window === "undefined") return;
  try {
    window.dispatchEvent(new Event(eventName));
  } catch {
    /* ignore */
  }
}

/** Subscribes to an app event plus the cross-tab `storage` event. Returns the unsubscribe fn. */
export function subscribe(eventNames: string[], handler: () => void): () => void {
  const names = [...eventNames, "storage"];
  for (const n of names) window.addEventListener(n, handler);
  return () => {
    for (const n of names) window.removeEventListener(n, handler);
  };
}
