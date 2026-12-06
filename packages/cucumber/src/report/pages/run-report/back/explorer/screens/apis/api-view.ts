import { runStandingOf, type RunStanding } from '../../../../../../../model/judgements/project/run/run-standing';
import { stacksLeavingOutOf } from '../../../../shared/cases/written-unproven';
import { runKeyOf } from '../../../../../../../vocabulary/scenario-identity';
import { listed, type Listed, type ViewText, type CatalogText } from '../../../../../../../support/view-text';
import type { SamplesView } from '../scenario/payload/payload-view';
import { responseKey, servedExchangeOf } from './api-compare';
import type { ReportModel } from '../../../../../../../model/judgements/project/model';
import { keyMatch } from '../../../../../../../model/judgements/application/cross-service-links';
import { scenariosWithOneActOf } from '../../../../../../../model/judgements/project/migration/scenarios-of-one-act';
import { measuredEffectsOf } from '../../../../../../../model/facts/run/measured-effects';

interface StepSystem {
  readonly key: string;
  readonly absent?: boolean;
}

interface MockScenario {
  readonly gherkin?: readonly { readonly text: string; readonly systems?: readonly StepSystem[] }[];
}

interface CapturedCall {
  readonly system: string;
}

/**
 * What the APIs view says of an operation in a scenario: the value the run captured, an absence a phrase
 * proves, a call nobody saw and nothing checks, a scenario the run left out or skipped, or no run to tell.
 */
export type OperationEvidence = 'captured' | 'verifiedAbsent' | 'unobserved' | 'leftOut' | 'skipped' | 'notCaptured';

/** How a scenario stands in the run the view reads, or that the view reads none. */
export type ScenarioStanding = RunStanding | 'noRun';

// A scenario the run did not play proves no absence and leaves no call unchecked: only its standing is told.
const EVIDENCE_WITHOUT_A_CALL: Readonly<Record<Exclude<ScenarioStanding, 'played'>, OperationEvidence>> = { noRun: 'notCaptured', leftOut: 'leftOut', skipped: 'skipped' };

export interface OperationMock<Scenario, Call> {
  readonly scenario: Scenario;
  readonly step: string | null;
  readonly value: Call | null;
  readonly evidence: OperationEvidence;
}

/**
 * Whether a step's systems reach an operation. A step naming operations of a system reaches those only, the system it
 * also names being where it applies them; a step naming the system alone reaches all of its operations.
 */
export function stepReaches(systems: readonly StepSystem[], operationKey: string): boolean {
  const named = systems.filter((system) => keyMatch(system.key, operationKey));
  if (named.some((system) => !operationKey.startsWith(`${system.key}:`))) return true;
  const whole = named.filter((system) => operationKey.startsWith(`${system.key}:`));
  return whole.some((system) => !systems.some((other) => other.key !== operationKey && other.key.startsWith(`${system.key}:`)));
}

/** The scenarios that touch an operation, each with its phrase and what the run says of the call. */
export function operationMocksOf<Scenario extends MockScenario, Call extends CapturedCall>(
  operationKey: string,
  scenarios: readonly Scenario[],
  callsOf: (scenario: Scenario) => readonly Call[],
  standingOf: (scenario: Scenario) => ScenarioStanding,
): OperationMock<Scenario, Call>[] {
  return scenarios.flatMap((scenario) => {
    const value = callsOf(scenario).find((call) => keyMatch(call.system, operationKey)) ?? null;
    const steps = (scenario.gherkin ?? []).filter((step) => stepReaches(step.systems ?? [], operationKey));
    if (value === null && steps.length === 0) return [];
    const absence = steps.find((step) => (step.systems ?? []).some((system) => system.absent === true && keyMatch(system.key, operationKey)));
    const standing = standingOf(scenario);
    const evidence: OperationEvidence = value !== null ? 'captured' : standing !== 'played' ? EVIDENCE_WITHOUT_A_CALL[standing] : absence !== undefined ? 'verifiedAbsent' : 'unobserved';
    const step = (evidence === 'verifiedAbsent' ? absence : steps[0])?.text ?? null;
    return [{ scenario, step, value, evidence }];
  });
}

export type ApiMode = 'query' | 'command';

export interface ApiEndpointReading {
  readonly key: string;
  readonly kind: 'query' | 'command';
  readonly operation: string;
  readonly description?: string;
  readonly method?: string;
  readonly path?: string;
}

export interface ApiSystemReading {
  readonly system: string;
  readonly view: string;
  readonly family: string;
  readonly backend?: string;
  readonly endpoints: readonly ApiEndpointReading[];
}

export interface ApiCallReading {
  readonly system: string;
  readonly samples?: readonly string[];
}

export interface ApiScenarioReading extends MockScenario {
  readonly label?: string;
  readonly scenario?: string;
  readonly inputs?: readonly { readonly system: string; readonly kinds?: Readonly<Record<string, string>> }[];
  readonly gherkin?: readonly { readonly text: string; readonly role?: string; readonly systems?: readonly StepSystem[] }[];
}

/** What the run of a scenario recorded of its calls; absent without a run. */
export interface ApiScenarioRun {
  readonly consumedQueries?: readonly ApiCallReading[];
  readonly observedEffects?: readonly ApiCallReading[];
  readonly silentEffects?: readonly ApiCallReading[];
}

export interface ApiViewInput<Scenario extends ApiScenarioReading> {
  readonly apis: readonly ApiSystemReading[];
  readonly scenarios: readonly Scenario[];
  readonly runOf: (scenario: Scenario) => ApiScenarioRun | undefined;
  /** The answer of a call, status and body, when its first sample is a recorded call: two mocks that answer alike share it. */
  readonly responseOf: (call: ApiCallReading) => string | null;
  /** How each scenario stands in the run of the report: without a run, no value could be captured. */
  readonly standingOf: (scenario: Scenario) => ScenarioStanding;
  /** The stack of the run, when the run names it: a scenario it left out may have played on another. */
  readonly leftOutOnStack?: string;
}

export interface ApiRoute {
  readonly method: string;
  readonly path: string;
}

export interface ApiListEndpoint {
  readonly key: string;
  readonly operation: string;
  readonly route?: ApiRoute;
  readonly counts: readonly CatalogText[];
  readonly chosen: boolean;
}

export interface ApiListSystem {
  readonly view: string;
  readonly endpoints: readonly ApiListEndpoint[];
}

export interface ApiListNode {
  readonly title: string;
  readonly family: string;
  /** Under a backend, each system is titled and its endpoints indented. */
  readonly underBackend: boolean;
  readonly systems: readonly ApiListSystem[];
}

export type ApiList = { readonly empty: CatalogText } | { readonly nodes: readonly ApiListNode[] };

export interface ApiMockContext {
  readonly key: 'apis.contextOne' | 'apis.contextMany';
  readonly names: readonly string[];
}

export interface ApiMockItem {
  readonly title: string;
  readonly value: ApiCallReading | null;
  readonly evidence: OperationEvidence;
  readonly response: string | null;
  readonly comparable: boolean;
  readonly context: ApiMockContext;
}

export type ApiDetail =
  | { readonly empty: CatalogText }
  | {
      readonly chosen: string;
      readonly nature: CatalogText;
      readonly operation: string;
      readonly route?: ApiRoute;
      readonly description?: string;
      readonly items: readonly ApiMockItem[];
      /** Without a scenario: the sentence the sheet shows instead of the mocks. */
      readonly noMock?: CatalogText;
    };

interface ApiEndpointGroup {
  readonly system: ApiSystemReading;
  readonly endpoints: readonly ApiEndpointReading[];
}

/** A command some scenario reads, put down or answering what the application reads, is an input too. */
function isReadCommand(system: ApiSystemReading, endpoint: ApiEndpointReading, scenarios: readonly ApiScenarioReading[]): boolean {
  const operation = endpoint.description || endpoint.operation;
  return (
    endpoint.kind === 'command' &&
    scenarios.some((scenario) => (scenario.inputs ?? []).some((input) => input.system === system.system && (input.kinds ?? {})[operation] === 'command'))
  );
}

function apiEndpointGroupsOf(apis: readonly ApiSystemReading[], mode: ApiMode, scenarios: readonly ApiScenarioReading[]): ApiEndpointGroup[] {
  return apis
    .map((system) => ({ system, endpoints: system.endpoints.filter((endpoint) => endpoint.kind === mode || (mode === 'query' && isReadCommand(system, endpoint, scenarios))) }))
    .filter((group) => group.endpoints.length > 0);
}

/** A query reads as an input (consumed), a command as an output (observed), unless the reads show it. */
export function apiMocksOf<Scenario extends ApiScenarioReading>(input: ApiViewInput<Scenario>, endpoint: ApiEndpointReading, mode: ApiMode): OperationMock<Scenario, ApiCallReading>[] {
  const readsInput = endpoint.kind === 'query' || mode === 'query';
  const callsOf = (scenario: Scenario): readonly ApiCallReading[] => {
    const run = input.standingOf(scenario) === 'noRun' ? undefined : input.runOf(scenario);
    if (run === undefined) return [];
    return readsInput ? (run.consumedQueries ?? []) : measuredEffectsOf(run);
  };
  return operationMocksOf(endpoint.key, input.scenarios, callsOf, input.standingOf);
}

/** The literal declared, or else, the project keeping its paths in constants, the address a mock really received. */
function apiRouteOf(endpoint: ApiEndpointReading, mocks: readonly OperationMock<ApiScenarioReading, ApiCallReading>[]): { readonly route?: ApiRoute } {
  if (endpoint.method) return { route: { method: endpoint.method, path: endpoint.path ?? '' } };
  for (const mock of mocks) {
    const sample = mock.value?.samples?.[0];
    if (sample === undefined) continue;
    try {
      const call = JSON.parse(sample) as { method?: unknown; url?: unknown };
      if (call.method && call.url) return { route: { method: String(call.method), path: String(call.url) } };
    } catch {
      continue;
    }
  }
  return {};
}

/** A scenario whose every step on the endpoint checks it is never called mocks nothing: it is counted apart. */
function checksAbsenceOnly(scenario: ApiScenarioReading, key: string): boolean {
  const reaching = (scenario.gherkin ?? []).filter((step) => stepReaches(step.systems ?? [], key));
  return reaching.length > 0 && reaching.every((step) => (step.systems ?? []).some((system) => system.absent === true && keyMatch(system.key, key)));
}

/** A Then on the whole system says some output left, not this one. */
function checksOutput(scenario: ApiScenarioReading, key: string): boolean {
  return (scenario.gherkin ?? []).some(
    (step) => step.role === 'outcome' && (step.systems ?? []).some((system) => system.absent !== true && (system.key === key || system.key.startsWith(`${key}:`))),
  );
}

function apiCountsOf(key: string, mocks: readonly OperationMock<ApiScenarioReading, ApiCallReading>[], mode: ApiMode): CatalogText[] {
  const absent = mocks.filter((mock) => checksAbsenceOnly(mock.scenario, key)).length;
  const touched = mode === 'command' ? mocks.filter((mock) => checksOutput(mock.scenario, key)).length : mocks.length - absent;
  const counts: CatalogText[] = [
    ...(touched ? [{ key: mode === 'command' ? 'apis.checkedIn' : 'apis.mockedIn', params: { count: touched } } as CatalogText] : []),
    ...(absent ? [{ key: 'apis.absentIn', params: { count: absent } } as CatalogText] : []),
  ];
  return counts.length > 0 ? counts : [{ key: 'apis.noScenario' } as CatalogText];
}

/** A scenario of the model, under the key its run is filed by. */
export type ApiModelScenario = ApiScenarioReading & { readonly key: string };

/** What the APIs screen reads in the model the page holds: the third parties, each scenario and its run, an answer's key. */
export function apisInputOf(model: ReportModel): ApiViewInput<ApiModelScenario> {
  const execution = model.execution ?? undefined;
  const stack = stacksLeavingOutOf(execution)?.[0];
  return {
    apis: model.apis ?? [],
    scenarios: scenariosWithOneActOf(model).map((scenario) => ({ ...scenario, key: runKeyOf(scenario) })) as ApiModelScenario[],
    runOf: (scenario) => (execution === undefined ? undefined : (execution.byScenario[scenario.key] ?? {})) as ApiScenarioRun | undefined,
    responseOf: (call) => {
      const exchange = call ? servedExchangeOf((call.samples ?? [])[0]) : null;
      return exchange === null ? null : responseKey(exchange);
    },
    standingOf: (scenario) => (execution === undefined ? 'noRun' : runStandingOf(execution.byScenario[scenario.key]?.status)),
    ...(stack === undefined ? {} : { leftOutOnStack: stack.split(',').join(' + ') }),
  };
}

export function apiListOf<Scenario extends ApiScenarioReading>(input: ApiViewInput<Scenario>, mode: ApiMode, chosen: string | null): ApiList {
  const groups = apiEndpointGroupsOf(input.apis, mode, input.scenarios);
  if (groups.length === 0) return { empty: { key: mode === 'query' ? 'apis.noReadEndpoint' : 'apis.noWriteEndpoint' } as CatalogText };
  const listed = (group: ApiEndpointGroup): ApiListSystem => ({
    view: group.system.view,
    endpoints: group.endpoints.map((endpoint) => {
      const mocks = apiMocksOf(input, endpoint, mode);
      return { key: endpoint.key, operation: endpoint.operation, ...apiRouteOf(endpoint, mocks), counts: apiCountsOf(endpoint.key, mocks, mode), chosen: endpoint.key === chosen };
    }),
  });
  const nodes: { title: string; family: string; underBackend: boolean; systems: ApiListSystem[] }[] = [];
  const byBackend = new Map<string, (typeof nodes)[number]>();
  for (const group of groups) {
    const backend = group.system.backend;
    if (backend === undefined || backend === null) {
      nodes.push({ title: group.system.view, family: group.system.family, underBackend: false, systems: [listed(group)] });
      continue;
    }
    let node = byBackend.get(backend);
    if (node === undefined) {
      node = { title: backend, family: group.system.family, underBackend: true, systems: [] };
      byBackend.set(backend, node);
      nodes.push(node);
    }
    node.systems.push(listed(group));
  }
  return { nodes };
}

export function apiDetailOf<Scenario extends ApiScenarioReading>(input: ApiViewInput<Scenario>, mode: ApiMode, chosen: string | null): ApiDetail {
  const endpoints = apiEndpointGroupsOf(input.apis, mode, input.scenarios).flatMap((group) => group.endpoints);
  const endpoint = endpoints.find((each) => each.key === chosen) ?? endpoints[0];
  if (endpoint === undefined) return { empty: { key: 'apis.noEndpoint' } as CatalogText };
  const mocks = apiMocksOf(input, endpoint, mode);
  const header = {
    chosen: endpoint.key,
    nature: { key: endpoint.kind === 'query' ? 'apis.inputQuery' : mode === 'query' ? 'apis.inputCommand' : 'apis.outputCommand' } as CatalogText,
    operation: endpoint.operation,
    ...apiRouteOf(endpoint, mocks),
    ...(endpoint.description ? { description: endpoint.description } : {}),
  };
  if (mocks.length === 0) return { ...header, items: [], noMock: { key: 'apis.noMock' } as CatalogText };
  const groups = new Map<string, { title: string; value: ApiCallReading | null; evidence: OperationEvidence; response: string | null; names: string[] }>();
  for (const mock of mocks) {
    const title = mock.step || mock.scenario.label || mock.scenario.scenario || '';
    const response = mock.value === null ? null : input.responseOf(mock.value);
    const key = `${title}\u0000${mock.evidence}\u0000${response ?? ''}`;
    const group = groups.get(key) ?? { title, value: mock.value, evidence: mock.evidence, response, names: [] };
    groups.set(key, group);
    const name = mock.scenario.label || mock.scenario.scenario || '';
    if (!group.names.includes(name)) group.names.push(name);
  }
  const gathered = [...groups.values()];
  const items = gathered.map((group, index) => ({
    title: group.title,
    value: group.value,
    evidence: group.evidence,
    response: group.response,
    comparable: group.response !== null && gathered.some((other, otherIndex) => otherIndex !== index && other.response !== null && other.response !== group.response),
    context: { key: group.names.length > 1 ? 'apis.contextMany' : 'apis.contextOne', names: group.names } as ApiMockContext,
  }));
  return { ...header, items };
}

export interface ApiEndpointShown extends Omit<ApiListEndpoint, 'counts'> {
  readonly counts: Listed;
}

export type ApiListShown = { readonly empty: CatalogText } | { readonly nodes: readonly (Omit<ApiListNode, 'systems'> & { readonly systems: readonly { readonly view: string; readonly endpoints: readonly ApiEndpointShown[] }[] })[] };

export interface ApiItemShown {
  readonly title: string;
  /** The first sample of its value, which the comparison writes; absent without one. */
  readonly sample?: string;
  readonly compare: CatalogText | null;
  readonly choices: readonly { readonly index: number; readonly title: string }[];
  readonly response: { readonly samples: SamplesView } | { readonly evidence: OperationEvidence; readonly said: CatalogText };
  readonly context: ViewText;
}

export type ApiDetailShown =
  | { readonly empty: CatalogText }
  | { readonly chosen: string; readonly nature: CatalogText; readonly operation: string; readonly route?: ApiRoute; readonly description?: string; readonly noMock: CatalogText | null; readonly items: readonly ApiItemShown[] };

/** What the APIs view shows for the mode and the endpoint chosen, every text decided. */
export interface ApisScreen {
  readonly list: ApiListShown;
  readonly detail: ApiDetailShown;
}

// The shape of samples is given, not imported: the page, which declares this function too, knows no import.
export function apisScreenOf<Scenario extends ApiScenarioReading>(
  input: ApiViewInput<Scenario>,
  mode: ApiMode,
  chosen: string | null,
  samplesView: (samples: readonly string[] | undefined) => SamplesView,
): ApisScreen {
  const list = apiListOf(input, mode, chosen);
  const detail = apiDetailOf(input, mode, chosen);
  const EVIDENCE_KEYS: Readonly<Record<Exclude<OperationEvidence, 'captured'>, CatalogText['key']>> = { verifiedAbsent: 'apis.verifiedAbsent', unobserved: 'apis.unobserved', leftOut: 'apis.leftOut', skipped: 'apis.skipped', notCaptured: 'apis.notCaptured' };
  const saidOf = (evidence: OperationEvidence): CatalogText =>
    evidence === 'leftOut' && input.leftOutOnStack !== undefined ? { key: 'apis.leftOutOnStack', params: { stack: input.leftOutOnStack } } : { key: EVIDENCE_KEYS[evidence as Exclude<OperationEvidence, 'captured'>] };
  const contextOf = (context: ApiMockContext): ViewText =>
    context.key === 'apis.contextMany' ? { key: context.key, params: { count: context.names.length, names: context.names.join(', ') } } : { key: context.key, params: { name: context.names[0] ?? '' } };
  return {
    list:
      'empty' in list
        ? list
        : { nodes: list.nodes.map((node) => ({ ...node, systems: node.systems.map((system) => ({ view: system.view, endpoints: system.endpoints.map((endpoint) => ({ ...endpoint, counts: listed(endpoint.counts, 'dots') })) })) })) },
    detail:
      'empty' in detail
        ? detail
        : {
            chosen: detail.chosen,
            nature: detail.nature,
            operation: detail.operation,
            ...(detail.route === undefined ? {} : { route: detail.route }),
            ...(detail.description ? { description: detail.description } : {}),
            noMock: detail.noMock ?? null,
            items: detail.items.map((item, index) => {
              const sample = item.value?.samples?.[0];
              return {
                title: item.title,
                ...(sample === undefined ? {} : { sample }),
                compare: item.comparable ? { key: 'apis.compareWith' } : null,
                choices: item.comparable ? apiComparisonChoicesOf(detail.items, index).map((choice) => ({ index: choice, title: detail.items[choice]!.title })) : [],
                response: item.value ? { samples: samplesView(item.value.samples) } : { evidence: item.evidence, said: saidOf(item.evidence) },
                context: contextOf(item.context),
              };
            }),
          },
  };
}

/** The mocks the chosen one compares with: their indexes among the items. Comparing two equal answers teaches nothing. */
export function apiComparisonChoicesOf(items: readonly ApiMockItem[], base: number): number[] {
  const response = items[base]?.response ?? null;
  return items.flatMap((item, index) => (index !== base && item.response !== null && item.response !== response ? [index] : []));
}
