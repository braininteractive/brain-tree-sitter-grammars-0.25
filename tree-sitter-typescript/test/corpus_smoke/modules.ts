// Module syntax: type-only imports/exports, inline `type` specifiers,
// `import = require`, `export import`, re-exports.

import type { Request, Response } from 'express';
import type DefaultType from './default-type';
import type * as Schemas from './schemas';
import { type Infer, z, type ZodType as Schema } from 'zod';
import express, { Router } from 'express';
import * as path from 'node:path';
import fs = require('node:fs');
import type os = require('node:os');
import './polyfills';

export type { Request, Response };
export type { User, Account as BankAccount } from './models';
export { type Order, createOrder } from './orders';
export * from './utils';
export * as validators from './validators';
export { default } from './app';
export { default as legacy, 'quoted name' as quoted } from './legacy';

export namespace Internal {
  export import Join = path.join;
}

const UserSchema = z.object({ id: z.string(), age: z.number().int() });
export type User2 = Infer<typeof UserSchema>;

export const router: Router = express.Router();
router.get('/health', (_req: Request, res: Response) => {
  res.json({ ok: true, cwd: path.resolve('.'), exists: fs.existsSync('.') });
});

export default function handler(schema: Schema, def: DefaultType, s: Schemas.Root, o: typeof os): void {
  void schema;
  void def;
  void s;
  void o;
}

export const enum Mode {
  Dev,
  Prod,
}
