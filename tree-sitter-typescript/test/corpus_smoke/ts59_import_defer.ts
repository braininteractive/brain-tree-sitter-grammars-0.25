// TypeScript 5.9: `import defer` (deferred module evaluation) with `--module esnext`,
// plus the module syntax it is usually combined with.

import defer * as analytics from './analytics.js';
import defer * as feature from './feature.js';
import { type Logger, createLogger } from './logger.js';
import type * as Types from './types.js';

const logger: Logger = createLogger('app');

export function track(event: string, payload: Types.Payload): void {
  // The module body of ./analytics.js runs only on first property access.
  if (payload.enabled) {
    analytics.send(event, payload);
  }
  logger.info(`tracked ${event}`);
}

export function maybeUseFeature(enabled: boolean): string | undefined {
  return enabled ? feature.render() : undefined;
}

// `defer` stays usable as an ordinary identifier.
import defer from './defer-helper.js';
const scheduled = defer(() => logger.info('later'));

export { scheduled };
