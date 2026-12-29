import { runStandingOf } from '../run/run-standing';
import type { WayCoverage, WayRuns } from './way-coverage';

/** `unproven`: no execution played the way to the end. A variant is a copy of its scenario, and stops where it stops. */
export type WayState = 'broken' | 'proven' | 'unproven';

export function wayStateOf(way: WayRuns): WayState {
  if (way.runs.some((run) => wayRunFailed(run.status))) return 'broken';
  return way.runs.some((run) => wayRunProves(run.status) && run.cutShort !== true) ? 'proven' : 'unproven';
}

/** A way of doing with the step it is a way of. */
export type StepWay = WayRuns & { readonly step: string };

/** The other ways of doing that are broken: the default way is the scenario's own run. */
export function failingWaysOf(ways: readonly WayCoverage[]): StepWay[] {
  return otherWaysOf(ways).filter((way) => wayStateOf(way) === 'broken');
}

/**
 * A step the run left out: it played none of the scenarios that go through it, by its paths, its tags, its stack or
 * a filter of the project. Its ways are neither proven nor missing, for the run had not to play them.
 */
export function stepLeftOutOfRun(step: Pick<WayCoverage, 'ways'>): boolean {
  return !step.ways.some((way) => way.isDefault && scenariosPlayedOf(way).length > 0);
}

/** The runs of a way the run held: the default way lists every scenario using its step, those the run left out too. */
export function scenariosPlayedOf(way: WayRuns): WayRuns['runs'] {
  return way.runs.filter((run) => runStandingOf(run.status) !== 'leftOut');
}

export function stoppedByRefusal(way: WayRuns): boolean {
  return way.runs.some((run) => run.cutShort === true);
}

/** A default way every scenario of which wants a refusal did what was asked of it: said, never blamed. */
export function unprovenWayIsAFault(way: WayRuns): boolean {
  return !(way.isDefault && stoppedByRefusal(way));
}

/** The other ways of doing no execution played; none without a run, which proves nothing either way, nor of a step the run left out. */
export function unprovenWaysOf(ways: readonly WayCoverage[], played: boolean): StepWay[] {
  return played ? otherWaysOf(ways.filter((step) => !stepLeftOutOfRun(step))).filter((way) => wayStateOf(way) === 'unproven') : [];
}

// Only `semantic-cucumber run` plays a way of doing other than the default one: Cucumber gives no way to add a
// scenario to its run, so `run` writes a copy of the scenario per way. A run started otherwise never plays one, which is
// no missing scenario. Under `run`, a variant the run skipped, by a hook of the project or having stopped before it, a
// variant that played its way then stopped before its checks (one stopped before its way fails, by the guard of the
// ways), or a way the run replayed in none of the scenarios it played.
export type UnprovenCause = 'outsideRun' | 'variantSkipped' | 'variantStopped' | 'cutByRefusal' | 'notReplayed';

export function unprovenCauseOf(way: WayRuns, playedOutsideRun: boolean): UnprovenCause {
  if (playedOutsideRun) return 'outsideRun';
  if (way.runs.length === 0) return 'notReplayed';
  if (stoppedByRefusal(way)) return 'cutByRefusal';
  // A variant the run skipped was never started: it stopped on nothing.
  return way.runs.every((run) => runStandingOf(run.status) === 'skipped') ? 'variantSkipped' : 'variantStopped';
}

function otherWaysOf(ways: readonly WayCoverage[]): StepWay[] {
  return ways.flatMap((step) => step.ways.filter((way) => !way.isDefault).map((way) => ({ ...way, step: step.step })));
}

export function wayRunFailed(status: string | undefined): boolean {
  return status === 'failed';
}

/** A run that passed or failed played the way; any other status stopped before it, as its scenario did. */
export function wayRunProves(status: string | undefined): boolean {
  return status === 'passed' || wayRunFailed(status);
}
