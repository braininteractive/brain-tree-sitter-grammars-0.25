#!/usr/bin/env -S node --experimental-strip-types
// Comments and strings in TypeScript.

/* A block comment. */

/**
 * TSDoc comment for an interface.
 *
 * @remarks
 * Uses `backticks` and {@link Formatter.format | links}.
 *
 * @typeParam T - the value type
 * @example
 * ```ts
 * const f: Formatter<number> = { format: String };
 * ```
 */
export interface Formatter<T> {
  /** Formats a value. */
  format(value: T): string; // trailing comment
}

/** @deprecated use {@link Formatter} instead */
export type OldFormatter = Formatter<string>;

const single: string = 'it\'s';
const double: string = "say \"hi\"\n\ttabbed \\ backslash";
const unicode = '\u00e9 \u{1F600} \x41';
const templ = `value: ${1 + 1} and ${`nested ${'deep'}`}`;
const multiline = `
  line one
  line two: ${single.length}
`;
const raw = String.raw`C:\path\${double}`;
const typedTag = sql<{ id: number }>`SELECT id FROM users WHERE name = ${single}`;

declare function sql<T>(strings: TemplateStringsArray, ...values: unknown[]): T[];

const regexes = [/ab+c/gi, /[/]\//u, /(?<name>\w+)\s\k<name>/];
const numbers = [0x1f, 0o17, 0b1010, 1_000_000, 1.5e-3, 10n, .5];

/*
 * Multi-line comment with code-like content:
 *   const x: number = 1; // not code
 */
export { single, double, unicode, templ, multiline, raw, typedTag, regexes, numbers };
