// TypeScript 5.3 and 5.4: import attributes, resolution-mode in import types,
// `NoInfer`, `Object.groupBy`, preserved narrowing in closures.

import config from './config.json' with { type: 'json' };
import type { Settings } from './settings' with { 'resolution-mode': 'import' };
export { default as schema } from './schema.json' with { type: 'json' };

type ESMType = import('pkg', { with: { 'resolution-mode': 'import' } }).Exported;
type CJSType = typeof import('pkg', { with: { 'resolution-mode': 'require' } });

export async function loadLocale(locale: string): Promise<Record<string, string>> {
  const mod = await import(`./locales/${locale}.json`, { with: { type: 'json' } });
  return mod.default;
}

function createStreetLight<C extends string>(colors: C[], defaultColor?: NoInfer<C>): C | undefined {
  return defaultColor ?? colors[0];
}

createStreetLight(['red', 'yellow', 'green'], 'red');

function getUrls(url: string | URL, names: string[]) {
  if (typeof url === 'string') {
    url = new URL(url);
  }
  return names.map((name) => {
    url.searchParams.set('lang', name);
    return url.toString();
  });
}

interface Employee {
  name: string;
  role: 'dev' | 'ops';
}

const employees: Employee[] = [
  { name: 'a', role: 'dev' },
  { name: 'b', role: 'ops' },
];
const byRole = Object.groupBy(employees, (e) => e.role);
const mapByRole = Map.groupBy(employees, (e) => e.role);

export type { ESMType, CJSType, Settings };
export { config, getUrls, byRole, mapByRole };
