// CommonJS-style declaration file using `export =` and `import = require`.

import EventEmitter = require('events');

declare class Client extends EventEmitter {
  constructor(url: string);
  connect(): Promise<void>;
}

declare namespace Client {
  interface Options {
    timeout?: number;
  }
  const defaults: Options;
}

export = Client;
