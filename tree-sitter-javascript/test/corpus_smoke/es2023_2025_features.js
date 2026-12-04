// ES2023-ES2025 library features used in ordinary code: change-array-by-copy,
// findLast, hashbang-free scripts, Object.groupBy, Promise.withResolvers,
// Set methods, iterator helpers, Array.fromAsync, Float16Array.

const nums = [5, 1, 4, 2, 3];
const sorted = nums.toSorted((a, b) => a - b);
const reversed = nums.toReversed();
const spliced = nums.toSpliced(1, 2, 99);
const replaced = nums.with(0, -1);
const lastEven = nums.findLast((n) => n % 2 === 0);
const lastEvenIndex = nums.findLastIndex((n) => n % 2 === 0);

const people = [
  { name: 'a', age: 21 },
  { name: 'b', age: 35 },
  { name: 'c', age: 35 },
];
const byAge = Object.groupBy(people, ({ age }) => (age > 30 ? 'senior' : 'junior'));
const mapped = Map.groupBy(people, (p) => p.age);

const { promise, resolve, reject } = Promise.withResolvers();
setTimeout(() => resolve('ok'), 0);

const evens = new Set([2, 4, 6]);
const smalls = new Set([1, 2, 3]);
const both = evens.intersection(smalls);
const either = evens.union(smalls);
const onlyEven = evens.difference(smalls);
const xor = evens.symmetricDifference(smalls);
const subset = new Set([2]).isSubsetOf(evens);

function* naturals() {
  let n = 0;
  while (true) yield n++;
}
const firstSquares = naturals()
  .map((n) => n * n)
  .filter((n) => n % 2 === 1)
  .take(5)
  .toArray();

const fromAsync = await Array.fromAsync(
  (async function* () {
    yield 1;
    yield 2;
  })(),
);

const half = new Float16Array([1.5, 2.25]);
const tryResult = await Promise.try(() => JSON.parse('{"ok":true}'));
const wellFormed = 'abc'.isWellFormed() ? 'abc'.toWellFormed() : '';
const buffer = new ArrayBuffer(8, { maxByteLength: 16 });
buffer.resize(12);

export {
  sorted, reversed, spliced, replaced, lastEven, lastEvenIndex, byAge, mapped,
  promise, reject, both, either, onlyEven, xor, subset, firstSquares, fromAsync,
  half, tryResult, wellFormed, buffer,
};
