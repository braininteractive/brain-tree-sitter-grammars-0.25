// ES2025 syntax written in TypeScript.

const settings = await import('./settings.json', { with: { type: 'json' } });

export class Cache<K, V> {
  static #instances = 0;
  static {
    Cache.#instances = 0;
  }

  #store = new Map<K, V>();
  #hits = 0;

  get(key: K): V | undefined {
    const value = this.#store.get(key);
    if (value !== undefined) this.#hits++;
    return value;
  }

  set(key: K, value: V): this {
    this.#store.set(key, value);
    return this;
  }

  static isCache(value: object): value is Cache<unknown, unknown> {
    return #store in value;
  }
}

const opts: { retries?: number; verbose?: boolean; cache?: Map<string, string> | null } = {};
opts.retries ??= 3;
opts.verbose ||= false;
opts.cache &&= new Map();

const big: bigint = 9_007_199_254_740_993n;
const million = 1_000_000;
const last = [1, 2, 3].at(-1);
const name = settings?.default?.name ?? 'anonymous';
const sorted = [3, 1, 2].toSorted((a, b) => a - b);
const grouped = Object.groupBy([1, 2, 3], (n) => (n % 2 ? 'odd' : 'even'));
const unionSet = new Set([1, 2]).union(new Set([3]));
const { promise, resolve } = Promise.withResolvers<string>();
const pattern = /(?i:hello) world/v;
const meta = import.meta.url;

resolve('ok');

export { opts, big, million, last, name, sorted, grouped, unionSet, promise, pattern, meta };
