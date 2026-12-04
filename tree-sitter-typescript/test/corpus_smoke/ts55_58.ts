// TypeScript 5.5 - 5.8: inferred type predicates, control-flow narrowing for
// constant indexed accesses, regex syntax checks, iterator helpers,
// `--erasableSyntaxOnly`-friendly code, granular return checks.

interface Bird {
  commonName: string;
  sings(): void;
}

const birds: (Bird | undefined)[] = [];
// 5.5: `isBird` is inferred as `(bird: Bird | undefined) => bird is Bird`
const isBird = (bird: Bird | undefined) => bird !== undefined;
const realBirds = birds.filter(isBird);
realBirds.forEach((bird) => bird.sings());

function processKey(obj: Record<string, unknown>, key: string) {
  if (typeof obj[key] === 'string') {
    const str = obj[key].toUpperCase();
    return str;
  }
  return undefined;
}

// 5.5: regular expression syntax checking
const datePattern = /^(?<year>\d{4})-(?<month>\d{2})-(?<day>\d{2})$/u;
const vFlag = /[\p{L}--[a-z]]/v;
const dupNames = /(?<y>\d{4})-\d{2}|\d{2}-(?<y>\d{4})/;

// 5.6: iterator helper methods and `BuiltinIterator`
function* positiveIntegers(): Generator<number, never, unknown> {
  let i = 1;
  while (true) {
    yield i++;
  }
}

const evenSquares = positiveIntegers()
  .map((x) => x * x)
  .filter((x) => x % 2 === 0)
  .take(5)
  .toArray();

// 5.6: disallowed truthy/nullish checks would flag `if (/regex/)`;
// a normal check is fine:
if (datePattern.test('2025-01-01')) {
  console.log('match');
}

// 5.7: checks for never-initialized variables; relative import extensions
let result: number;
function compute(): number {
  result = 42;
  return result;
}

// 5.8: granular checks for branches in return expressions
declare const untypedCache: Map<any, any>;
function getUrlObject(urlString: string): URL {
  return untypedCache.has(urlString) ? untypedCache.get(urlString) : new URL(urlString);
}

export { realBirds, processKey, vFlag, dupNames, evenSquares, compute, getUrlObject };
