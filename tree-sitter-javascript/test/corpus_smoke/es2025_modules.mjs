// ES2025 modules: import attributes, JSON modules, string export names,
// import.meta and dynamic import with options.

import defaultExport from './module.js';
import * as utils from './utils.js';
import { a, b as bee, 'string name' as stringName } from './named.js';
import def, { c } from './mixed.js';
import def2, * as ns from './mixed2.js';
import './side-effect.js';
import config from './config.json' with { type: 'json' };
import styles from './styles.css' with { type: 'css' };
import data from "./data.json" with { type: "json", };

export * from './reexport.js';
export * as helpers from './helpers.js';
export { x, y as why } from './coords.js';
export { default } from './default.js';
export { default as Other, 'quoted export' } from './others.js';
export { default as schema } from './schema.json' with { type: 'json' };
export * as manifest from './manifest.json' with { type: 'json' };

export const version = config.version;
export let mutable = 1;
export var legacy = true;
export function greet(name) {
  return `hello, ${name}`;
}
export async function load(path) {
  const json = await import(path, { with: { type: 'json' } });
  return json.default;
}
export function* ids() {
  let i = 0;
  while (true) yield i++;
}
export class Widget {}

const local = 42;
export { local as 'non-identifier name', local as default2 };

export default function main() {
  console.log(import.meta.url, import.meta.dirname, defaultExport, utils, a, bee,
    stringName, def, c, def2, ns, styles, data);
}

if (import.meta.main) {
  main();
}

const worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
worker.postMessage({ local });
