import type { StepDeclaration } from '../../analysis/declarations/step-declarations';
import type { CheckVerb } from '../../vocabulary/steps/fact-verbs';
import type { SystemFamily } from '../../analysis/declarations/families';
import type { StepOccurrence } from '../../analysis/sources/feature-corpus';
import type { ResolvedOperation } from '../../analysis/phrases/operations';
import type { GherkinSystem } from '../scenario-model';
import type { ModelInProgress } from './model-in-progress';
import { derivedLabel } from './step-labels';
import type { SystemResolver } from './system-resolver';

/** Where an observation is recorded: the scenario's model, and the systems of the Gherkin step that makes it. */
export interface ObservationSite {
  readonly model: ModelInProgress;
  readonly resolver: SystemResolver;
  readonly declaration: StepDeclaration;
  readonly role: StepOccurrence['role'];
  /** Filled in place: the array is the one pushed into the Gherkin step. */
  readonly stepSystems: GherkinSystem[];
}

export function mergeDependency(
  model: ModelInProgress,
  resolver: SystemResolver,
  observes: string,
  system: string,
  failing: boolean,
  table?: string,
  answered = false,
): void {
  const prev = model.dependencies.get(observes);
  const resolved = resolver.operation(observes);
  const tables = table === undefined || prev?.tables?.includes(table) ? prev?.tables : [...(prev?.tables ?? []), table];
  model.dependencies.set(observes, {
    system,
    failing: (prev?.failing ?? false) || failing,
    answered: (prev?.answered ?? false) || answered,
    emits: resolver.emits(system),
    description: resolved?.description ?? prev?.description,
    family: resolver.familyOf(system).family,
    key: resolved === undefined ? prev?.key : `${resolved.system}:${resolved.operation}`,
    kind: resolved?.kind ?? prev?.kind,
    tables,
  });
}

/** The dependencies a step mocks, its own or its former body's. */
export function recordStubbedDependencies(
  model: ModelInProgress,
  resolver: SystemResolver,
  dependencies: NonNullable<StepDeclaration['deps']>,
  stepSystems: GherkinSystem[],
): void {
  for (const dependency of dependencies) {
    const system = resolver.systemOf(dependency.op);
    mergeDependency(model, resolver, dependency.op, system, dependency.failing, undefined, dependency.answered === true);
    stepSystems.push({ key: resolver.dependencyKey(dependency.op), family: resolver.familyOf(system).family });
  }
}

// In the order the step reads them: the icons of a fact follow its checks.
export function recordObservations(site: ObservationSite): void {
  const keptByTheBrowser = (observes: string): boolean => site.resolver.familyNamedBy(observes)?.family === 'storage';
  for (const { observes, reading } of observationsOf(site.declaration, keptByTheBrowser)) {
    const observation = classified(observes, reading, site);
    const alreadyRecorded = site.stepSystems.length;
    (OBSERVATION_RECORDERS[observation.kind] as ObservationRecorder<Observation>)(site, observes, observation, reading);
    if (site.role === 'outcome' && reading !== 'absence') keepReading(site.stepSystems, alreadyRecorded, reading);
  }
}

function keepReading(stepSystems: GherkinSystem[], from: number, reading: 'change' | 'state'): void {
  for (let index = from; index < stepSystems.length; index++) stepSystems[index] = { ...stepSystems[index]!, reading };
}

type Observation =
  | { readonly kind: 'absence' }
  | { readonly kind: 'command'; readonly operation: ResolvedOperation }
  | { readonly kind: 'query'; readonly operation: ResolvedOperation }
  | { readonly kind: 'outbound'; readonly family: SystemFamily }
  | { readonly kind: 'seededInput'; readonly family: SystemFamily }
  | { readonly kind: 'mentioned'; readonly family: SystemFamily }
  | { readonly kind: 'producedState'; readonly family: SystemFamily }
  | { readonly kind: 'unresolved' };

type ObservationRecorder<Kind extends Observation> = (site: ObservationSite, observes: string, observation: Kind, reading: Reading) => void;

function classified(observes: string, reading: Reading, { resolver, role }: ObservationSite): Observation {
  if (reading === 'absence') return { kind: 'absence' };
  const operation = resolver.operation(observes);
  const family = resolver.familyNamedBy(observes);
  if (operation?.kind === 'command') return { kind: 'command', operation };
  if (operation?.kind === 'query') return { kind: 'query', operation };
  if (family?.outbound === true) return { kind: 'outbound', family };
  if (family !== undefined && role === 'context') return { kind: 'seededInput', family };
  if (family !== undefined && reading === 'state' && !readByTheLibrary(family)) return { kind: 'mentioned', family };
  if (family !== undefined) return { kind: 'producedState', family };
  return { kind: 'unresolved' };
}

const OBSERVATION_RECORDERS: { readonly [Kind in Observation['kind']]: ObservationRecorder<Extract<Observation, { kind: Kind }>> } = {
  // A verified absence is a negative outcome, not a write: recorded apart so the use case shows "no X", not a blank.
  absence: ({ model, resolver, declaration, stepSystems }, observes) => {
    const resolved = resolver.operation(observes);
    const system = resolver.systemOf(observes);
    model.absences.set(observes, { system, label: derivedLabel(declaration.pattern), ...resolver.familyOf(system) });
    // Keyed by the operation when resolved: a bare system key would prefix-match every endpoint of the system.
    const absenceKey = resolved === undefined ? system : `${resolved.system}:${resolved.operation}`;
    stepSystems.push({ key: absenceKey, family: resolver.familyOf(system).family, absent: true });
  },
  command: ({ model, resolver, role, stepSystems }, observes, { operation }) => {
    // A Given that mocks a command sets the scenario up: it proves no write of the use case.
    if (role !== 'context') {
      model.writes.set(`${operation.system}.${operation.operation}`, {
        system: operation.system,
        label: operation.description,
        operation: operation.operation,
        ...resolver.familyOf(operation.system),
      });
    }
    // The same interaction seen from the Then is also a dependency, known but untested in failure until a Given breaks it.
    mergeDependency(model, resolver, observes, operation.system, false);
    stepSystems.push({ key: `${operation.system}:${operation.operation}`, family: resolver.familyOf(operation.system).family });
  },
  // A query is no side effect, but still a dependency whose unavailability counts.
  query: ({ model, resolver, stepSystems }, observes, { operation }) => {
    mergeDependency(model, resolver, observes, operation.system, false);
    stepSystems.push({ key: `${operation.system}:${operation.operation}`, family: resolver.familyOf(operation.system).family });
  },
  outbound: ({ model, resolver, role, stepSystems }, observes, { family }) => {
    const subject = messageSubjectOf(family, observes);
    // A Given writing to an outbound system, the mute of a push client for instance, sets the scenario up: the use case sends nothing.
    if (role !== 'context') recordOutboundWrite(model, family, subject);
    // Named by the system variable, the name `mailbox.fails()` also carries: it links the sending to its failure.
    mergeDependency(model, resolver, family.variable, family.system, false);
    // The runtime observable name, not the internal map key prefixed by the family.
    stepSystems.push({ key: subject === undefined ? family.system : `${family.system}:${subject}`, family: family.family });
  },
  // A state seeded in a Given is an input, not an effect: otherwise it showed as a phantom "not produced" output.
  // The step's role is the only thing telling the seed from the assertion, both using `.State`.
  seededInput: ({ model, resolver, stepSystems }, observes, { family }) => {
    mergeDependency(model, resolver, family.variable, family.system, false, sliceOf(observes));
    stepSystems.push({ key: resolver.dependencyKey(family.variable), family: family.family });
  },
  // A `.holdsIn` on a system checks the state as it stands, it measures no delta: not an effect produced,
  // and as an output tile it read "not produced" for want of a payload.
  mentioned: ({ stepSystems }, observes, { family }) => {
    const slice = sliceOf(observes);
    stepSystems.push({ key: family.system, family: family.family, mentioned: true, ...(slice === undefined ? {} : { reads: `${family.system}.${slice}` }) });
  },
  // An internal state produced: an output, so no `mergeDependency`.
  producedState: ({ model, stepSystems }, observes, { family }) => {
    const slice = sliceOf(observes);
    const key = slice === undefined ? family.system : `${family.system}.${slice}`;
    model.stateChanges.set(key, { system: family.system, label: slice ?? family.label, family: family.family, icon: family.icon, key });
    const table = wholeTableOf(family, slice);
    stepSystems.push({ key, family: family.family, ...(table === undefined ? {} : { table }) });
  },
  // Unresolved identifier: the raw key still links the icon, matched by the report on the operation name.
  unresolved: ({ model, resolver, declaration, role, stepSystems }, observes, _observation, reading) => {
    const system = resolver.systemOf(observes);
    const resolvedFamily = resolver.familyOf(system);
    const key = resolver.dependencyKey(observes);
    if (reading === 'state' && role === 'context') {
      mergeDependency(model, resolver, observes, system, false);
    } else if (reading === 'state') {
      // Without it, the cache an event reaction asserts would stay invisible.
      model.stateChanges.set(key, { system, label: derivedLabel(declaration.pattern), family: resolvedFamily.family, icon: resolvedFamily.icon, key });
    }
    stepSystems.push({ key, family: resolvedFamily.family });
  },
};

/** How a step reads what it looks at: what changed, what holds, or that nothing changed. */
type Reading = 'change' | 'state' | 'absence';

/**
 * What a step looks at, and how: each check of a `Then.Fact` by its verb, otherwise its 2nd argument or each
 * system its fact applies in, read as its head says.
 */
export function observationsOf(
  declaration: StepDeclaration,
  keptByTheBrowser: (observes: string) => boolean,
): readonly { readonly observes: string; readonly reading: Reading }[] {
  if (declaration.checks !== undefined) {
    return declaration.checks.map(({ verb, observes, absent }) => ({ observes, reading: readingOfCheck(verb, absent === true, keptByTheBrowser(observes)) }));
  }
  if (declaration.absent === true) return declaration.observes === undefined ? [] : [{ observes: declaration.observes, reading: 'absence' }];
  const reading: Reading = declaration.operation === 'State' ? 'state' : 'change';
  return [...(declaration.observes === undefined ? [] : [declaration.observes]), ...(declaration.facets ?? [])].map((observes) => ({ observes, reading }));
}

/**
 * A check whose callback asserts an absence denies a change, but for `.changedIn` on what a browser keeps: there the
 * callback runs only once the key changed, on what it keeps now, and its absence says the act emptied the key.
 * On a table the same callback runs on a delta, and an empty one is an absence.
 */
function readingOfCheck(verb: CheckVerb, absent: boolean, keptByTheBrowser: boolean): Reading {
  if (!absent) return READING_OF_VERB[verb];
  return verb === 'changedIn' && keptByTheBrowser ? 'change' : 'absence';
}

const READING_OF_VERB: Readonly<Record<CheckVerb, Reading>> = {
  changedIn: 'change',
  unchangedIn: 'absence',
  holdsIn: 'state',
  createdIn: 'change',
  updatedIn: 'change',
  removedFrom: 'change',
  requested: 'change',
  sent: 'change',
  shown: 'state',
  notCreatedIn: 'absence',
  notUpdatedIn: 'absence',
  notRemovedFrom: 'absence',
  notRequested: 'absence',
  notSent: 'absence',
  notShown: 'absence',
  appears: 'change',
  notAppears: 'absence',
  disappears: 'change',
  notDisappears: 'absence',
};

/** What a page shows is read by the library, which keeps what it saw: an output even read as a state. */
function readByTheLibrary(family: SystemFamily): boolean {
  return family.family === 'ui';
}

/** `awaitingLabel.created` of `db:shipments`, a slice of `shipments`: `db:shipments.shipments.created`. */
function wholeTableOf(family: SystemFamily, slice: string | undefined): string | undefined {
  if (slice === undefined) return undefined;
  const [sliceKey, ...facet] = slice.split('.');
  const whole = family.slices?.[sliceKey ?? ''];
  return whole === undefined ? undefined : [family.system, whole, ...facet].join('.');
}

/**
 * The slice a step observes on a system: the table of `shippingDb.tables.shipment`, the collection of
 * `catalogDb.collections.products`, the key slice of `notified.keys.notified`; none for the system itself.
 */
function recordOutboundWrite(model: ModelInProgress, family: SystemFamily, subject: string | undefined): void {
  const effect = { system: family.system, family: family.family, icon: family.icon };
  if (subject === undefined) model.writes.set(`${family.family}:${family.system}`, { ...effect, label: family.label });
  else model.writes.set(`${family.family}:${family.system}:${subject}`, { ...effect, label: subject, operation: subject });
}

function messageSubjectOf(family: SystemFamily, observes: string): string | undefined {
  const prefix = `${family.variable}.messages.`;
  return observes.startsWith(prefix) ? family.messages?.[observes.slice(prefix.length)] : undefined;
}

/** The table, the collection, the key or the store a reference reads in its system; none for the system whole. */
export function sliceOf(observes: string): string | undefined {
  const group = /\.(?:tables|collections|keys|stores)\./.exec(observes);
  return group === null ? undefined : observes.slice(group.index + group[0].length);
}
