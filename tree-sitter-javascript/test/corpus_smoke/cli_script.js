#!/usr/bin/env -S node --experimental-strip-types
'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { parseArgs } = require('node:util');

const { values, positionals } = parseArgs({
  options: {
    verbose: { type: 'boolean', short: 'v', default: false },
    out: { type: 'string', short: 'o' },
  },
  allowPositionals: true,
});

async function walk(dir, depth = 0) {
  const entries = await fs.readdir(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory() && !entry.name.startsWith('.')) {
      files.push(...(await walk(full, depth + 1)));
    } else if (entry.isFile()) {
      files.push(full);
    }
  }
  return files;
}

async function main() {
  const root = positionals[0] ?? process.cwd();
  const files = await walk(root);
  const sizes = await Promise.all(files.map(async (f) => [f, (await fs.stat(f)).size]));
  const total = sizes.reduce((sum, [, size]) => sum + size, 0);
  if (values.verbose) {
    for (const [file, size] of sizes) {
      process.stdout.write(`${size.toString().padStart(10)}  ${file}\n`);
    }
  }
  const report = JSON.stringify({ root, count: files.length, total }, null, 2);
  if (values.out) {
    await fs.writeFile(values.out, report + '\n', 'utf8');
  } else {
    console.log(report);
  }
}

module.exports = { walk };

if (require.main === module) {
  main().catch((err) => {
    console.error(err instanceof Error ? err.stack : err);
    process.exitCode = 1;
  });
}
