import type { ActionCases, DomainMeasures, ProjectSnapshot, Ratio } from '../../packages/cucumber/src/workspace/history/trends/project-snapshot';

/** The source of every invented snapshot: what `--clear` removes, never a real run. */
export const FAKE_SOURCE = { kind: 'local', name: 'fake-history' } as const;

export interface FakeHistoryOptions {
  readonly days: number;
  /** The branch checked out: the present is measured there. */
  readonly current: string;
  /** On `main`, a branch invented to leave it near the end, to compare with it. */
  readonly side: string;
  /** When the branch checked out left `main`, as git says; six days before the present when unknown. */
  readonly forkAt?: number;
  /** A generator of numbers in [0, 1): seeded, the same history comes out of the same project. */
  readonly random: () => number;
}

const DAY = 24 * 60 * 60 * 1000;
const BRANCH_DAYS = 6;
const NOON = 12 * 60 * 60 * 1000;

/**
 * An invented past that ends on the project's present, on the branch checked out: the project grew towards what it
 * is now, with a dip where actions came without their cases. Near the end, a branch leaves `main`: the one checked
 * out, which reaches the present while `main` moves on a little; or, on `main`, an invented one a few scenarios ahead.
 */
export function fakeHistory(present: ProjectSnapshot, options: FakeHistoryOptions): ProjectSnapshot[] {
  const now = Date.parse(present.at);
  const forkAt = options.forkAt ?? now - BRANCH_DAYS * DAY;
  const onMain = options.current === 'main';
  const past: ProjectSnapshot[] = [];
  const today = Math.floor(now / DAY) * DAY;
  for (let day = options.days; day >= 1; day--) {
    const dayStart = today - day * DAY;
    // The first day, and the branch's first, fall at noon for every project: their curves start together.
    const pinned = day === options.days || (dayStart + NOON > forkAt && dayStart - DAY + NOON <= forkAt);
    if (!pinned && options.random() < 0.35) continue;
    const at = dayStart + (pinned ? NOON : hours(options.random));
    const branch = onMain || at <= forkAt ? 'main' : options.current;
    past.push(pastSnapshot(present, 1 - day / options.days, at, branch, options.random));
  }
  const last = { ...present, source: FAKE_SOURCE, revision: { ...present.revision, commit: commitOf(options.random), branch: options.current, dirty: false } };
  const fork = past.filter((line) => line.revision.branch === 'main').at(-1) ?? last;
  const moves = (name: string, steps: readonly number[]): ProjectSnapshot[] =>
    steps.map((step, index) => aheadOf(fork, step, Date.parse(fork.at) + (index + 1) * 1.7 * DAY, name, options.random));
  return [...past, last, ...(onMain ? moves(options.side, [1, 3, 5]) : moves('main', [1, 2]))];
}

/** The project as it was at `progress` (0 the oldest point, 1 now). */
function pastSnapshot(present: ProjectSnapshot, progress: number, at: number, branch: string, random: () => number): ProjectSnapshot {
  // Two thirds of the way, actions arrived before their cases: the case coverage dips, then recovers.
  const dip = progress > 0.62 && progress < 0.72;
  const grown = (value: number, from: number): number => Math.round(value * (from + (1 - from) * progress));
  const scenarios = Math.max(1, grown(present.measures.scenarios, 0.55));
  const actions = actionsAt(present.actions, progress, dip);
  const cases = present.measures.cases === undefined ? undefined : casesOf(actions, present.actions, present.measures.cases, progress);
  return {
    ...present,
    at: new Date(at).toISOString(),
    source: FAKE_SOURCE,
    revision: { commit: commitOf(random), branch, subject: subjectOf(random), dirty: false },
    measures: {
      scenarios,
      ...(cases !== undefined ? { cases } : {}),
      ...(present.measures.routes !== undefined ? { routes: ratioAt(present.measures.routes, progress, 0.5) } : {}),
      semanticPercent: grown(present.measures.semanticPercent, 0.45),
      ...(present.measures.semantic !== undefined ? { semantic: semanticAt(present.measures.semantic, scenarios, progress) } : {}),
    },
    domains: present.domains.map((domain) => domainAt(domain, actions, present.actions, progress)),
    actions,
    ...(present.run !== undefined ? { run: runOf(present.run, scenarios / present.measures.scenarios, scenarios, random) } : {}),
  };
}

/** A point of the branch: `step` scenarios more than where it left `main`, and a few more cases covered. */
function aheadOf(fork: ProjectSnapshot, step: number, at: number, branch: string, random: () => number): ProjectSnapshot {
  const scenarios = fork.measures.scenarios + step;
  const cases = fork.measures.cases;
  return {
    ...fork,
    at: new Date(at).toISOString(),
    revision: { commit: commitOf(random), branch, subject: subjectOf(random), dirty: false },
    measures: {
      ...fork.measures,
      scenarios,
      ...(cases !== undefined ? { cases: { covered: Math.min(cases.total, cases.covered + step), total: cases.total } } : {}),
      semanticPercent: Math.min(100, fork.measures.semanticPercent + step),
      ...(fork.measures.semantic !== undefined ? { semantic: { covered: fork.measures.semantic.covered + step, total: scenarios } } : {}),
    },
    ...(fork.run !== undefined ? { run: runOf(fork.run, scenarios / fork.measures.scenarios, scenarios, random) } : {}),
  };
}

/** The actions there were, the last ones not written yet; each covering fewer of its cases the further back. */
function actionsAt(actions: readonly ActionCases[], progress: number, dip: boolean): ActionCases[] {
  const kept = actions.slice(0, Math.max(1, Math.round(actions.length * (0.6 + 0.4 * progress))));
  return kept.map((action, index) => {
    const arrivedBare = dip && index >= kept.length - Math.max(1, Math.round(kept.length * 0.15));
    const share = arrivedBare ? 0 : 0.35 + 0.65 * progress;
    return { ...action, covered: action.covered.slice(0, Math.round(action.covered.length * share)) };
  });
}

/**
 * The cases the actions of the time cover, so that the curve and what explains it agree; when the actions expect only
 * part of the present cases, those of events or screens, they explain nothing and the coverage rises on its total.
 */
function casesOf(actions: readonly ActionCases[], presentActions: readonly ActionCases[], present: Ratio, progress: number): Ratio {
  if (expectedCount(presentActions) !== present.total) return ratioAt(present, progress, 0.4);
  return { covered: actions.reduce((sum, action) => sum + action.covered.length, 0), total: actions.reduce((sum, action) => sum + action.expected.length, 0) };
}

function semanticAt(present: Ratio, scenarios: number, progress: number): Ratio {
  const share = present.total === 0 ? 0 : present.covered / present.total;
  return { covered: Math.round(scenarios * share * (0.6 + 0.4 * progress)), total: scenarios };
}

function expectedCount(actions: readonly ActionCases[]): number {
  return actions.reduce((sum, action) => sum + action.expected.length, 0);
}

// The total stays the present one: a route added before it is attached would make the demo dip for no told reason.
function ratioAt(present: Ratio, progress: number, from: number): Ratio {
  return { covered: Math.round(present.covered * (from + (1 - from) * progress)), total: present.total };
}

function domainAt(domain: DomainMeasures, actions: readonly ActionCases[], presentActions: readonly ActionCases[], progress: number): DomainMeasures {
  const own = actions.filter((action) => action.domain === domain.domain);
  return {
    ...domain,
    scenarios: Math.max(1, Math.round(domain.scenarios * (0.5 + 0.5 * progress))),
    ...(domain.cases !== undefined ? { cases: casesOf(own, presentActions.filter((action) => action.domain === domain.domain), domain.cases, progress) } : {}),
    ...(domain.semanticPercent !== undefined ? { semanticPercent: Math.round(domain.semanticPercent * (0.45 + 0.55 * progress)) } : {}),
  };
}

function runOf(present: NonNullable<ProjectSnapshot['run']>, scale: number, scenarios: number, random: () => number): NonNullable<ProjectSnapshot['run']> {
  const failed = random() < 0.2 ? 1 + Math.floor(random() * 3) : 0;
  return { passed: scenarios - failed, failed, total: scenarios, durationMs: Math.round(present.durationMs * scale * (0.9 + random() * 0.25)) };
}

function hours(random: () => number): number {
  return (9 + random() * 9) * 60 * 60 * 1000;
}

const SUBJECTS = [
  'Cover the forbidden case of the cancellation',
  'Migrate the refund scenarios to semantic phrases',
  'Attach the routes of the stock',
  'Add the scenarios of the partial delivery',
  'Fix a flaky stub of the payment provider',
  'Cover the not found cases',
  'Name the actors of the support domain',
  'Split the order feature by action',
];

function subjectOf(random: () => number): string {
  return SUBJECTS[Math.floor(random() * SUBJECTS.length)]!;
}

function commitOf(random: () => number): string {
  return Array.from({ length: 40 }, () => Math.floor(random() * 16).toString(16)).join('');
}

/** A seeded generator (mulberry32): the same seed, the same history. */
export function seededRandom(seed: string): () => number {
  let state = [...seed].reduce((hash, character) => (Math.imul(hash, 31) + character.charCodeAt(0)) >>> 0, 0x9e3779b9);
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

/** The stack the project's last real run was played on: the pages show the points of that stack only. */
export function stackOfLastRun(runs: readonly ProjectSnapshot[]): string {
  return lastRealRun(runs)?.stack ?? '';
}

/** When the project's last real run measured it: the invented history ends there, beside the run the pages show. */
export function momentOfLastRun(runs: readonly ProjectSnapshot[]): string | undefined {
  return lastRealRun(runs)?.at;
}

function lastRealRun(runs: readonly ProjectSnapshot[]): ProjectSnapshot | undefined {
  return runs.filter((run) => run.source.name !== FAKE_SOURCE.name).sort((left, right) => left.at.localeCompare(right.at)).at(-1);
}
