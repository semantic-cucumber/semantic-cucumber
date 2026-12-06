import { runKeyOf } from '../../../../vocabulary/scenario-identity';
import type { ElementRun } from '../../../../model/judgements/project/element-use';
import type { ReportModel } from '../../../../model/judgements/project/model';
import { scenariosWithOneActOf } from '../../../../model/judgements/project/migration/scenarios-of-one-act';

interface SeenChange {
  readonly system: string;
  readonly systemKey?: string;
  readonly change: { readonly kind: string; readonly count?: number; readonly created?: number; readonly removed?: number; readonly delta?: number };
}

interface ElementRunReading {
  readonly byScenario: Readonly<
    Record<string, { readonly status?: string; readonly screenReads?: readonly SeenChange[]; readonly observedEffects?: readonly SeenChange[] } | undefined>
  >;
}

type CoveredAction = NonNullable<ElementRun['actions']>[number];

/** What the run says of the declared elements, read once from the model for every tab that shows them. */
export function elementRunOf(model: ReportModel): ElementRun {
  const execution = (model as unknown as { readonly execution?: ElementRunReading | null }).execution ?? undefined;
  const runs = Object.values(execution?.byScenario ?? {});
  const reads = runs.flatMap((run) => run?.screenReads ?? []);
  const onScreen = runs.flatMap((run) => run?.observedEffects ?? []).filter(somethingWasOnScreen);
  const found = new Set([...reads.filter(foundSomething), ...onScreen].map(systemOf));
  const missing = new Set(reads.filter((read) => !foundSomething(read)).map(systemOf));
  const coverage = (model as unknown as { readonly actionCoverage?: { readonly pages: readonly { readonly route?: string; readonly actions: readonly CoveredAction[] }[]; readonly neverShown?: readonly { readonly route: string; readonly key: string }[] } })
    .actionCoverage;
  return {
    actions: (coverage?.pages ?? []).flatMap((page) => page.actions.map((action) => ({ ...action, seenOn: page.route ?? '*' }))),
    scenarios: scenariosWithOneActOf(model).map((scenario) => ({ ...scenario, key: runKeyOf(scenario) })) as never,
    played: (scenario) => execution === undefined || execution.byScenario[scenario]?.status === 'passed',
    seenPresent: (system) => found.has(system),
    seenAbsent: (system) => missing.has(system),
    neverShown: coverage?.neverShown ?? [],
  };
}

function systemOf(read: SeenChange): string {
  return read.systemKey ?? read.system;
}

// A read that counted nothing found nothing; a read with no count read a value, so it found the element.
function foundSomething(read: SeenChange): boolean {
  return read.change.count === undefined || read.change.count > 0;
}

// What a Then saw on the screen during the act: entries added, a region filled, or an occurrence gone, which was
// there when the act began.
function somethingWasOnScreen(effect: SeenChange): boolean {
  const { kind, count, created, removed, delta } = effect.change;
  return (kind === 'entries' && (count ?? 0) > 0) || (kind === 'state' && (created ?? 0) + (removed ?? 0) > 0) || (kind === 'countChange' && (delta ?? 0) > 0);
}
