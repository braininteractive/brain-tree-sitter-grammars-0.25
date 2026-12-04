// Functions and generics: overloads, constraints, defaults, type guards,
// assertion functions, `this` parameters, generic arrows.

export function parse(input: string): number;
export function parse(input: string[]): number[];
export function parse(input: string | string[]): number | number[] {
  return Array.isArray(input) ? input.map(Number) : Number(input);
}

export function isString(value: unknown): value is string {
  return typeof value === 'string';
}

export function assert(condition: unknown, message = 'assertion failed'): asserts condition {
  if (!condition) throw new Error(message);
}

export function assertIsDefined<T>(value: T): asserts value is NonNullable<T> {
  if (value === undefined || value === null) {
    throw new TypeError('value is not defined');
  }
}

function getProperty<T, K extends keyof T>(obj: T, key: K): T[K] {
  return obj[key];
}

function merge<A extends object, B extends object = {}>(a: A, b?: B): A & B {
  return { ...a, ...(b ?? ({} as B)) };
}

const identity = <T>(value: T): T => value;
const pair = <K extends PropertyKey, V>(key: K, value: V): [K, V] => [key, value];
const asyncMap = async <T, U>(items: readonly T[], fn: (item: T, index: number) => Promise<U>): Promise<U[]> =>
  Promise.all(items.map(fn));

function onClick(this: HTMLElement, event: MouseEvent): void {
  this.classList.toggle('active', event.shiftKey);
}

function* idGenerator(prefix = 'id'): Generator<string, void, number | undefined> {
  let i = 0;
  while (true) {
    const step = yield `${prefix}-${i}`;
    i += step ?? 1;
  }
}

type Reducer<S, A extends { type: string }> = (state: S, action: A) => S;

const counter: Reducer<number, { type: 'inc' } | { type: 'add'; amount: number }> = (state, action) => {
  switch (action.type) {
    case 'inc':
      return state + 1;
    case 'add':
      return state + action.amount;
    default: {
      const exhaustive: never = action;
      return exhaustive;
    }
  }
};

let definite!: string;
const maybe = document.querySelector<HTMLInputElement>('#name')!.value;
const casted = <unknown>maybe as string;
const instantiated = getProperty<{ a: number }, 'a'>;

export { getProperty, merge, identity, pair, asyncMap, onClick, idGenerator, counter, definite, casted, instantiated };
