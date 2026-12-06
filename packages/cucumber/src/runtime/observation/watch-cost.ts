import type { MessageKey, Translate } from '../../i18n';

/** Below this share of the run, watching every declared state is not worth a word. */
const NOTICE_SHARE = 0.1;
/** Nor below this duration: a short run spends a large share on almost nothing. */
const NOTICE_MIN_MS = 1000;
/** The costliest states named — past a handful, the list stops being read. */
const NAMED_STATES = 5;

/** What is watched, known by its name: a declared state, or a table no view declares. */
interface Watched {
  readonly name: string;
}

/** The words of a notice: the declared states' by default, the undeclared tables'. */
export interface WatchCostNotice {
  readonly title: MessageKey;
  readonly untouched: MessageKey;
  readonly how: MessageKey;
}

const DECLARED_STATES_NOTICE: WatchCostNotice = {
  title: 'effects.watchCost.title',
  untouched: 'effects.watchCost.untouched',
  how: 'effects.watchCost.how',
};

export const UNDECLARED_TABLES_NOTICE: WatchCostNotice = {
  title: 'effects.undeclaredCost.title',
  untouched: 'effects.watchCost.untouched',
  how: 'effects.undeclaredCost.how',
};

/** What watching one state cost over the run, and whether an act ever wrote it. */
export interface StateWatchCost {
  readonly name: string;
  readonly ms: number;
  readonly written: boolean;
}

/**
 * What the watch on declared states costs, state by state, over the whole run.
 *
 * The time is measured rather than inferred from the number of states: a fingerprint costs a
 * fraction of a millisecond on a test table and a scan on a loaded one, so only the clock says
 * whether the default watch is too dear.
 */
export class WatchCost {
  private readonly costs = new Map<string, { ms: number; written: boolean }>();

  constructor(private readonly now: () => number = () => performance.now()) {}

  /** Runs one read of a watched state, adding its duration to the state's cost. */
  async time<T>(state: Watched, read: () => Promise<T>): Promise<T> {
    const started = this.now();
    try {
      return await read();
    } finally {
      this.entry(state).ms += this.now() - started;
    }
  }

  /** An act wrote the state: it earns its watch. */
  written(state: Watched): void {
    this.entry(state).written = true;
  }

  summary(): StateWatchCost[] {
    return [...this.costs].map(([name, cost]) => ({ name, ...cost }));
  }

  private entry(state: Watched): { ms: number; written: boolean } {
    let cost = this.costs.get(state.name);
    if (cost === undefined) this.costs.set(state.name, (cost = { ms: 0, written: false }));
    return cost;
  }
}

/**
 * The end-of-run notice when the watch costs too much, or '' when it does not.
 *
 * Says which states cost the most and which no act wrote — the ones to leave out — and how:
 * a notice that only says "too slow" leaves the reader with a search instead of a line to write.
 */
export function formatWatchCost(
  costs: readonly StateWatchCost[],
  runMs: number,
  translate: Translate<MessageKey>,
  notice: WatchCostNotice = DECLARED_STATES_NOTICE,
): string {
  const totalMs = costs.reduce((sum, cost) => sum + cost.ms, 0);
  if (totalMs < NOTICE_MIN_MS || runMs <= 0 || totalMs / runMs < NOTICE_SHARE) return '';

  const costliest = [...costs].sort((a, b) => b.ms - a.ms).slice(0, NAMED_STATES);
  const untouched = costs.filter((cost) => !cost.written).map((cost) => cost.name);
  const lines = [
    '',
    translate(notice.title, { seconds: seconds(totalMs), percent: Math.round((totalMs / runMs) * 100) }),
    '',
    ...costliest.map((cost) => `  ${cost.name}  ${translate('effects.watchCost.state', { seconds: seconds(cost.ms) })}`),
  ];
  if (untouched.length > 0) lines.push('', translate(notice.untouched, { names: untouched.join(', ') }));
  lines.push('', translate(notice.how));

  return lines.join('\n');
}

function seconds(ms: number): string {
  return (ms / 1000).toFixed(1);
}
