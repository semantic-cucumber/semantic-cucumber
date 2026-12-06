import type { MessageKey } from '../../../../i18n/catalogs';
import type { Translate } from '../../../../i18n/translate';

/** Past this share of its usual duration, a start is said to be longer than usual: time to look at its log. */
const SLOWER_THAN_USUAL = 1.5;

/** Where a phase measured by time alone stops while it lasts: the bar never claims a phase done before it is. */
const TIMED_PHASE_CAP = 0.95;

/** When a phase has no history, the share of the bar each would take. */
const DEFAULT_SHARES: Readonly<Record<string, number>> = {
  up: 25,
  scenarios: 65,
  down: 10,
};

/** The words the bar of a run says, in the page's language, their parameters kept between braces. */
export interface RunProgressText {
  readonly up: string;
  readonly scenarios: string;
  readonly down: string;
  readonly remaining: string;
  readonly slower: string;
  readonly stoppedAfter: string;
  readonly stoppedAfterOf: string;
}

/** The words of the bar, said in the page's language, their parameters kept between braces. */
export function runProgressTextOf(translate: Translate<MessageKey>): RunProgressText {
  return {
    up: translate('splash.progress.up'),
    scenarios: translate('splash.progress.scenarios', { done: '{done}', total: '{total}' }),
    down: translate('splash.progress.down'),
    remaining: translate('splash.progress.remaining', { time: '{time}' }),
    slower: translate('splash.progress.slower'),
    stoppedAfter: translate('splash.progress.stoppedAfter', { elapsed: '{elapsed}' }),
    stoppedAfterOf: translate('splash.progress.stoppedAfterOf', { elapsed: '{elapsed}', expected: '{expected}' }),
  };
}

/** The phases the run will go through and how long each usually takes, as the run announces them. */
export interface ProgressPlan {
  readonly phases: readonly string[];
  readonly expected: Readonly<Record<string, number | undefined>>;
  readonly at?: number;
}

/** The scenarios the run announces, and what each weighs. */
export interface ProgressScenarios {
  readonly total: number;
  readonly weights: Readonly<Record<string, number>>;
  readonly fallback?: number;
  readonly weight: number;
}

/** What the bar's script holds of the run. */
export interface ProgressState {
  readonly plan: ProgressPlan;
  readonly current: string | null;
  readonly since: number;
  readonly startedAt: number;
  readonly done: number;
  readonly doneWeight: number;
  readonly scenarios: ProgressScenarios | null;
  readonly reached: Readonly<Record<string, number>>;
}

export interface ProgressSegment {
  readonly phase: string;
  readonly width: number;
  readonly pulse: boolean;
}

/** What the bar shows at a moment: the segment of the phase going on, its caption and the time left. */
export interface ProgressScreen {
  readonly current: ProgressSegment | null;
  readonly reached: Readonly<Record<string, number>>;
  readonly caption: string;
  readonly left: string;
}

export interface ProgressStop {
  readonly caption: string | null;
  readonly left: string;
}

export function progressSharesOf(plan: ProgressPlan): Record<string, number> {
  const sized = plan.phases.every((phase) => plan.expected[phase] !== undefined);
  return Object.fromEntries(plan.phases.map((phase) => [phase, sized ? Math.max(plan.expected[phase]!, 1) : DEFAULT_SHARES[phase]!]));
}

export function progressDurationSaid(ms: number): string {
  const seconds = Math.max(0, Math.round(ms / 1000));
  if (seconds === 0) return '< 1 s';
  if (seconds < 60) return seconds + ' s';
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return rest === 0 ? minutes + ' min' : minutes + ' min ' + (rest < 10 ? '0' : '') + rest;
}

export function progressApproximately(ms: number): string {
  return ms < 60000 ? progressDurationSaid(Math.ceil(ms / 10000) * 10000) : Math.round(ms / 60000) + ' min';
}

export function progressFractionOf(state: ProgressState, phase: string, now: number): number | null {
  if (phase === 'scenarios') {
    const scenarios = state.scenarios;
    if (!scenarios || scenarios.total === 0) return 0;
    return scenarios.weight ? Math.min(1, state.doneWeight / scenarios.weight) : Math.min(1, state.done / scenarios.total);
  }
  const expected = state.plan.expected[phase];
  return expected === undefined ? null : Math.min(TIMED_PHASE_CAP, (now - state.since) / expected);
}

export function runProgressScreenOf(state: ProgressState, now: number, words: RunProgressText): ProgressScreen {
  const plan = state.plan;
  const current = state.current;
  let reached = state.reached;
  let segment: ProgressSegment | null = null;
  if (current !== null) {
    const share = progressFractionOf(state, current, now);
    // The bar never goes back: an estimate exceeded holds, it does not recede.
    if (share !== null)
      reached = {
        ...reached,
        [current]: Math.max(reached[current] || 0, share),
      };
    segment = {
      phase: current,
      width: share === null ? 0 : reached[current]! * 100,
      pulse: share === null,
    };
  }
  const expected = current === null ? undefined : plan.expected[current];
  const said = (current === null ? '' : (words as unknown as Record<string, string>)[current]) || '';
  const caption =
    current === 'scenarios'
      ? words.scenarios.replace('{done}', String(state.done)).replace('{total}', state.scenarios ? String(state.scenarios.total) : '?')
      : current === 'up' && expected !== undefined && now - state.since > expected * SLOWER_THAN_USUAL
        ? said + ' — ' + words.slower
        : said;
  let left = '';
  if (plan.phases.every((phase) => plan.expected[phase] !== undefined)) {
    let time = 0;
    let after = false;
    for (const phase of plan.phases) {
      const phaseExpected = plan.expected[phase]!;
      if (phase === current) {
        after = true;
        time += phaseExpected * (1 - (progressFractionOf(state, phase, now) || 0));
      } else if (after) time += phaseExpected;
    }
    left = words.remaining.replace('{time}', progressApproximately(time));
  }
  return { current: segment, reached, caption, left };
}

export function runProgressStopOf(state: ProgressState, now: number, words: RunProgressText, failed: boolean): ProgressStop {
  const elapsed = progressDurationSaid(now - state.startedAt);
  if (!failed)
    return {
      caption: '',
      left: words.stoppedAfter.replace('{elapsed}', elapsed),
    };
  const plan = state.plan;
  const known = plan.phases.every((phase) => plan.expected[phase] !== undefined);
  const expected = known ? plan.phases.reduce((total, phase) => total + plan.expected[phase]!, 0) : null;
  return {
    caption: null,
    left:
      expected === null
        ? words.stoppedAfter.replace('{elapsed}', elapsed)
        : words.stoppedAfterOf.replace('{elapsed}', elapsed).replace('{expected}', progressApproximately(expected)),
  };
}

export function progressScenarioWeightOf(scenarios: ProgressScenarios, name: string): number {
  return scenarios.weights[name] !== undefined ? scenarios.weights[name]! : scenarios.fallback || 0;
}
