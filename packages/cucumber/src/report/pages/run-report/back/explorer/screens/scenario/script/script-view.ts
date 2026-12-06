import { writtenKeywordsOf } from '../../../../../../../../model/written-keywords';
import type { CatalogText, ViewText } from '../../../../../../../../support/view-text';
import type { MessageKey } from '../../../../../../../../i18n/catalogs';
import { capitalizeFirst } from '../../../../../../../../support/text/capitalize-first';
import { outcomeOfLine, stepOutcomesOf, strippedScenarioName, tileHeadingOf, type BoxApiReading, type BoxContext, type BoxRun, type BoxSample, type BoxScenario } from '../box/box-stage';
import { isItsOwnCore } from '../../../../../../../../model/scenario-start';
import { payloadKeyMatches } from '../../../../../../../../model/dependencies/system-names';

export interface ScriptScenario extends BoxScenario {
  readonly line?: number;
  readonly gherkin?: readonly {
    readonly text: string;
    readonly line?: number;
    readonly keyword?: string;
    readonly role?: string;
    readonly semantic?: boolean;
    readonly legacy?: boolean;
    readonly systems?: readonly { readonly key: string; readonly absent?: boolean }[];
  }[];
}

export interface ScriptRun extends BoxRun {
  /** Cucumber stopped the run before this scenario. */
  readonly notStarted?: true;
  readonly steps?: readonly { readonly text: string; readonly status: string; readonly message?: string }[];
}

export interface ScriptWarning {
  readonly kind: 'sem' | 'actor';
  readonly message: CatalogText;
}

export interface ScriptSystem {
  readonly key: string;
  readonly heading: { readonly backend?: string; readonly title?: string; readonly sub: string };
  readonly absent: boolean;
  readonly payloads: readonly unknown[];
}

export interface ScriptLine {
  readonly keyword: string;
  readonly role?: string;
  readonly text: string;
  readonly outcome?: { readonly status: string; readonly message?: string };
  readonly warnings: readonly ScriptWarning[];
  readonly systems: readonly ScriptSystem[];
  readonly touchesCore: boolean;
}

export interface GherkinScript {
  /** The names boxed as actors in the text, longest first. */
  readonly actorTokens: readonly string[];
  readonly lines: readonly ScriptLine[];
}

/** The run payload of a system a step names: one per runtime system, exact key or its prefix (`:`, or the slice's `→` and `/`). */
function stepPayloadsOf(run: ScriptRun | undefined, key: string, step: number): BoxSample[] {
  const seen = new Set<string>();
  const payloads: BoxSample[] = [];
  // A read of the screen is its step's own: another Then reading the same element saw something else.
  const readByThisStep = (run?.screenReads ?? []).filter((read) => read.step === step);
  for (const sample of [...(run?.observedEffects ?? []), ...readByThisStep, ...(run?.silentEffects ?? []), ...(run?.consumedQueries ?? []), ...(run?.seededStates ?? [])]) {
    if (payloadKeyMatches(sample.system, key) && !seen.has(sample.system)) {
      seen.add(sample.system);
      payloads.push(sample);
    }
  }
  return payloads;
}

/** A key the declarations do not name reads as its system and its operation (`orders:getOrderItems`). */
function stepSystemHeadingOf(key: string, apis: readonly BoxApiReading[]): ScriptSystem['heading'] {
  const heading = tileHeadingOf(key, apis);
  if (heading.backend !== undefined) return { backend: heading.backend, sub: heading.sub };
  const title = heading.title ?? '';
  const colon = title.lastIndexOf(':');
  return heading.sub || colon < 0 ? { title, sub: heading.sub } : { title: title.slice(0, colon), sub: title.slice(colon + 1) };
}

function stepWarningsOf(
  scenario: ScriptScenario,
  step: NonNullable<ScriptScenario['gherkin']>[number],
  actorKinds: Readonly<Record<string, string>>,
): ScriptWarning[] {
  const warnings: ScriptWarning[] = [];
  if (step.legacy) warnings.push({ kind: 'sem', message: { key: 'gherkin.warn.legacy' } });
  else if (step.role !== undefined && !step.semantic) warnings.push({ kind: 'sem', message: { key: 'gherkin.warn.semantic' } });
  scenario.actors
    .filter((actor) => !actorKinds[actor] && step.text.includes(actor))
    .forEach((actor) => warnings.push({ kind: 'actor', message: { key: 'gherkin.warn.actor', params: { actor } } as CatalogText }));
  return warnings;
}

export function gherkinScriptOf(scenario: ScriptScenario, run: ScriptRun | undefined, context: Pick<BoxContext, 'apis' | 'actorKinds'>): GherkinScript {
  const outcomes = stepOutcomesOf(scenario, run) as readonly { readonly text: string; readonly status: string; readonly message?: string }[];
  const keywords = writtenKeywordsOf(scenario.gherkin ?? [], scenario.line);
  const leadsToAUseCase = !isItsOwnCore(scenario);
  const lines = (scenario.gherkin ?? []).map((step, index): ScriptLine => {
    const outcome = outcomeOfLine(outcomes, step.text, index) as { readonly status: string; readonly message?: string } | undefined;
    const systems = (step.systems ?? []).map((system) => ({
      key: system.key,
      heading: stepSystemHeadingOf(system.key, context.apis),
      absent: system.absent === true,
      payloads: system.absent ? [] : stepPayloadsOf(run, system.key, index),
    }));
    return {
      keyword: keywords[index] ?? '*',
      ...(step.role ? { role: step.role } : {}),
      text: step.text,
      ...(outcome ? { outcome: { status: outcome.status, ...(outcome.message ? { message: outcome.message } : {}) } } : {}),
      warnings: stepWarningsOf(scenario, step, context.actorKinds),
      systems,
      touchesCore: leadsToAUseCase && step.role === 'action' && systems.length === 0,
    };
  });
  return {
    actorTokens: [...new Set([...Object.keys(context.actorKinds), ...scenario.actors])].filter(Boolean).sort((left, right) => right.length - left.length),
    lines,
  };
}

export interface ScriptMark {
  readonly glyph: '✓' | '✗' | '○' | '?';
  readonly tone: 'pass' | 'fail' | 'skip' | 'other';
  readonly title: ViewText;
}

export interface ScriptSystemShown {
  readonly key: string;
  readonly title: string;
  readonly sub: string | null;
  readonly absent: boolean;
  readonly payloads: readonly unknown[];
}

export interface ScriptLineShown {
  readonly mark: ScriptMark | null;
  readonly keyword: string;
  readonly role: string | null;
  readonly parts: readonly { readonly text: string; readonly actor: boolean }[];
  readonly warnings: { readonly items: readonly ScriptWarning[]; readonly example: CatalogText | null } | null;
  readonly state: 'failed' | 'skipped' | null;
  readonly systems: readonly ScriptSystemShown[];
  readonly core: CatalogText | null;
  readonly error: string | null;
}

/** What the Gherkin script of a scenario shows, under the Box or in the scenarios of a hole. */
export interface ScriptScreen {
  readonly title: string | null;
  readonly heading: CatalogText | null;
  readonly lines: readonly ScriptLineShown[];
  readonly empty: CatalogText | null;
}

const SCRIPT_MARKS: Readonly<Record<string, Pick<ScriptMark, 'glyph' | 'tone'>>> = {
  passed: { glyph: '✓', tone: 'pass' },
  failed: { glyph: '✗', tone: 'fail' },
  skipped: { glyph: '○', tone: 'skip' },
};
function scriptMarkOf(outcome: ScriptLine['outcome'], statusSaid: (status: string) => ViewText, notRun: CatalogText): ScriptMark | null {
  if (outcome === undefined) return null;
  const title: ScriptMark['title'] = outcome.status === 'skipped' ? notRun : statusSaid(outcome.status);
  return { ...(SCRIPT_MARKS[outcome.status] ?? { glyph: '?', tone: 'other' }), title };
}

function actorPartsOf(text: string, tokens: readonly string[]): { readonly text: string; readonly actor: boolean }[] {
  if (tokens.length === 0) return [{ text, actor: false }];
  const pattern = new RegExp(`(${tokens.map((token) => token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'g');
  return text
    .split(pattern)
    .map((part, index) => ({ text: part, actor: index % 2 === 1 }))
    .filter((part) => part.text !== '');
}

const SEMANTIC_EXAMPLES: Readonly<Record<string, MessageKey>> = {
  context: 'gherkin.example.context',
  action: 'gherkin.example.action',
  outcome: 'gherkin.example.outcome',
};

function semanticExampleOf(role: string | undefined): CatalogText | null {
  const key = role === undefined ? undefined : SEMANTIC_EXAMPLES[role];
  return key === undefined ? null : { key };
}

/**
 * Why a step did not run: a step before it failed, the run stopped before its scenario, the scenario was skipped, or it
 * stopped before the step, at a hook.
 */
function notRunOf(earlier: readonly ScriptLine[], run: ScriptRun | undefined): CatalogText {
  if (earlier.some((line) => line.outcome?.status === 'failed')) return { key: 'gherkin.notRun' };
  if (run?.notStarted === true) return { key: 'gherkin.notRunScenarioNotStarted' };
  return run?.status === 'skipped' ? { key: 'gherkin.notRunScenarioSkipped' } : { key: 'gherkin.notRunScenarioStopped' };
}

function scriptLineShownOf(line: ScriptLine, tokens: readonly string[], statusSaid: (status: string) => ViewText, notRun: CatalogText): ScriptLineShown {
  const status = line.outcome?.status;
  return {
    mark: scriptMarkOf(line.outcome, statusSaid, notRun),
    keyword: line.keyword,
    role: line.role ?? null,
    parts: actorPartsOf(line.text, tokens),
    warnings:
      line.warnings.length === 0
        ? null
        : { items: line.warnings, example: line.warnings.some((warning) => warning.kind === 'sem') ? semanticExampleOf(line.role) : null },
    state: status === 'failed' || status === 'skipped' ? status : null,
    systems: line.systems.map((system) => ({
      key: system.key,
      title: system.heading.backend !== undefined ? capitalizeFirst(system.heading.backend) : (system.heading.title ?? ''),
      sub: system.heading.sub || null,
      absent: system.absent,
      payloads: system.payloads,
    })),
    core: line.touchesCore ? { key: 'gherkin.towardCore' } : null,
    error: line.outcome?.message ?? null,
  };
}

// A status's label is given, not imported: the page, which declares this function too, knows no import.
export function scriptScreenOf(
  scenario: ScriptScenario,
  run: ScriptRun | undefined,
  context: Pick<BoxContext, 'apis' | 'actorKinds'>,
  titled: boolean,
  statusSaid: (status: string) => ViewText,
): ScriptScreen {
  const script = gherkinScriptOf(scenario, run, context);
  return {
    title: titled ? capitalizeFirst(strippedScenarioName(scenario)) : null,
    heading: titled ? null : { key: 'explore.scenario.asWritten' },
    lines: script.lines.map((line, index) => scriptLineShownOf(line, script.actorTokens, statusSaid, notRunOf(script.lines.slice(0, index), run))),
    empty: script.lines.length === 0 ? { key: 'gherkin.noStep' } : null,
  };
}
