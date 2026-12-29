import type { UseCaseCases, ProjectSnapshot, Ratio } from './project-snapshot';
import { percentOf, pointsBetween } from '../../../model/judgements/project/coverage/percent';

/** How much a domain moved, by the measure its change speaks of. */
export interface DomainMove {
  readonly domain: string;
  readonly change: number;
}

/** The cases an action gained, or lost. */
export interface UseCaseCasesMove {
  readonly action: string;
  readonly cases: readonly string[];
}

/** What moved between two snapshots, each with what explains it; nothing that did not move. */
export type Change =
  | { readonly kind: 'cases'; readonly from: Ratio; readonly to: Ratio; readonly gained: readonly UseCaseCasesMove[]; readonly lost: readonly UseCaseCasesMove[] }
  | { readonly kind: 'bare'; readonly action: string; readonly domain: string; readonly covered: number; readonly expected: number }
  | { readonly kind: 'scenarios'; readonly from: number; readonly to: number; readonly domains: readonly DomainMove[] }
  | { readonly kind: 'quality'; readonly from: number; readonly to: number; readonly domains: readonly DomainMove[] }
  | { readonly kind: 'routes'; readonly from: Ratio; readonly to: Ratio; readonly covered: readonly string[]; readonly uncovered: readonly string[] }
  | { readonly kind: 'attachedRoutes'; readonly from: number; readonly to: number; readonly attached: readonly string[]; readonly detached: readonly string[] }
  | { readonly kind: 'green'; readonly from: number; readonly to: number }
  | { readonly kind: 'duration'; readonly from: number; readonly to: number };

/**
 * What changed from `before` to `after`, the most telling first: the cases, the actions that came without theirs,
 * the scenarios, the migration, the routes, then the run. The run's measures only compare between snapshots of one
 * source: two machines' durations say nothing of the code.
 */
export function changesBetween(before: ProjectSnapshot, after: ProjectSnapshot): Change[] {
  const changes: Change[] = [];
  const cases = casesChange(before, after);
  if (cases !== undefined) changes.push(cases);
  changes.push(...bareActions(before, after));
  if (after.measures.scenarios !== before.measures.scenarios) {
    changes.push({ kind: 'scenarios', from: before.measures.scenarios, to: after.measures.scenarios, domains: domainMoves(before, after, (domain) => domain.scenarios) });
  }
  if (after.measures.semanticPercent !== before.measures.semanticPercent) {
    changes.push({ kind: 'quality', from: before.measures.semanticPercent, to: after.measures.semanticPercent, domains: domainMoves(before, after, (domain) => domain.semanticPercent) });
  }
  const routes = routesChange(before, after);
  if (routes !== undefined) changes.push(routes);
  const attached = attachedRoutesChange(before, after);
  if (attached !== undefined) changes.push(attached);
  changes.push(...runChanges(before, after));
  return changes;
}

function casesChange(before: ProjectSnapshot, after: ProjectSnapshot): Change | undefined {
  const from = before.measures.cases;
  const to = after.measures.cases;
  if (from === undefined || to === undefined || (from.covered === to.covered && from.total === to.total)) return undefined;
  const formerly = new Map(before.useCases.map((action) => [action.name, action]));
  const now = new Map(after.useCases.map((action) => [action.name, action]));
  // A new action's cases are told by `bare` when some are missing; covered from the start, they are gained here.
  const gained = after.useCases.flatMap((action) => moved(action.name, action.covered, formerly.get(action.name)?.covered ?? []));
  const lost = before.useCases.flatMap((action) => (now.has(action.name) ? moved(action.name, action.covered, now.get(action.name)!.covered) : []));
  return { kind: 'cases', from, to, gained: biggestFirst(gained), lost: biggestFirst(lost) };
}

function moved(action: string, these: readonly string[], those: readonly string[]): UseCaseCasesMove[] {
  const cases = these.filter((kind) => !those.includes(kind));
  return cases.length === 0 ? [] : [{ action, cases }];
}

function biggestFirst(moves: UseCaseCasesMove[]): UseCaseCasesMove[] {
  return moves.sort((left, right) => right.cases.length - left.cases.length || left.action.localeCompare(right.action));
}

/** The actions that appeared without all their cases: what brings a case coverage down while the project grows. */
function bareActions(before: ProjectSnapshot, after: ProjectSnapshot): Change[] {
  const known = new Set(before.useCases.map((action) => action.name));
  return after.useCases
    .filter((action: UseCaseCases) => !known.has(action.name) && action.covered.length < action.expected.length)
    .sort((left, right) => left.covered.length / left.expected.length - right.covered.length / right.expected.length)
    .map((action) => ({ kind: 'bare' as const, action: action.name, domain: action.domain, covered: action.covered.length, expected: action.expected.length }));
}

/** The domains that moved by `measure`, the biggest move first. */
function domainMoves(before: ProjectSnapshot, after: ProjectSnapshot, measure: (domain: ProjectSnapshot['domains'][number]) => number | undefined): DomainMove[] {
  const formerly = new Map(before.domains.map((domain) => [domain.domain, measure(domain)]));
  return after.domains
    .map((domain) => ({ domain: domain.domain, change: pointsBetween(formerly.get(domain.domain) ?? 0, measure(domain) ?? 0) }))
    .filter((move) => move.change !== 0)
    .sort((left, right) => Math.abs(right.change) - Math.abs(left.change) || left.domain.localeCompare(right.domain));
}

function routesChange(before: ProjectSnapshot, after: ProjectSnapshot): Change | undefined {
  const from = before.measures.routes;
  const to = after.measures.routes;
  if (from === undefined || to === undefined || (from.covered === to.covered && from.total === to.total)) return undefined;
  const { gained, lost } = listMoves(before.coveredRoutes, after.coveredRoutes);
  return { kind: 'routes', from, to, covered: gained, uncovered: lost };
}

function attachedRoutesChange(before: ProjectSnapshot, after: ProjectSnapshot): Change | undefined {
  if (before.attachedRoutes === undefined || after.attachedRoutes === undefined) return undefined;
  const { gained, lost } = listMoves(before.attachedRoutes, after.attachedRoutes);
  if (gained.length === 0 && lost.length === 0) return undefined;
  return { kind: 'attachedRoutes', from: before.attachedRoutes.length, to: after.attachedRoutes.length, attached: gained, detached: lost };
}

// A snapshot taken before the routes were named would make every route of the other look moved.
function listMoves(before: readonly string[] | undefined, after: readonly string[] | undefined): { gained: string[]; lost: string[] } {
  if (before === undefined || after === undefined) return { gained: [], lost: [] };
  return { gained: after.filter((route) => !before.includes(route)), lost: before.filter((route) => !after.includes(route)) };
}

function runChanges(before: ProjectSnapshot, after: ProjectSnapshot): Change[] {
  const sameSource = before.measuredBy.kind === after.measuredBy.kind && before.measuredBy.id === after.measuredBy.id;
  if (!sameSource || before.run === undefined || after.run === undefined || before.run.total === 0 || after.run.total === 0) return [];
  const changes: Change[] = [];
  const green = (run: NonNullable<ProjectSnapshot['run']>): number => percentOf(run.passed, run.total);
  if (green(before.run) !== green(after.run)) changes.push({ kind: 'green', from: green(before.run), to: green(after.run) });
  const seconds = (run: NonNullable<ProjectSnapshot['run']>): number => Math.round(run.durationMs / 100) / 10;
  if (seconds(before.run) !== seconds(after.run)) changes.push({ kind: 'duration', from: seconds(before.run), to: seconds(after.run) });
  return changes;
}
