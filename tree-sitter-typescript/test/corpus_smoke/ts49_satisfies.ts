// TypeScript 4.9: `satisfies`, auto-accessors, `in` narrowing for unlisted properties.

type Colors = 'red' | 'green' | 'blue';
type RGB = readonly [red: number, green: number, blue: number];

const palette = {
  red: [255, 0, 0],
  green: '#00ff00',
  blue: [0, 0, 255],
} satisfies Record<Colors, string | RGB>;

const redComponent = palette.red.at(0);
const greenNormalized = palette.green.toUpperCase();

const routes = {
  home: '/',
  user: '/users/:id',
} as const satisfies Record<string, `/${string}`>;

interface Context {
  packageJSON: unknown;
}

function tryGetPackageName(context: Context): string | undefined {
  const packageJSON = context.packageJSON;
  if (packageJSON && typeof packageJSON === 'object') {
    if ('name' in packageJSON && typeof packageJSON.name === 'string') {
      return packageJSON.name;
    }
  }
  return undefined;
}

class Person {
  accessor name: string;
  static accessor count = 0;
  private accessor secret = 'hidden';

  constructor(name: string) {
    this.name = name;
    Person.count++;
  }
}

export { palette, redComponent, greenNormalized, routes, tryGetPackageName, Person };
