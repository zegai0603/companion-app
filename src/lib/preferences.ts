import { useCallback, useEffect, useState } from "react";

/**
 * Small per-device preferences (remembered choices, last-used tabs).
 * Wrapped in try/catch because storage can be unavailable in private windows.
 */
const PREFIX = "sophos:";

/**
 * One-time move of this device's choices from the old Companion keys.
 * Remove once every device has opened Sophos at least once (from mid-2027).
 */
export const migrateCompanionStorage = (): void => {
  try {
    const store = window.localStorage;
    for (const oldKey of Object.keys(store)) {
      if (!oldKey.startsWith("companion")) continue;
      const newKey = "sophos" + oldKey.slice("companion".length);
      const value = store.getItem(oldKey);
      if (store.getItem(newKey) === null && value !== null) store.setItem(newKey, value);
      store.removeItem(oldKey);
    }
  } catch {
    // Storage unavailable: the defaults apply.
  }
};

export const readPreference = <T>(key: string, fallback: T): T => {
  try {
    const raw = window.localStorage.getItem(PREFIX + key);
    return raw === null ? fallback : (JSON.parse(raw) as T);
  } catch {
    return fallback;
  }
};

export const writePreference = <T>(key: string, value: T): void => {
  try {
    window.localStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    // The choice lasts until reload.
  }
};

/** useState that survives navigation and reloads on this device. */
export const usePreference = <T>(
  key: string,
  fallback: T
): [T, (value: T) => void] => {
  const [value, setValue] = useState<T>(() => readPreference(key, fallback));

  useEffect(() => {
    writePreference(key, value);
  }, [key, value]);

  const update = useCallback((next: T) => setValue(next), []);
  return [value, update];
};

const CATEGORY_USE_KEY = "category-use";

/** Counts how often each category is used so pickers can show favourites first. */
export const recordCategoryUse = (category: string): void => {
  const counts = readPreference<Record<string, number>>(CATEGORY_USE_KEY, {});
  counts[category] = (counts[category] ?? 0) + 1;
  writePreference(CATEGORY_USE_KEY, counts);
};

export const sortByUse = (categories: string[]): string[] => {
  const counts = readPreference<Record<string, number>>(CATEGORY_USE_KEY, {});
  return [...categories].sort(
    (first, second) =>
      (counts[second] ?? 0) - (counts[first] ?? 0) ||
      categories.indexOf(first) - categories.indexOf(second)
  );
};
