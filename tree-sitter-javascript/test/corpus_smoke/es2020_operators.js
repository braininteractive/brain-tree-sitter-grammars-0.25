// ES2020: optional chaining, nullish coalescing, BigInt, dynamic import,
// import.meta, globalThis, Promise.allSettled, String.prototype.matchAll.

const config = globalThis.__CONFIG__ ?? {};
const port = config.server?.port ?? 8080;
const handler = config.hooks?.onStart?.();
const firstTag = config.tags?.[0];
const nested = config?.a?.b?.c?.(1, 2)?.d;

const big = 9007199254740993n;
const hexBig = 0x1fffffffffffffn;
const binBig = 0b1010n;
const octBig = 0o777n;
const product = big * 2n + BigInt(Number.MAX_SAFE_INTEGER);
const isBig = typeof product === 'bigint';

const here = new URL('.', import.meta.url);
const resolved = import.meta.resolve?.('./plugin.js');
const filename = import.meta.filename;

async function loadPlugin(name) {
  const mod = await import(`./plugins/${name}.js`);
  return mod.default ?? mod;
}

const lazy = () => import('./lazy.js').then(({ default: fn }) => fn());

const numbers = [1, 2, 3];
const maybe = numbers.find((n) => n > 5)?.toFixed(2) ?? 'none';
const exp = 2 ** 10;
let n = 5;
n **= 2;

const x = (a, b) => a?.[b] ?? (b in (a ?? {}) ? a[b] : undefined);

export { port, handler, firstTag, nested, hexBig, binBig, octBig, isBig, here, resolved, filename, loadPlugin, lazy, maybe, exp, n, x };
