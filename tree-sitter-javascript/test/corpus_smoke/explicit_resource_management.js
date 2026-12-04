// Explicit resource management: `using` and `await using` declarations.

class TempFile {
  constructor(path) {
    this.path = path;
  }

  [Symbol.dispose]() {
    console.log(`removing ${this.path}`);
  }
}

class Connection {
  async [Symbol.asyncDispose]() {
    await this.close();
  }

  async close() {}
}

function openTemp(name) {
  return new TempFile(`/tmp/${name}`);
}

function withTemp() {
  using file = openTemp('a.txt');
  using a = openTemp('b'), b = openTemp('c');
  using nothing = null;
  return file.path;
}

async function withConnection() {
  await using conn = new Connection();
  await using pooled = await Promise.resolve(new Connection());
  for (using item of [openTemp('x'), openTemp('y')]) {
    console.log(item.path);
  }
  for await (await using c of [new Connection()]) {
    console.log(c);
  }
}

{
  using stack = new DisposableStack();
  stack.defer(() => console.log('cleanup'));
  const res = stack.use(openTemp('z'));
  console.log(res.path);
}

// `using` remains a valid identifier in non-declaration positions.
const using = 1;
console.log(using + 1, withTemp(), withConnection());
