// TypeScript 5.0: ECMAScript decorators, `const` type parameters,
// `export type *`, and enums as unions.

export type * from './shapes';
export type * as Geometry from './geometry';

function loggedMethod<This, Args extends any[], Return>(
  target: (this: This, ...args: Args) => Return,
  context: ClassMethodDecoratorContext<This, (this: This, ...args: Args) => Return>,
) {
  const methodName = String(context.name);
  function replacementMethod(this: This, ...args: Args): Return {
    console.log(`LOG: Entering method '${methodName}'.`);
    const result = target.call(this, ...args);
    console.log(`LOG: Exiting method '${methodName}'.`);
    return result;
  }
  return replacementMethod;
}

function bound(_originalMethod: unknown, context: ClassMethodDecoratorContext) {
  const methodName = context.name;
  if (context.private) {
    throw new Error(`'bound' cannot decorate private properties like ${methodName as string}.`);
  }
  context.addInitializer(function (this: any) {
    this[methodName] = this[methodName].bind(this);
  });
}

function tracked<This, Value>(
  target: ClassAccessorDecoratorTarget<This, Value>,
  _context: ClassAccessorDecoratorContext<This, Value>,
): ClassAccessorDecoratorResult<This, Value> {
  return {
    get(this: This) {
      return target.get.call(this);
    },
    set(this: This, value: Value) {
      target.set.call(this, value);
    },
  };
}

const registry = {
  component: (name: string) => <T extends abstract new (...args: any) => any>(value: T, _ctx: ClassDecoratorContext<T>) => value,
};

@registry.component('greeter')
export class Greeter {
  @tracked accessor greeting = 'hello';
  @tracked static accessor instances = 0;

  constructor(public name: string) {}

  @bound
  @loggedMethod
  greet(): string {
    return `${this.greeting}, ${this.name}`;
  }

  @(registry.component('inner'))
  static create(name: string) {
    return new Greeter(name);
  }
}

declare function getNamesExactly<const T extends readonly string[]>(arg: T): T;
const names = getNamesExactly(['Alice', 'Bob', 'Eve']);

class Box<const T extends { value: unknown }> {
  constructor(readonly contents: T) {}
}

enum E {
  A = 10 * 10,
  B = 'b'.length,
  C = Math.floor(Math.random()),
}

export { names, Box, E };
