#!/usr/bin/env node
// Line comment after the hashbang.

/* Block comment on one line. */

/*
 * Multi-line block comment
 * with leading stars.
 */

/**
 * JSDoc block for a function.
 *
 * @param {string} a - first operand
 * @param {number} [b=1] - optional operand
 * @returns {Promise<string>} the result
 * @throws {TypeError} when `a` is not a string
 * @example
 *   await combine('x', 2);
 * @see {@link https://example.com/docs|docs}
 */
async function combine(a, b = 1) {
  return a.repeat(b); // trailing line comment
}

/** @type {Map<string, number>} */
const cache = new Map();

/** @typedef {{ id: number, name: string }} User */

/**
 * @callback Visitor
 * @param {User} user
 * @returns {void}
 */

const value = /* inline */ 42 /* another */ + 1;
const obj = {
  // comment inside object
  key: 'value', /* after a property */
  /** doc on a method */
  method() {},
};

function f(/* no params */) {}

const arr = [
  1, // one
  2, /* two */
  3,
];

/* comment with a regex-looking /pattern/ and a "string" */
// comment with a template `${x}`

/**/
/***/

export { combine, cache, value, obj, f, arr };
