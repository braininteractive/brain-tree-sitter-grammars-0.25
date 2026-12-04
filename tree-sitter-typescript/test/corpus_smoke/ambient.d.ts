// Declaration file: ambient modules, globals, namespaces, `export =`.

/// <reference types="node" />
/// <reference path="./globals.d.ts" />

declare module 'my-lib' {
  export interface Options {
    verbose?: boolean;
    retries: number;
  }

  export function init(options?: Options): void;
  export function init(callback: () => void): void;

  export const version: string;
  const lib: { init: typeof init };
  export default lib;
}

declare module '*.svg' {
  const content: string;
  export default content;
}

declare module 'side-effect-only';

declare global {
  interface Window {
    __APP_STATE__: Record<string, unknown>;
  }

  interface Array<T> {
    last(): T | undefined;
  }

  var __DEV__: boolean;

  namespace NodeJS {
    interface ProcessEnv {
      readonly NODE_ENV: 'development' | 'production' | 'test';
    }
  }
}

declare namespace Express {
  export interface Request {
    user?: { id: string };
  }
}

declare function greet(name: string): string;
declare let counter: number;
declare const VERSION: string;
declare class Widget<T = unknown> {
  constructor(el: HTMLElement);
  readonly value: T;
  static create(): Widget;
  render(): void;
  protected onMount?(): void;
}

declare abstract class Base {
  abstract run(): Promise<void>;
}

export type Handler<E extends Event = Event> = (event: E) => void | Promise<void>;
export interface Plugin {
  name: string;
  setup(api: PluginApi): void;
}
export declare function definePlugin(plugin: Plugin): Plugin;

interface PluginApi {
  on<K extends keyof WindowEventMap>(type: K, handler: Handler<WindowEventMap[K]>): () => void;
}

export as namespace MyLibrary;
