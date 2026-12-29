import type { AccessAttempt, PageVisit } from './pages';
import { classifyEventScenario, type EventCaseKind } from '../../events/event-kind';
import { startedByOf, type GherkinStep, type ScenarioModel } from '../../scenario-model';
import type { StartedBy } from '../../scenario-start';
import { systemsDownAmong, type SystemDown } from '../../dependencies/dependency-outage';
import { runKey, type ScenarioRun } from '../run/execution';
import { emittedEventIds } from './cross-service';
import type { OutcomeKind } from '../../../vocabulary/outcome-kind';
import type { ScenarioCase } from '../../judgements/project/cases/scenario-cases';
import type { UiCaseKind } from '../../judgements/project/cases/ui-checklists';
import type { TriggerChoice } from '../../triggers/trigger-choice';
import { measuredEffectsOf } from '../run/measured-effects';

export interface ScenarioEntry {
  /** For an Outline, the full "title [values]". */
  readonly scenario: string;
  /** What joins the scenario to its run (`scenarioKey`): file, line and the name the run gives it. */
  readonly key: string;
  /** Bounded for display; `scenario` stays the identity. */
  readonly label: string;
  readonly feature: string;
  readonly domain: string;
  readonly line: number;
  readonly actors: readonly string[];
  /** Who starts it (`startedByOf`): what the Box, the head, the map and the sequence name. Absent when it names no one and receives nothing. */
  readonly startedBy?: StartedBy;
  /** The roles a `Given.ActorHasRoles` set on purpose, by actor type: the access context. Absent when every actor keeps their default. */
  readonly rolesByActor?: Readonly<Record<string, readonly string[]>>;
  readonly actions: readonly string[];
  readonly triggerChoices?: readonly TriggerChoice[];
  /** Optional as on the model: test fixtures need not provide it. */
  readonly events?: readonly string[];
  /** Only on a scenario that receives an event (`classifyEventScenario`). */
  readonly case?: EventCaseKind;
  /** Observed at run time, for the cross-service link; empty without execution. */
  readonly emittedEvents?: readonly string[];
  /** The declared pages the scenario went through, in order (routes) — only on a front corpus with a run. */
  readonly journey?: readonly string[];
  /** The journey of each variant that replayed it with another way of doing — front corpus with a run. */
  readonly ways?: readonly { readonly way: string; readonly journey: readonly string[] }[];
  /** The pages it reached in each state of its actors — only on a front corpus with a run that measured the acts. */
  readonly visits?: readonly PageVisit[];
  /** The pages it asked for by address, and where the app took it — only on a front corpus with a run. */
  readonly access?: readonly AccessAttempt[];
  /** Each actor's authentication state as the run measured it — only on a front corpus with a run. */
  readonly acts?: readonly { readonly actor: string; readonly authenticated: boolean; readonly invalid?: string }[];
  readonly outcomes: readonly string[];
  /**
   * The cases of its action's checklist the scenario covers (`nominal`, `forbidden`…), judged under the
   * scope as the checklist counts them (`scenarioCases`), or as the screen's or the event's checklist does when no
   * request plays its use cases. Only on a scenario where an actor plays an action.
   */
  readonly cases?: readonly (OutcomeKind | UiCaseKind | EventCaseKind)[];
  /** Where its acts stood against the declared scopes and what its outcome says there — only after a run that judged them. */
  readonly scope?: ScenarioCase['scope'];
  /** Incoming dependency systems and the operations called on them — the use-case inputs. */
  readonly inputs: readonly ScenarioInput[];
  /**
   * The systems the scenario puts down, whatever role they play: a mail box it makes fail is no input, yet its
   * failure is tested. Absent from a model frozen before it: the failing inputs then tell.
   */
  readonly failures?: readonly SystemDown[];
  /** Outbound writes — the use-case outputs (side effects). */
  readonly effects: readonly ScenarioEffect[];
  /** Internal state changes (DB, cache) the scenario asserts — shown apart from third-party writes. */
  readonly stateChanges?: readonly ScenarioEffect[];
  /** Verified absences — side effects proven not to happen (shown struck through). */
  readonly absences: readonly ScenarioEffect[];
  /** Semantic-step count and total, for the "to polish" index. */
  readonly semanticSteps: number;
  readonly steps: number;
  /** The scenario's steps as written, for the Gherkin view. */
  readonly gherkin: readonly GherkinStep[];
}

export interface ScenarioInput {
  readonly system: string;
  readonly family: string;
  /** The operations called, read in clear (their description when known). */
  readonly ops: readonly string[];
  /** Whether each of `ops` reads or writes, by its label, when the declaration says it. */
  readonly kinds?: Readonly<Record<string, 'query' | 'command'>>;
  /** The key a run names each of `ops` with, by its label (`orders:cancelOrder`). */
  readonly keys?: Readonly<Record<string, string>>;
  /** Those of `ops` the scenario puts down, by their label. */
  readonly downOps?: readonly string[];
  /** What a scenario prepares of a system it also puts down, which `downOps` cannot tell: a whole outage takes all along. */
  readonly preparedOps?: readonly string[];
  /** The tables of a database it prepares. */
  readonly tables?: readonly string[];
  /** The scenario exercises this dependency in its failure mode. */
  readonly failing: boolean;
  /** Called by the reaction to an event, checked by no Then after it: another handler may have called it. */
  readonly unverifiedOrigin?: true;
}

export interface ScenarioEffect {
  readonly system: string;
  readonly family: string;
  readonly label: string;
  /** Links the tile to its payload observed at run time. */
  readonly op?: string;
  /** The runtime observable name of an internal state, which links to its diff. */
  readonly key?: string;
}

const LABEL_MAX = 80;

/**
 * An Outline whose Examples carry a large payload keeps its whole title and cuts the bracketed values in the middle:
 * rows of one outline often differ at the payload's end, which a cut at the end would make identical.
 */
export function scenarioLabel(name: string, max = LABEL_MAX): string {
  if (name.length <= max) return name;

  const open = name.indexOf(' [');
  if (open === -1 || !name.endsWith(']') || open >= max - 6) {
    return `${name.slice(0, max - 1)}…`;
  }

  const title = name.slice(0, open);
  const inner = name.slice(open + 2, -1);
  const room = max - title.length - 5; // ' [' + '…' + ']'
  const head = Math.ceil(room / 2);
  const tail = room - head;
  return `${title} [${inner.slice(0, head)}…${inner.slice(inner.length - tail)}]`;
}

/**
 * Each name's label, two different names never reading the same: a row whose middle cut reads as another's is cut
 * around the first place their values differ instead.
 */
export function distinctScenarioLabels(names: readonly string[], max = LABEL_MAX): string[] {
  const labels = names.map((name) => scenarioLabel(name, max));
  return labels.map((label, index) => {
    const name = names[index]!;
    const twins = names.filter((other, position) => other !== name && labels[position] === label);
    return twins.length === 0 ? label : (labelAroundTheDifference(name, twins, max) ?? label);
  });
}

function labelAroundTheDifference(name: string, twins: readonly string[], max: number): string | undefined {
  const open = name.indexOf(' [');
  if (open === -1 || !name.endsWith(']')) return undefined;
  const title = name.slice(0, open);
  const inner = name.slice(open + 2, -1);
  const width = max - title.length - 6;
  if (width < 4) return undefined;
  const difference = Math.min(...twins.map((twin) => firstDifferenceOf(inner, twin.slice(open + 2, -1))));
  const start = Math.max(0, Math.min(difference - Math.floor(width / 3), inner.length - width));
  const shown = inner.slice(start, start + width);
  return `${title} [${start > 0 ? '…' : ''}${shown}${start + width < inner.length ? '…' : ''}]`;
}

function firstDifferenceOf(one: string, other: string): number {
  let index = 0;
  while (index < one.length && one[index] === other[index]) index += 1;
  return index;
}

export function buildScenarios(
  models: readonly ScenarioModel[],
  domainOf: (feature: string) => string,
  execution: readonly ScenarioRun[] = [],
  emittedFrom: (effect: { readonly system: string; readonly samples: readonly string[] }) => readonly string[] = () => [],
): ScenarioEntry[] {
  const emittedByKey = new Map(
    execution.map((run) => [
      runKey(run),
      emittedEventIds(measuredEffectsOf(run), emittedFrom),
    ]),
  );
  const labels = distinctScenarioLabels(models.map((model) => model.scenario));
  return models.map((model, index) => ({
    scenario: model.scenario,
    key: model.key,
    label: labels[index] ?? scenarioLabel(model.scenario),
    feature: model.feature,
    domain: domainOf(model.feature),
    line: model.line,
    actors: model.actors,
    ...startedByFactOf(model),
    ...rolesSetOnPurposeOf(model),
    actions: model.actions,
    ...((model.triggerChoices ?? []).length > 0 ? { triggerChoices: model.triggerChoices } : {}),
    events: model.events ?? [],
        // Without a received event, the nature is an HTTP `OutcomeKind`, carried elsewhere.
    ...eventCaseOf(model),
    emittedEvents: emittedByKey.get(model.key) ?? [],
    outcomes: model.outcomes,
    inputs: inputsOf(model),
    failures: systemsDownAmong(model.dependencies),
    effects: model.writes.map((write) => ({
      system: write.system,
      family: write.family,
      label: write.label,
      ...(write.operation === undefined ? {} : { op: write.operation }),
    })),
    stateChanges: (model.stateChanges ?? []).map((change) => ({
      system: change.system,
      family: change.family,
      label: change.label,
      key: change.key,
    })),
    absences: (model.absences ?? []).map((absence) => ({
      system: absence.system,
      family: absence.family,
      label: absence.label,
    })),
    semanticSteps: model.semanticSteps ?? 0,
    steps: model.steps ?? 0,
    gherkin: (model.gherkin ?? []).map(withoutPattern),
  }));
}

/** Kept by the model file, to bring together the steps a reworded phrase plays: no page reads it, and each would carry it. */
function withoutPattern({ pattern: _pattern, ...step }: GherkinStep): GherkinStep {
  return step;
}

function eventCaseOf(model: ScenarioModel): { readonly case?: EventCaseKind } {
  const eventCase = (model.events ?? []).length > 0 ? classifyEventScenario(model) : undefined;
  return eventCase === undefined ? {} : { case: eventCase };
}

function startedByFactOf(model: ScenarioModel): Pick<ScenarioEntry, 'startedBy'> {
  const startedBy = startedByOf(model);
  return startedBy === undefined ? {} : { startedBy };
}

// A step that puts something down also names the system it applies to, by a lone variable: that prepares nothing.
function preparedOpsOf(inputDependencies: ScenarioModel['dependencies'], system: string): readonly string[] {
  const preparing = inputDependencies.filter((dependency) => {
    const namesTheSystemOnly = dependency.kind === undefined && dependency.key === undefined && !dependency.name.includes('.');
    return dependency.system === system && (dependency.tables !== undefined || (!dependency.failing && !namesTheSystemOnly));
  });
  return [...new Set(preparing.map((dependency) => dependency.description ?? dependency.name))];
}

function downOpsOf(labels: readonly string[]): Pick<ScenarioInput, 'downOps'> {
  return labels.length > 0 ? { downOps: labels } : {};
}

/**
 * The use-case inputs: dependency systems, each with the operations it answers. Decided per operation by its role
 *: an operation only written is an output, one read and written is both — its answer and its failure here.
 * An operation no declaration qualifies keeps the former rule: a system the action writes to is no input.
 * A call no mock answered is no input the scenario wrote: the Box draws it from the run.
 */
function inputsOf(model: ScenarioModel): ScenarioInput[] {
  const outputSystems = new Set(model.writes.map((write) => write.system));
  const isOutputOnly = (dependency: ScenarioModel['dependencies'][number]): boolean =>
    dependency.role === undefined ? outputSystems.has(dependency.system) : dependency.role === 'written';
  const bySystem = new Map<string, { family: string; ops: string[]; failing: boolean; kinds: Record<string, 'query' | 'command'>; keys: Record<string, string>; downOps: string[]; tables: string[] }>();
  const inputDependencies = model.dependencies.filter((dependency) => !isOutputOnly(dependency) && dependency.unmocked !== true);
  for (const dependency of inputDependencies) {
    const entry = bySystem.get(dependency.system) ?? {
      family: dependency.family ?? 'partner',
      ops: [],
      failing: false,
      kinds: {},
      keys: {},
      downOps: [],
      tables: [],
    };
    const op = dependency.description ?? dependency.name;
    if (!entry.ops.includes(op)) entry.ops.push(op);
    if (dependency.kind !== undefined) entry.kinds[op] = dependency.kind;
    if (dependency.key !== undefined) entry.keys[op] = dependency.key;
    if (dependency.failing && !entry.downOps.includes(op)) entry.downOps.push(op);
    for (const table of dependency.tables ?? []) if (!entry.tables.includes(table)) entry.tables.push(table);
    entry.failing = entry.failing || dependency.failing;
    bySystem.set(dependency.system, entry);
  }
  // An outage that names no operation is the whole system's: it puts down whatever the input keeps of it, even
  // when the system it was declared on is only written to.
  const downWhole = new Set(model.dependencies.filter((dependency) => dependency.failing && dependency.kind === undefined).map((dependency) => dependency.system));
  return [...bySystem].map(([system, { family, ops, failing, kinds, keys, downOps: downAlone, tables }]) => ({
    system,
    family,
    ops,
    failing,
    ...(Object.keys(kinds).length > 0 ? { kinds } : {}),
    ...(Object.keys(keys).length > 0 ? { keys } : {}),
    ...downOpsOf(downWhole.has(system) ? ops : downAlone),
    ...(downAlone.length > 0 || downWhole.has(system) ? { preparedOps: preparedOpsOf(inputDependencies, system) } : {}),
    ...(tables.length > 0 ? { tables } : {}),
  }));
}

function rolesSetOnPurposeOf(model: ScenarioModel): Pick<ScenarioEntry, 'rolesByActor'> {
  const explicit = model.actorSettings.filter((setting) => setting.rolesExplicit);
  return explicit.length === 0 ? {} : { rolesByActor: Object.fromEntries(explicit.map((setting) => [setting.actor, setting.roles])) };
}
