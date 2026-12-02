import { useCallback, useState } from 'react';

const PREFIX = 'volvosmart.pref.';

/** Small localStorage-backed preference hook (app-local settings only). */
export function usePreference<T>(key: string, fallback: T): [T, (value: T) => void] {
  const [value, setValue] = useState<T>(() => {
    try {
      const raw = localStorage.getItem(PREFIX + key);
      return raw === null ? fallback : (JSON.parse(raw) as T);
    } catch {
      return fallback;
    }
  });
  const set = useCallback(
    (next: T) => {
      setValue(next);
      localStorage.setItem(PREFIX + key, JSON.stringify(next));
    },
    [key],
  );
  return [value, set];
}
