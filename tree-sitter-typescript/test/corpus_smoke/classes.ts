// Classes: abstract members, parameter properties, override, overloads,
// index signatures, private names, static blocks.

export abstract class Shape {
  static #count = 0;
  static {
    Shape.#count = 0;
  }

  [key: string]: unknown;

  protected abstract readonly kind: string;
  abstract area(): number;
  abstract get perimeter(): number;

  constructor(protected readonly id: string = `shape-${++Shape.#count}`) {}

  describe(): string {
    return `${this.kind}#${this.id}: ${this.area().toFixed(2)}`;
  }

  static get count(): number {
    return Shape.#count;
  }
}

export class Circle extends Shape {
  protected override readonly kind = 'circle';
  #radius: number;

  constructor(radius: number);
  constructor(radius: string, id: string);
  constructor(radius: number | string, id?: string) {
    super(id);
    this.#radius = typeof radius === 'string' ? Number.parseFloat(radius) : radius;
  }

  override area(): number {
    return Math.PI * this.#radius ** 2;
  }

  override get perimeter(): number {
    return 2 * Math.PI * this.#radius;
  }

  static isCircle(value: unknown): value is Circle {
    return typeof value === 'object' && value !== null && #radius in value;
  }
}

interface Comparable<T> {
  compareTo(other: T): number;
}

export class Version implements Comparable<Version>, Iterable<number> {
  declare readonly brand: 'version';
  private static readonly pattern = /^(\d+)\.(\d+)\.(\d+)$/;
  public major!: number;
  minor = 0;
  patch?: number;

  constructor(
    public readonly raw: string,
    private readonly strict = false,
  ) {
    const match = Version.pattern.exec(raw);
    if (!match && this.strict) throw new Error(`invalid version ${raw}`);
    [this.major, this.minor, this.patch] = (match?.slice(1) ?? ['0', '0', '0']).map(Number);
  }

  compareTo(other: Version): number {
    return this.major - other.major || this.minor - other.minor || (this.patch ?? 0) - (other.patch ?? 0);
  }

  *[Symbol.iterator](): Iterator<number> {
    yield this.major;
    yield this.minor;
    yield this.patch ?? 0;
  }

  protected async load<T>(this: Version, loader: () => Promise<T>): Promise<T> {
    return await loader();
  }

  public toJSON(): string {
    return this.raw;
  }
}

type Constructor<T = {}> = new (...args: any[]) => T;

export function Timestamped<TBase extends Constructor>(Base: TBase) {
  return class extends Base {
    timestamp = Date.now();
  };
}

export const TimestampedVersion = Timestamped(Version);
