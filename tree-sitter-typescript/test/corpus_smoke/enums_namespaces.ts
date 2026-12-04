// Enums, const enums and namespaces (including merging).

export enum Direction {
  Up = 1,
  Down,
  Left,
  Right,
}

export enum LogLevel {
  Error = 'error',
  Warn = 'warn',
  Info = 'info',
}

export const enum Flags {
  None = 0,
  Read = 1 << 0,
  Write = 1 << 1,
  ReadWrite = Read | Write,
}

declare enum External {
  A,
  B,
}

enum Computed {
  Length = 'hello'.length,
  'quoted-member' = 2,
}

export namespace Validation {
  export interface StringValidator {
    isAcceptable(s: string): boolean;
  }

  const lettersRegexp = /^[A-Za-z]+$/;

  export class LettersOnlyValidator implements StringValidator {
    isAcceptable(s: string) {
      return lettersRegexp.test(s);
    }
  }

  export namespace Numbers {
    export const zip = /^[0-9]{5}$/;
  }
}

namespace Shapes.Polygons {
  export class Triangle {}
  export class Square {}
}

import Polygons = Shapes.Polygons;
const sq = new Polygons.Square();

function buildLabel(name: string): string {
  return buildLabel.prefix + name + buildLabel.suffix;
}

namespace buildLabel {
  export let suffix = '';
  export let prefix = 'Hello, ';
}

const level: LogLevel = LogLevel.Warn;
const flags = Flags.ReadWrite & ~Flags.Write;
const dir = Direction[Direction.Up];

export { sq, level, flags, dir, buildLabel, Computed };
