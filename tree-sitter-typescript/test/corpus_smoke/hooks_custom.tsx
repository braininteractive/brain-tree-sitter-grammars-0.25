import { useCallback, useEffect, useMemo, useRef, useState, type DependencyList } from 'react';

type FetchState<T> =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'success'; data: T }
  | { status: 'error'; error: Error };

export function useFetch<T>(url: string, init?: RequestInit): FetchState<T> {
  const [state, setState] = useState<FetchState<T>>({ status: 'idle' });

  useEffect(() => {
    const controller = new AbortController();
    setState({ status: 'loading' });
    fetch(url, { ...init, signal: controller.signal })
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json() as Promise<T>;
      })
      .then((data) => setState({ status: 'success', data }))
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setState({ status: 'error', error: error instanceof Error ? error : new Error(String(error)) });
      });
    return () => controller.abort();
  }, [url]);

  return state;
}

export function useDebouncedValue<T>(value: T, delayMs = 300): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const id = window.setTimeout(() => setDebounced(value), delayMs);
    return () => window.clearTimeout(id);
  }, [value, delayMs]);
  return debounced;
}

export function useLocalStorage<T>(key: string, initial: T): readonly [T, (next: T | ((prev: T) => T)) => void] {
  const [value, setValue] = useState<T>(() => {
    const raw = localStorage.getItem(key);
    return raw === null ? initial : (JSON.parse(raw) as T);
  });

  const update = useCallback(
    (next: T | ((prev: T) => T)) => {
      setValue((prev) => {
        const resolved = typeof next === 'function' ? (next as (p: T) => T)(prev) : next;
        localStorage.setItem(key, JSON.stringify(resolved));
        return resolved;
      });
    },
    [key],
  );

  return [value, update] as const;
}

export function usePrevious<T>(value: T): T | undefined {
  const ref = useRef<T | undefined>(undefined);
  useEffect(() => {
    ref.current = value;
  });
  return ref.current;
}

export function useEventCallback<Args extends unknown[], R>(fn: (...args: Args) => R, deps: DependencyList = []) {
  const ref = useRef(fn);
  ref.current = fn;
  return useMemo(() => (...args: Args): R => ref.current(...args), deps);
}

export function SearchBox({ onSearch }: { onSearch: (query: string) => void }) {
  const [query, setQuery] = useLocalStorage('query', '');
  const debounced = useDebouncedValue(query);
  const previous = usePrevious(debounced);
  const results = useFetch<{ items: string[] }>(`/api/search?q=${encodeURIComponent(debounced)}`);

  useEffect(() => {
    if (previous !== debounced) onSearch(debounced);
  }, [debounced, previous, onSearch]);

  return (
    <div role="search">
      <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search&hellip;" />
      {results.status === 'loading' && <span aria-busy="true">Loading</span>}
      {results.status === 'error' && <p className="error">{results.error.message}</p>}
      {results.status === 'success' && (
        <ul>
          {results.data.items.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
