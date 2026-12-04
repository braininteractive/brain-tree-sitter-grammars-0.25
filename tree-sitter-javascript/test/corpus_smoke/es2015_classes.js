'use strict';

/**
 * A minimal event emitter.
 * @template {string} E
 */
class Emitter {
  constructor() {
    this.listeners = new Map();
  }

  /**
   * Register a listener.
   * @param {E} event
   * @param {(payload: unknown) => void} fn
   * @returns {() => void} unsubscribe callback
   */
  on(event, fn) {
    const list = this.listeners.get(event) ?? [];
    list.push(fn);
    this.listeners.set(event, list);
    return () => this.off(event, fn);
  }

  off(event, fn) {
    const list = this.listeners.get(event);
    if (!list) return;
    const i = list.indexOf(fn);
    if (i !== -1) list.splice(i, 1);
  }

  emit(event, ...args) {
    for (const fn of this.listeners.get(event) || []) {
      fn.apply(this, args);
    }
  }

  get size() {
    let n = 0;
    this.listeners.forEach((list) => { n += list.length; });
    return n;
  }

  set debug(value) {
    this._debug = Boolean(value);
  }

  static create() {
    return new this();
  }

  *[Symbol.iterator]() {
    yield* this.listeners.keys();
  }
}

class Counter extends Emitter {
  constructor(start = 0) {
    super();
    this.value = start;
  }

  increment(by = 1) {
    this.value += by;
    super.emit('change', this.value);
    return this;
  }

  toString() {
    return `Counter(${this.value})`;
  }
}

const Mixin = (Base) => class extends Base {
  describe() {
    return `${this.constructor.name}: ${String(this)}`;
  }
};

function* range(start, end, step = 1) {
  for (let i = start; i < end; i += step) {
    yield i;
  }
}

const counter = new Counter(10).increment().increment(5);
const Described = Mixin(Counter);
const total = [...range(0, 10, 2)].reduce((a, b) => a + b, 0);

label: for (const x of range(0, 3)) {
  for (const y of range(0, 3)) {
    if (x * y > 2) break label;
    if (y === x) continue label;
  }
}

switch (typeof total) {
  case 'number':
    console.log(total, counter.toString(), new Described().describe());
    break;
  default:
    throw new TypeError('unexpected');
}

try {
  JSON.parse('{');
} catch {
  console.warn('bad json');
} finally {
  console.log('done');
}

do {
  counter.increment();
} while (counter.value < 20);

var legacy = function named() { return void 0; };
delete legacy.prop;
console.log(legacy instanceof Function, 'value' in counter);
