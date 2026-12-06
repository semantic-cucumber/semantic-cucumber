import type { MessageKey, Translate } from '../../i18n';
import { UNCALLED_GRACE_MS } from './undeclared/uncalled-stubs';

/** The same bound as the stubs: past it, a message is late for its scenario whatever the engine. */
export const BUS_SETTLE_BOUND_MS = UNCALLED_GRACE_MS;

/**
 * The end-of-run notice on scenarios whose buses still carried messages at the bound. Said once:
 * their last reading went ahead without them, and an effect they carry may be missing from the report.
 */
export function formatLateBuses(scenarios: readonly string[], translate: Translate<MessageKey>): string {
  if (scenarios.length === 0) return '';
  const names = scenarios.slice(0, LISTED).join(', ');
  const more = scenarios.length > LISTED ? ', …' : '';
  return `\n${translate('effects.busLate', { count: scenarios.length, boundMs: BUS_SETTLE_BOUND_MS, scenarios: `${names}${more}` })}`;
}

const LISTED = 3;
