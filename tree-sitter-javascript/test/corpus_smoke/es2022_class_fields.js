// ES2022: public and private class fields, private methods and accessors,
// static blocks, `#x in obj` ergonomic brand checks, top-level await.

const config = await Promise.resolve({ initial: 1 });

export class Account {
  static #instances = 0;
  static registry = new Map();
  static {
    Account.#instances = 0;
    Account.registry.set('boot', Date.now());
  }

  #balance = 0;
  owner;
  createdAt = new Date();
  ['computed' + 'Key'] = true;
  'quoted field' = 1;
  42 = 'answer';

  constructor(owner, initial = config.initial) {
    this.owner = owner;
    this.#balance = initial;
    Account.#instances++;
  }

  #validate(amount) {
    if (amount <= 0) throw new RangeError('amount must be positive');
  }

  get #formatted() {
    return `${this.owner}: ${this.#balance.toFixed(2)}`;
  }

  set #limit(value) {
    this.limit = value;
  }

  static #nextId() {
    return ++Account.#instances;
  }

  async #audit() {
    await null;
  }

  *#history() {
    yield this.#balance;
  }

  deposit(amount) {
    this.#validate(amount);
    this.#balance += amount;
    this.#limit = amount * 10;
    return this;
  }

  static isAccount(obj) {
    return #balance in obj;
  }

  static count() {
    return Account.#instances;
  }

  equals(other) {
    return #balance in other && this.#balance === other.#balance;
  }

  toString() {
    return this.#formatted;
  }
}

class Point {
  x = 0;
  y = 0;
  static ORIGIN = Object.freeze(new Point());
  static {
    Object.defineProperty(this, 'dimensions', { value: 2 });
  }
}

const a = new Account('ada', 10).deposit(5);
console.log(Account.isAccount(a), Account.isAccount({}), String(a), Point.ORIGIN);
