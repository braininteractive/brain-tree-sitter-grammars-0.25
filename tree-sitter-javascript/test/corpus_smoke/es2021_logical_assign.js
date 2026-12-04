// ES2021: logical assignment, numeric separators, Promise.any,
// String.prototype.replaceAll, WeakRef and FinalizationRegistry.

const options = {};
options.retries ??= 3;
options.verbose ||= false;
options.cache &&= new Map();

let counter = null;
counter ??= 0;
counter ||= 1;
counter &&= counter + 1;

const million = 1_000_000;
const bytes = 0xFF_FF_FF;
const bits = 0b1111_0000;
const octal = 0o7_7_7;
const fraction = 0.000_001;
const scientific = 1_000e-1_0;
const bigSeparated = 1_000_000_000_000n;

const ref = new WeakRef({ name: 'cached' });
const registry = new FinalizationRegistry((held) => console.log('collected', held));
registry.register(ref.deref() ?? {}, 'token');

const csv = 'a,b,c'.replaceAll(',', ';');
const first = await Promise.any([
  Promise.reject(new Error('no')),
  Promise.resolve('yes'),
]).catch((e) => (e instanceof AggregateError ? e.errors : e));

// ES2022 helpers commonly used alongside
const last = [1, 2, 3].at(-1);
const own = Object.hasOwn(options, 'retries');
const err = new Error('wrapped', { cause: first });

export { million, bytes, bits, octal, fraction, scientific, bigSeparated, csv, last, own, err, counter };
