// TypeScript 5.2: `using` / `await using` declarations and decorator metadata.

class TempFile implements Disposable {
  #path: string;

  constructor(path: string) {
    this.#path = path;
  }

  get path(): string {
    return this.#path;
  }

  [Symbol.dispose](): void {
    console.log(`deleting ${this.#path}`);
  }
}

class Database implements AsyncDisposable {
  async query<T>(sql: string): Promise<T[]> {
    return [] as T[];
  }

  async [Symbol.asyncDispose](): Promise<void> {
    await Promise.resolve();
  }
}

export function processFile(): number {
  using file = new TempFile('/tmp/data.txt');
  using a = new TempFile('a'), b = new TempFile('b');
  using maybe: Disposable | null = null;
  return file.path.length + a.path.length + b.path.length;
}

export async function report(): Promise<void> {
  await using db = new Database();
  await using cache: AsyncDisposable = new Database();
  const rows = await db.query<{ id: number }>('SELECT id FROM t');
  for (using entry of rows.map((row) => new TempFile(String(row.id)))) {
    console.log(entry.path);
  }
  for await (await using conn of [new Database()]) {
    await conn.query('SELECT 1');
  }
  {
    using stack = new DisposableStack();
    stack.defer(() => console.log('done'));
  }
  void cache;
}

interface Context {
  name: string;
  metadata: Record<PropertyKey, unknown>;
}

function setMetadata(_target: unknown, context: Context) {
  context.metadata[context.name] = true;
}

class SomeClass {
  @setMetadata
  foo = 123;

  @setMetadata
  accessor bar = 'hello!';

  @setMetadata
  baz() {}
}

const ourMetadata = SomeClass[Symbol.metadata];
export { ourMetadata };
