import type { EffectsNotJudged } from '../../model/facts/run/execution';
import type { ScenarioIdentity } from '../../vocabulary/scenario-identity';
import type { ReceivedMessage } from '../systems/event-transport';
import { actsOf, type ObservationDependencies } from './install';
import { UNCALLED_GRACE_MS } from './undeclared/uncalled-stubs';
import { currentScreenReads } from '../fact-checks/screen-reads';

/** What every finding of a closing scenario reads. */
export interface ClosingScenario {
  readonly dependencies: ObservationDependencies;
  readonly scenario: ScenarioIdentity;
  /** Whether a `When` played: without it, its `Given` writes are its setting, not an undeclared effect. */
  readonly actBaselined: boolean;
  readonly checksUnseen: boolean;
  readonly received: readonly ReceivedMessage[];
}

type ClosingFinding = (closing: ClosingScenario) => void | Promise<void>;

/** Each finding read, then told its report when there is something to tell; in this order, which the reads need. */
export const CLOSING_FINDINGS: readonly ClosingFinding[] = [
  reportSilentEffects,
  reportEffectsNotJudged,
  ({ dependencies: d, scenario, actBaselined }) => reportIfAny(actBaselined ? (d.undeclaredTables?.moved() ?? []) : [], d.reportUndeclaredTables, scenario),
  reportUndeclaredCalls,
  reportOutboundCalls,
  reportStaticCalls,
  reportUnmockedQueries,
  ({ dependencies: d, scenario }) => reportIfAny(d.observation.observed(), d.reportObserved, scenario),
  ({ dependencies: d, scenario }) => reportIfAny(currentScreenReads.take(), d.reportScreenReads, scenario),
  ({ dependencies: d, scenario }) => reportIfAny(d.observation.measuredUnchanged(), d.reportUnchanged, scenario),
  // An input of the black box, not an effect.
  ({ dependencies: d, scenario }) => reportIfAny(d.observation.seededInputs(), d.reportSeeded, scenario),
  // Before the consumed inputs: a call the re-read catches counts among them, as it does when the last step re-read.
  async ({ dependencies: d, scenario }) => {
    await d.observation.rereadUncalled(UNCALLED_GRACE_MS, d.wait);
    reportIfAny(d.observation.uncalledStubs(), d.reportUncalled, scenario);
  },
  ({ dependencies: d, scenario }) => reportIfAny(d.observation.consumedInputs(), d.reportConsumed, scenario),
  ({ dependencies: d, scenario }) => reportIfAny(d.observation.outagesMet(), d.reportOutages, scenario),
  reportActBefore,
  ({ dependencies: d, scenario, received }) => reportIfAny(received, d.reportReceived, scenario),
  ({ dependencies: d, scenario }) => {
    if (d.observeSteps !== undefined) d.reportStepObservation?.(d.observeSteps.finish(), scenario);
  },
];

function reportIfAny<T>(found: readonly T[], report: ((found: readonly T[], scenario: ScenarioIdentity) => void) | undefined, scenario: ScenarioIdentity): void {
  if (found.length > 0) report?.(found, scenario);
}

/**
 * Untested state writes join the same notice, in one report: the run keeps one record per
 * scenario, and a second one would replace the unasserted message of the first.
 */
async function reportSilentEffects({ dependencies: d, scenario, checksUnseen, received }: ClosingScenario): Promise<void> {
  const silent = [...d.observation.unconsulted(), ...(await d.observation.holes())];
  if (silent.length === 0) return;
  if (received.length > 0) return d.reportOtherReactions?.(silent, scenario);
  const { holes, others } = await actsOf(d).sort(silent);
  if (others.length > 0) d.reportOtherReactions?.(others, scenario);
  if (holes.length > 0) d.report(holes, scenario, checksUnseen);
}

// Said at every closing, with no rule when the scenario is judged: under --retry it forgets the rule of a failed attempt.
function reportEffectsNotJudged(closing: ClosingScenario): void {
  closing.dependencies.reportEffectsNotJudged?.(effectsNotJudgedOf(closing), closing.scenario);
}

function effectsNotJudgedOf({ dependencies: d, actBaselined, checksUnseen, received }: ClosingScenario): EffectsNotJudged | undefined {
  if (!actBaselined) return 'noAct';
  if (received.length > 0) return 'eventReceived';
  if (!actsOf(d).attributesEffects()) return 'notOneUseCase';
  return checksUnseen ? 'formerStep' : undefined;
}

// A front's application calls by itself backends no use case aims at: its calls are said where they were seen, none
// of them a missing declaration.
function reportUndeclaredCalls({ dependencies: d, scenario, actBaselined }: ClosingScenario): void {
  if (!actBaselined) return;
  if (!actsOf(d).playedInBrowser()) return reportIfAny(d.undeclaredCalls?.moved() ?? [], d.reportUndeclaredCalls, scenario);
  const unverified = d.undeclaredCalls?.unverified?.();
  if (unverified !== undefined && Object.values(unverified).some((calls) => calls.length > 0)) d.reportUndeclaredCalls?.([], scenario, unverified);
}

function reportOutboundCalls({ dependencies: d, scenario, actBaselined }: ClosingScenario): void {
  const outboundCalls = actBaselined ? d.undeclaredCalls?.declaredCalls?.() : undefined;
  if (outboundCalls !== undefined) d.reportOutboundCalls?.(outboundCalls, scenario);
}

function reportStaticCalls({ dependencies: d, scenario, actBaselined }: ClosingScenario): void {
  const actCalls = actBaselined ? d.undeclaredCalls?.actCalls?.() : undefined;
  const staticCalls = actCalls === undefined ? undefined : d.staticMappings?.served(actCalls);
  if (staticCalls !== undefined) reportIfAny(staticCalls, d.reportStaticCalls, scenario);
}

// Said at every closing, with none when nothing was read: under --retry it forgets those of a failed attempt.
function reportUnmockedQueries({ dependencies: d, scenario, actBaselined }: ClosingScenario): void {
  d.reportUnmockedQueries?.(actBaselined ? (d.undeclaredCalls?.unmockedQueries?.() ?? []) : [], scenario);
}

/** Read once the reaction was read again, after the grace re-read: a stub its reaction called is not the act's. */
async function reportActBefore({ dependencies: d, scenario }: ClosingScenario): Promise<void> {
  await d.observation.snapshotReaction();
  const actBefore = d.observation.stubsOfTheActBefore();
  if (actBefore !== undefined) d.reportActBefore?.(actBefore, scenario);
}
