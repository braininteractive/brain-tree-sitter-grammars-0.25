// Async functions, async generators and for-await (ES2017/ES2018).

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function fetchJson(url, { retries = 3, timeout = 1_000 } = {}) {
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeout);
      const response = await fetch(url, { signal: controller.signal });
      clearTimeout(timer);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return await response.json();
    } catch (error) {
      if (attempt === retries) throw error;
      await sleep(2 ** attempt * 100);
    }
  }
}

async function* paginate(baseUrl) {
  let page = 1;
  while (true) {
    const { items, next } = await fetchJson(`${baseUrl}?page=${page}`);
    yield* items;
    if (!next) return;
    page++;
  }
}

const collect = async (iterable) => {
  const out = [];
  for await (const item of iterable) {
    out.push(item);
  }
  return out;
};

class Queue {
  #pending = [];

  async *drain() {
    while (this.#pending.length > 0) {
      yield await this.#pending.shift()();
    }
  }

  enqueue(task) {
    this.#pending.push(task);
    return this;
  }
}

const results = await Promise.allSettled([
  fetchJson('/api/a'),
  fetchJson('/api/b'),
]);

const [first, ...rest] = results.filter(({ status }) => status === 'fulfilled');
const firstValue = Promise.any([sleep(10).then(() => 1), sleep(5).then(() => 2)]);
const entries = Object.entries({ a: 1, b: 2 }).map(([k, v]) => `${k}=${v}`);
const padded = 'x'.padStart(4, '-').padEnd(8, '+');

export { collect, paginate, Queue, first, rest, firstValue, entries, padded };
