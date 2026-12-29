import { defaultWayByScenario } from '../../model/judgements/project/coverage/way-coverage';
import { actionCoverageShownOf, coverageShownOf } from '../../model/judgements/project/run/coverage-shown';
import { LAYOUT_ROUTE } from '../../vocabulary/page-scope';
import { useCasesOpenToAnonymousOf } from '../../model/judgements/project/use-cases/open-to-anonymous';
import { unprovenWaysOf } from '../../model/judgements/project/coverage/way-judgements';
import type { MessageKey } from '../../i18n/catalogs';
import type { Translate } from '../../i18n/translate';
import type { DependencyRole } from '../../model/dependencies/dependency-role';
import type { UnreadValue } from '../../analysis/sources/written-values';
import type { ParameterTypeCoincidence } from '../../analysis/checks/parameter-type-coincidences';
import { unprovenWrittenCasesOf, unwrittenCasesOf, type EntryCases } from '../../model/judgements/project/synthesis';
import type { ScenarioRun } from '../../model/facts/run/execution';
import { unverifiedCallsOf } from '../../model/facts/run/observed-run';
import type { ReportModel } from '../../model/judgements/project/model';
import type { ScopeFinding, UnjudgedCause } from '../../model/judgements/project/cases/scope-reading';
import { isOutageNeverTested } from '../../model/dependencies/dependency-outage';
import { gapLines, gapOf, hasObservationGaps, observationGapLines, observationGapsOf, placesOf, type Gap, type ObservationGaps } from './observation-gaps';
import { actionRows } from './action-rows';
import { unverifiedEffectsByUseCaseOf, useCasesOfTheModel } from '../../model/judgements/project/run/gaps/unverified-effects-by-use-case';
import { severalWhenPlacesOf } from '../../model/judgements/project/migration/several-when';
import { scenariosReadingWritesAsState } from '../../model/judgements/project/migration/incomplete-scenarios';
import { codeOfKind } from '../../vocabulary/outcome-kind';
import { capitalizeFirst } from '../../support/text/capitalize-first';
import type { CheckPointer } from './check-pointer';
import { effectsScopeOf, type EffectsScope } from '../../model/judgements/project/run/effects-scope';

/** What the end of a run says without a browser: counts, and the first few to look at. */
export interface RunSummary {
  readonly coveredCases: number;
  readonly totalCases: number;
  readonly percent: number;
  readonly actions: number;
  readonly events: number;
  /** The gap between the cases written and those the run proved. */
  readonly writtenCases: number;
  readonly notPlayedCases: number;
  readonly notPlayedThroughWayCases: number;
  readonly failedCases: number;
  /** The ways of doing declared by `.via` a run started outside `semantic-cucumber run` left unplayed. */
  readonly waysOutsideRun: number;
  /** The stack the run played on, when it says (`postgres,rabbit`); none after a run of a part chosen by hand, which left out what it did not play. */
  readonly stack?: string;
  /** The figures count the use cases the run played, after a run of a part of the suite chosen by hand. */
  readonly ofThePlayedPart: boolean;
  readonly missingCases: readonly CaseGap[];
  /** Written, yet not proven by this run: not played here, or only failed. Not missing: said apart, with their entry. */
  readonly unprovenCases: readonly CaseGap[];
  readonly untestedDependencies: readonly ActionGap[];
  /** The scenarios with several When, at their When too many: they count in no case and no dependency. */
  readonly severalWhen: Gap;
  readonly unverifiedEffects: Gap;
  readonly unverifiedByUseCase?: ObservationGaps['unverifiedByUseCase'];
  readonly readAsState?: number;
  /** The suite keeps scenarios with plain Cucumber steps: they are not judged on their effects. */
  readonly effectsScope: EffectsScope;
  readonly uncalledStubs: Gap;
  readonly missedOutages: Gap;
  readonly unmockedQueries: Gap;
  readonly earlyEmptiness: Gap;
  /** Calls on a route their backend declares under a mount point they did not reach. */
  readonly unprefixedCalls: Gap;
  readonly unmeasuredSystems: Gap;
  readonly convertedRegexGroups: Gap;
  readonly leaks: Gap;
  readonly openToAnonymous: Gap;
  readonly unjudgedSuccesses: readonly ScopeFinding[];
  /** The roles, reasons, scopes and ways a function computes, or the analysis cannot follow. */
  readonly computedValues: Gap;
  readonly unfollowedValues: Gap;
  /** The folders of semantics/domains/ that features/ has not: the run goes on, its end says so. */
  readonly orphanDomains: Gap;
  /** A service with routes whose infra gives no address of the application: its tests' calls were not recorded. */
  readonly unrecordedApplicationCalls?: UnrecordedApplicationCalls;
  /** What the capture of a front left aside: the scopes that found no element, and the actions in shadow roots. */
  readonly captureLeftAside?: CaptureLeftAside;
}

export interface UnrecordedApplicationCalls {
  readonly service: string;
  /** Its application's map is where the routes other services call on it show as unmeasured; none without one. */
  readonly application?: string;
}

/** A use case and cases of one of its entries, by kind. */
export interface CaseGap {
  readonly action: string;
  readonly names: readonly string[];
  /** The trigger they belong to, when several serve the use case. */
  readonly trigger?: string;
  /** Cases of a screen, which no HTTP code names. */
  readonly ofTheScreen?: true;
}

export interface ActionGap {
  readonly action: string;
  readonly names: readonly string[];
  /** The role of each dependency named, when a declaration qualifies it. */
  readonly roles?: Readonly<Record<string, DependencyRole>>;
}


/**
 * What the test process used to print before Cucumber's failures — not migrated, stubs never called, systems never
 * measured, regex groups converted — is said here, read as `check` reads it.
 */
type WrittenGap = Pick<RunSummary, 'writtenCases' | 'notPlayedCases' | 'notPlayedThroughWayCases' | 'failedCases'>;

/** The cases written against those the run proved; an older model tells no gap. */
function writtenGapOf(score: { readonly coveredCases: number } & Partial<WrittenGap>): WrittenGap {
  const { coveredCases, writtenCases = coveredCases, notPlayedCases = 0, notPlayedThroughWayCases = 0, failedCases = 0 } = score;
  return { writtenCases, notPlayedCases, notPlayedThroughWayCases, failedCases };
}

// Calls on a route their backend declares under a mount point they did not reach, each place once.
function unprefixedCallsOf(runs: readonly ScenarioRun[]): { readonly action: string; readonly count: number }[] {
  return [
    ...new Set(
      runs.flatMap((run) =>
        [...(run.undeclaredCalls ?? []), ...unverifiedCallsOf(run.unverifiedCalls)].flatMap((call) =>
          call.expectedAt === undefined
            ? []
            : [`${call.method} ${call.path} → ${call.expectedAt.map(({ backend, address }) => `${backend} (${address})`).join(' | ')}`],
        ),
      ),
    ),
  ].map((place) => ({ action: place, count: 1 }));
}

// Only `run` plays the ways of doing declared by `.via`: started otherwise, a run leaves them all unplayed.
function waysOutsideRunOf(ways: NonNullable<ReportModel['ways']>, runs: readonly ScenarioRun[]): number {
  return runs.some((run) => run.playedOutsideRun === true) ? unprovenWaysOf(ways, true).length : 0;
}

export function summarizeRun(
  model: Pick<ReportModel, 'synthesis' | 'actions' | 'scopeFindings' | 'systems' | 'corpus' | 'incompleteness'> &
    Partial<Pick<ReportModel, 'featureDomains' | 'project' | 'http' | 'ways' | 'scenarios' | 'playedPart' | 'scenariosWithOneAct' | 'scenariosOfSeveralActs' | 'execution' | 'pages'>>,
  runs: readonly ScenarioRun[],
  coincidences: readonly ParameterTypeCoincidence[] = [],
  unreadValues: readonly UnreadValue[] = [],
  application?: string,
): RunSummary {
  // An older model counts no event.
  const shown = coverageShownOf({ http: model.http, domainCoverage: undefined, ...model });
  const { coveredCases, totalCases, percent, actions, events = 0 } = shown.synthesis.score;
  const stack = shown.ofThePlayedPart ? undefined : runs.find((run) => run.stack !== undefined)?.stack;
  const untested = shown.actions.map((action) => {
    const owed = action.dependencies.filter(isOutageNeverTested);
    const roles = Object.fromEntries(owed.flatMap((dependency) => (dependency.role === undefined ? [] : [[dependency.system, dependency.role]])));
    return { action: action.name, names: owed.map((dependency) => dependency.system), ...(Object.keys(roles).length > 0 ? { roles } : {}) };
  });
  const unmeasured = model.systems.filter((system) => !system.observed).map((system) => ({ action: system.name, count: 1 }));
  const convertedPlaces = [...new Set(coincidences.map((coincidence) => `${coincidence.file}:${coincidence.line}`))];

  return {
    coveredCases,
    totalCases,
    percent,
    actions,
    events,
    ofThePlayedPart: shown.ofThePlayedPart,
    ...writtenGapOf(shown.synthesis.score),
    waysOutsideRun: waysOutsideRunOf(model.ways ?? [], runs),
    ...(stack === undefined ? {} : { stack }),
    missingCases: largestUseCasesFirst(caseGapsOf(unwrittenCasesOf(shown.actions))),
    unprovenCases: caseGapsOf(unprovenWrittenCasesOf(shown.actions)),
    untestedDependencies: largestFirst(untested),
    severalWhen: gapOf(severalWhenPlacesOf(model.scenarios ?? [], model.incompleteness).map(({ place }) => ({ action: place, count: 1 }))),
    ...observationGapsOf(runs, defaultWayByScenario(model.scenarios ?? [])),
    ...unverifiedByUseCaseOfTheModel(model, runs),
    readAsState: scenariosReadingWritesAsState(model.incompleteness),
    effectsScope: effectsScopeOf(runs),
    unprefixedCalls: gapOf(unprefixedCallsOf(runs)),
    unmeasuredSystems: gapOf(unmeasured),
    convertedRegexGroups: { count: coincidences.length, places: convertedPlaces },
    leaks: findingsGap(model.scopeFindings, 'possibleLeak'),
    openToAnonymous: gapOf(useCasesOpenToAnonymousOf(model.actions).map((name) => ({ action: name, count: 1 }))),
    unjudgedSuccesses: model.scopeFindings.filter((finding) => finding.reading === 'unjudgedSuccess'),
    computedValues: unreadGap(unreadValues, 'call'),
    unfollowedValues: unreadGap(unreadValues, 'unfollowed'),
    orphanDomains: gapOf((model.featureDomains?.orphans ?? []).map((orphan) => ({ action: orphan.directory, count: 1 }))),
    ...unrecordedApplicationCallsOf(model, runs, application),
    ...captureLeftAsideOf(model),
  };
}

function unverifiedByUseCaseOfTheModel(model: Partial<Pick<ReportModel, 'scenarios' | 'scenariosWithOneAct' | 'scenariosOfSeveralActs' | 'execution' | 'pages'>>, runs: readonly ScenarioRun[]): Pick<ObservationGaps, 'unverifiedByUseCase'> {
  const useCases = useCasesOfTheModel(model);
  return useCases === undefined ? {} : { unverifiedByUseCase: unverifiedEffectsByUseCaseOf(runs, useCases, defaultWayByScenario(model.scenarios ?? [])) };
}

export interface CaptureLeftAside {
  readonly scopesNotFound: readonly { readonly route: string; readonly roots: readonly string[] }[];
  /** The pages that show actions in shadow roots, and the most one screen showed: the same component seen on two pages is not two. */
  readonly inShadow: { readonly pages: number; readonly most: number } | null;
}

function captureLeftAsideOf(model: Parameters<typeof actionCoverageShownOf>[0]): { captureLeftAside?: CaptureLeftAside } {
  const coverage = actionCoverageShownOf(model) as { readonly scopesNotFound?: CaptureLeftAside['scopesNotFound']; readonly inShadow?: readonly { readonly count: number }[] } | undefined;
  const scopesNotFound = coverage?.scopesNotFound ?? [];
  const shadowed = coverage?.inShadow ?? [];
  const inShadow = shadowed.length === 0 ? null : { pages: shadowed.length, most: Math.max(...shadowed.map((page) => page.count)) };
  return scopesNotFound.length === 0 && inShadow === null ? {} : { captureLeftAside: { scopesNotFound, inShadow } };
}

// A service tested through its events only has no route to play: an infra without address is no fault there.
function unrecordedApplicationCallsOf(
  model: Partial<Pick<ReportModel, 'project' | 'http'>>,
  runs: readonly ScenarioRun[],
  application: string | undefined,
): { unrecordedApplicationCalls?: UnrecordedApplicationCalls } {
  if (!runs.some((run) => run.sutCallsUnrecorded === true) || (model.http?.routes.length ?? 0) === 0) return {};
  return { unrecordedApplicationCalls: { service: model.project ?? '', ...(application === undefined ? {} : { application }) } };
}

function unreadGap(unreadValues: readonly UnreadValue[], cause: UnreadValue['cause']): Gap {
  const places = unreadValues.filter((value) => value.cause === cause).map((value) => `${value.file}:${value.line} ${value.expression}`);
  return { count: places.length, places };
}

function caseGapsOf(entries: readonly EntryCases[]): CaseGap[] {
  return entries.map(({ useCase, cases, trigger, ofTheScreen }) => ({ action: useCase, names: cases, ...(trigger === undefined ? {} : { trigger }), ...(ofTheScreen ? { ofTheScreen } : {}) }));
}

/** The use cases missing the most cases first, each keeping its triggers together: a cut list keeps those. */
function largestUseCasesFirst(gaps: readonly CaseGap[]): CaseGap[] {
  const missingOf = (action: string) => gaps.filter((gap) => gap.action === action).reduce((total, gap) => total + gap.names.length, 0);
  const order = [...new Set(gaps.map((gap) => gap.action))].sort((left, right) => missingOf(right) - missingOf(left));
  return order.flatMap((action) => largestFirst(gaps.filter((gap) => gap.action === action)));
}

/** The actions that lack something, the largest gaps first: those are the ones a cut list keeps. */
function largestFirst<Gap extends { readonly names: readonly string[] }>(gaps: readonly Gap[]): Gap[] {
  return gaps.filter((gap) => gap.names.length > 0).sort((left, right) => right.names.length - left.names.length);
}

function findingsGap(findings: readonly ScopeFinding[], reading: ScopeFinding['reading']): Gap {
  const concerned = findings.filter((finding) => finding.reading === reading);
  return { count: concerned.length, places: concerned.map((finding) => finding.scenario) };
}

/** What the score counts: the actions, the events, or both — a service that only reacts to events has no action. */
function scopeOf(summary: RunSummary, translate: Translate<MessageKey>): string {
  const actions = translate('run.summary.actions', { count: summary.actions });
  const events = translate('run.summary.scope.events', { count: summary.events });
  if (summary.events === 0) return actions;
  return summary.actions === 0 ? events : translate('run.summary.scope.both', { actions, events });
}

/** Said only when the run proved fewer cases than the suite writes: why, by cause. */
function writtenGap(summary: RunSummary, translate: Translate<MessageKey>): string | undefined {
  if (summary.writtenCases <= summary.coveredCases) return undefined;
  const stack = summary.stack?.split(',').join(' + ');
  const notPlayedHere = summary.notPlayedCases - summary.notPlayedThroughWayCases;
  const causes = [
    notPlayedHere > 0
      ? stack === undefined
        ? translate('run.summary.notPlayedHere', { count: notPlayedHere })
        : translate('run.summary.notPlayed', { count: notPlayedHere, stack })
      : '',
    summary.notPlayedThroughWayCases > 0 ? translate('run.summary.notPlayedThroughWay', { count: summary.notPlayedThroughWayCases }) : '',
    summary.failedCases > 0 ? translate('run.summary.failedOnly', { count: summary.failedCases }) : '',
  ].filter((cause) => cause.length > 0);
  const written = translate('run.summary.written', { count: summary.writtenCases });
  return causes.length === 0 ? written : `${written} ${capitalizeFirst(causes.join(', '))}.`;
}

export const UNJUDGED_CAUSES: Readonly<Record<UnjudgedCause, MessageKey>> = {
  resourceWithoutScope: 'run.summary.cause.resourceWithoutScope',
  actorWithoutScope: 'run.summary.cause.actorWithoutScope',
};

/**
 * The end of a run in sections: the coverage — the score, then each action with the cases it misses — and the
 * dependencies never put down, each action with their names. A gap nobody has is left out, a section with it.
 */
export function formatRunSummary(summary: RunSummary, translate: Translate<MessageKey>, pointer: CheckPointer = { kind: 'check' }): string {
  return [unrecordedCallsSection(summary.unrecordedApplicationCalls, translate), captureLeftAsideSection(summary.captureLeftAside, translate), coverageSection(summary, translate, pointer), untestedDependenciesSection(summary.untestedDependencies, translate)]
    .filter((section) => section.length > 0)
    .map((section) => section.join('\n'))
    .join('\n\n');
}

function checkPointerLine(pointer: Extract<CheckPointer, { kind: 'check' }>, translate: Translate<MessageKey>): string {
  return pointer.reports === undefined ? translate('run.summary.detailInCheck') : translate('run.summary.detailInCheckOf', { reports: pointer.reports });
}

/** A 403's name can read as a 401's (Unauthorized): the code tells them apart where nothing else shows it. */
function caseWithCode(kind: string, translate: Translate<MessageKey>, ofTheScreen = false): string {
  const code = ofTheScreen ? undefined : codeOfKind(kind);
  const name = translate(`case.${kind}` as MessageKey);
  return code === undefined ? name : `${name} (${code})`;
}

function casesOfGap(gap: CaseGap, translate: Translate<MessageKey>): string[] {
  return gap.names.map((kind) => caseWithCode(kind, translate, gap.ofTheScreen === true));
}

function withTrigger(gap: CaseGap, parts: readonly string[], translate: Translate<MessageKey>): string {
  return [...parts, ...(gap.trigger === undefined ? [] : [translate('run.summary.byTrigger', { trigger: gap.trigger })])].join(', ');
}

function coverageSection(summary: RunSummary, translate: Translate<MessageKey>, pointer: CheckPointer): string[] {
  const { coveredCases, totalCases, percent, missingCases } = summary;
  const lines = [translate('run.summary.section.coverage'), ...(summary.ofThePlayedPart ? [`  ${translate('run.summary.ofThePlayedPart')}`] : []), `  ${translate('run.summary.score', { coveredCases, totalCases, percent, scope: scopeOf(summary, translate) })}`];
  const gap = writtenGap(summary, translate);
  if (gap !== undefined) {
    lines.push(`  ${gap}`);
    const rows = summary.unprovenCases.map((unproven) => ({ action: unproven.action, detail: withTrigger(unproven, casesOfGap(unproven, translate), translate) }));
    lines.push(...actionRows(rows, translate).map((row) => `    ${row}`));
  }
  if (summary.waysOutsideRun > 0) lines.push(`  ${translate('run.summary.waysOutsideRun', { count: summary.waysOutsideRun })}`);
  if (missingCases.length > 0) {
    const count = missingCases.reduce((total, gap) => total + gap.names.length, 0);
    const useCases = new Set(missingCases.map((gap) => gap.action)).size;
    lines.push(`  ${translate('run.summary.missingCases', { count, actions: translate('run.summary.actions', { count: useCases }) })}`);
    const rows = missingCases.map((gap) => ({
      action: gap.action,
      detail: translate('run.summary.missingRow', { count: gap.names.length, cases: withTrigger(gap, casesOfGap(gap, translate), translate) }),
    }));
    lines.push(...actionRows(rows, translate).map((row) => `    ${row}`));
  }
  lines.push(...severalWhenLines(summary.severalWhen, translate).map((line) => `  ${line}`));
  lines.push(...observationGapLines(summary, summary.effectsScope, translate).map((line) => `  ${line}`));
  // Said by the summary only: a run played without the report writes no run file for check to read.
  if (hasObservationGaps(summary) && pointer.kind === 'check') lines.push(`     ${checkPointerLine(pointer, translate)}`);
  const gaps: [MessageKey, Gap][] = [
    ['run.summary.unprefixedCalls', summary.unprefixedCalls],
    ['run.summary.unmeasuredSystems', summary.unmeasuredSystems],
    ['run.summary.convertedRegexGroups', summary.convertedRegexGroups],
    ['run.summary.leaks', summary.leaks],
    ['run.summary.openToAnonymous', summary.openToAnonymous],
    ['run.summary.unjudgedSuccesses', unjudgedGap(summary.unjudgedSuccesses, translate)],
    ['run.summary.computedValues', summary.computedValues],
    ['run.summary.unfollowedValues', summary.unfollowedValues],
    ['run.summary.orphanDomains', summary.orphanDomains],
  ];
  lines.push(...gapLines(gaps, translate).map((line) => `  ${line}`));
  return lines;
}

// check reads them from the analysis alone: wherever the run file was written, it names them.
function severalWhenLines(severalWhen: Gap, translate: Translate<MessageKey>): string[] {
  if (severalWhen.count === 0) return [];
  return [translate('run.summary.severalActs', { count: severalWhen.count, places: placesOf(severalWhen) }), `   ${translate('run.summary.severalActsInCheck', { count: severalWhen.count })}`];
}

function unrecordedCallsSection(unrecorded: UnrecordedApplicationCalls | undefined, translate: Translate<MessageKey>): string[] {
  if (unrecorded === undefined) return [];
  const { service, application } = unrecorded;
  const map = application === undefined ? [] : [translate('run.summary.unrecordedCalls.map', { service, application })];
  return [[translate('run.summary.unrecordedCalls', { service }), ...map, translate('run.summary.unrecordedCalls.fix', { service })].join(' ')];
}

function captureLeftAsideSection(leftAside: CaptureLeftAside | undefined, translate: Translate<MessageKey>): string[] {
  if (leftAside === undefined) return [];
  const scopes = leftAside.scopesNotFound.map((scope) =>
    scope.route === LAYOUT_ROUTE ? translate('run.summary.scopeNotFoundOfLayout', { roots: scope.roots.join(', ') }) : translate('run.summary.scopeNotFound', { roots: scope.roots.join(', '), page: scope.route }),
  );
  return [...scopes, ...(leftAside.inShadow === null ? [] : [translate('run.summary.inShadow', { count: leftAside.inShadow.pages, most: leftAside.inShadow.most })])];
}

function untestedDependenciesSection(gaps: readonly ActionGap[], translate: Translate<MessageKey>): string[] {
  if (gaps.length === 0) return [];
  const named = (gap: ActionGap, system: string): string => {
    const role = gap.roles?.[system];
    return role === undefined ? system : translate('run.summary.dependencyWithRole', { system, role: translate(ROLE_KEYS[role]) });
  };
  const rows = gaps.map((gap) => ({ action: gap.action, detail: gap.names.map((system) => named(gap, system)).join(', ') }));
  return [translate('run.summary.section.untestedDependencies'), ...actionRows(rows, translate).map((row) => `  ${row}`)];
}

const ROLE_KEYS: Record<DependencyRole, MessageKey> = {
  read: 'dependency.role.read',
  written: 'dependency.role.written',
  'read-written': 'dependency.role.readWritten',
};

/** An unjudged success says its scenario, the resource, and why nothing judged it. */
function unjudgedGap(findings: readonly ScopeFinding[], translate: Translate<MessageKey>): Gap {
  return {
    count: findings.length,
    places: findings.map((finding) =>
      finding.cause === undefined ? finding.scenario : `${finding.scenario} ("${finding.resource}": ${translate(UNJUDGED_CAUSES[finding.cause])})`,
    ),
  };
}

