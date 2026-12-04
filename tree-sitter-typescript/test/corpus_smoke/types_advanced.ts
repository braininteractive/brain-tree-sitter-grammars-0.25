// Advanced type-level programming.

// Conditional types with `infer ... extends ...`
type FirstString<T> = T extends [infer S extends string, ...unknown[]] ? S : never;
type ElementOf<T> = T extends readonly (infer E)[] ? E : never;
type Awaited2<T> = T extends PromiseLike<infer U> ? Awaited2<U> : T;
type ReturnOf<F> = F extends (...args: any[]) => infer R ? R : never;
type NumberLike<T> = T extends `${infer N extends number}` ? N : never;

// Template literal types
type EventName<T extends string> = `on${Capitalize<T>}`;
type CssUnit = `${number}${'px' | 'em' | 'rem' | '%'}`;
type Split<S extends string, D extends string> =
  S extends `${infer Head}${D}${infer Tail}` ? [Head, ...Split<Tail, D>] : [S];
type Path = Split<'a.b.c', '.'>;

// Mapped types with `as` key remapping and modifiers
type Getters<T> = {
  [K in keyof T as `get${Capitalize<string & K>}`]: () => T[K];
};
type RemoveKind<T> = {
  [K in keyof T as Exclude<K, 'kind'>]: T[K];
};
type Mutable<T> = { -readonly [K in keyof T]-?: T[K] };
type Frozen<T> = { +readonly [K in keyof T]+?: T[K] };
type PickByValue<T, V> = { [K in keyof T as T[K] extends V ? K : never]: T[K] };

// Variance annotations
interface Producer<out T> {
  make(): T;
}
interface Consumer<in T> {
  consume(arg: T): void;
}
interface Transformer<in out T> {
  transform(arg: T): T;
}
type Mapper<in I, out O> = (input: I) => O;

// Tuples: labeled, optional and rest elements, variadic
type Point3 = [x: number, y: number, z?: number];
type Args = [first: string, ...rest: boolean[]];
type Concat<A extends unknown[], B extends unknown[]> = [...A, ...B];
type Tail<T extends readonly unknown[]> = T extends readonly [unknown, ...infer R] ? R : [];
type Opt = [string, number?, ...boolean[]];

// unique symbol, keyof/typeof, indexed access, import types
declare const brand: unique symbol;
type Branded<T, B> = T & { readonly [brand]: B };
type UserId = Branded<string, 'UserId'>;
const config = { port: 8080, host: 'localhost' } as const;
type ConfigKey = keyof typeof config;
type Port = (typeof config)['port'];
type Lazy = import('./lazy').Loader<string>;
type Ns = typeof import('./ns');

// Recursive and distributive types, NoInfer, predefined types
type DeepPartial<T> = T extends object ? { [K in keyof T]?: DeepPartial<T[K]> } : T;
type NonNull<T> = T extends null | undefined ? never : T;
type Json = string | number | boolean | null | Json[] | { [key: string]: Json };
type Fn = <T>(value: T, fallback: NoInfer<T>) => T;
type Ctor<T = object> = abstract new (...args: any[]) => T;
type Primitive = string | number | bigint | boolean | symbol | null | undefined;
type Never = never;
type Unknown = unknown;

export type {
  FirstString, ElementOf, Awaited2, ReturnOf, NumberLike, EventName, CssUnit, Path, Getters,
  RemoveKind, Mutable, Frozen, PickByValue, Producer, Consumer, Transformer, Mapper, Point3,
  Args, Concat, Tail, Opt, UserId, ConfigKey, Port, Lazy, Ns, DeepPartial, NonNull, Json, Fn,
  Ctor, Primitive, Never, Unknown,
};
