// Decorators (TC39 stage 3, 2023-05 semantics) on classes, methods,
// fields, getters/setters and auto-accessors.

function logged(value, { kind, name }) {
  if (kind === 'method') {
    return function (...args) {
      console.log(`calling ${String(name)}`);
      return value.call(this, ...args);
    };
  }
}

const bound = (value, context) => {
  context.addInitializer(function () {
    this[context.name] = this[context.name].bind(this);
  });
};

const reactive = {
  track: (opts) => (value, context) => value,
};

@logged
class Plain {}

@reactive.track({ deep: true })
export class Store {
  @logged
  static create() {
    return new Store();
  }

  @bound
  @logged
  handle(event) {
    return event.type;
  }

  @reactive.track()
  state = {};

  @logged
  get size() {
    return Object.keys(this.state).length;
  }

  @logged
  set size(_value) {}

  @logged
  #secret() {}

  @logged
  async load() {}

  @logged
  *items() {}

  @logged
  accessor count = 0;

  @reactive.track()
  static accessor #cache = new Map();

  @(reactive.track({ shallow: true }))
  accessor items2 = [];

  // `accessor` is still an ordinary member name.
  accessor = 'plain field';
}

export default @logged class Defaulted {}

const Anonymous = @logged class {};

@(reactive.track({ deep: false }))
class Parenthesized {}

export @logged class AfterExport {}
