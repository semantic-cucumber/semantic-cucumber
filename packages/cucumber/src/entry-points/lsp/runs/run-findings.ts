import { isActorsAct } from '../../../vocabulary/steps/convention';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { missedOutagesOf } from '../../../model/dependencies/dependency-outage';
import type { Translator } from '../../../i18n';
import type { EditorProject, ResolvedStep } from '../workspace/editor-project';
import { readScenarioRunLines } from '../workspace/feature-steps';
import { playedScenarioOf } from './run-models';
import { lineRange } from '../workspace/locations';
import { DIAGNOSTIC_SOURCES, type Range } from '../protocol';
import type { FoundRun, RunModels } from './run-models';
import { scenarioHolding } from '../workspace/scopes';
import { referencesOf } from '../workspace/touched-systems';
import { unmockedQueriesOwedBy } from '../../../model/judgements/project/run/gaps/unmocked-gap';
import { unverifiedEffectsOf } from '../../../model/judgements/project/migration/unverified-effects';
import { writesReadAsStateOf, type ChangeVerb, type WriteReadAsState } from '../../../model/judgements/project/migration/writes-read-as-state';
import { sliceOf } from '../../../model/scenario-building/system-resolver';
import type { WrittenCheck } from '../../../authoring/source/written-checks';

export type FindingKind = 'uncalledStub' | 'missedOutage' | 'unmockedQuery' | 'earlyEmptiness' | 'silentEffect' | 'writeReadAsState' | 'possibleLeak' | 'unjudgedSuccess';

/** The check of a definition whose verb alone changes: its callback reads the same value under the other verb. */
export interface VerbChange {
  readonly uri: string;
  readonly check: WrittenCheck;
  readonly verb: ChangeVerb;
}

export interface RunFinding {
  readonly kind: FindingKind;
  readonly range: Range;
  readonly severity: 1 | 2 | 3;
  readonly source: string;
  readonly message: string;
  /** What a quick fix reads back from the editor: the finding it answers, and the change it writes. */
  readonly code?: 'writeReadAsState';
  readonly data?: VerbChange;
}

/**
 * What the last run found wrong in each scenario of a feature, on the line where it gets fixed: a stub never called or a
 * failure never met on the Given that posed it, an effect nothing checks on the Then that only reads it as it stands, else
 * on the scenario, a possible leak or an unjudged success on its When.
 * Only read: the library measured them; a step is found again by what it touches, never by a line the run remembered.
 */
export function runFindings(project: EditorProject, file: string, text: string, steps: readonly ResolvedStep[], runs: RunModels, translate: Translator): RunFinding[] {
  const lines = text.split('\n');
  const feature = path.relative(project.root, file);
  return readScenarioRunLines(text).flatMap((played) => {
    const { line, blockLine } = played;
    const run = runs.find(playedScenarioOf(feature, played));
    if (run?.execution === undefined) return [];
    const scenario = scenarioHolding(steps, steps.find((step) => step.blockLine === blockLine)?.line ?? -1);
    return scenarioFindings(project, run, scenario, headingRange(line, lines[line] ?? ''), translate);
  });
}

/** What the last run found wrong in one scenario, each on the line where it gets fixed. */
export function scenarioFindings(project: EditorProject, { scenario: played, execution }: FoundRun, scenario: readonly ResolvedStep[], onScenario: Range, translate: Translator): RunFinding[] {
  const finding = (kind: FindingKind, range: Range, severity: RunFinding['severity'], message: string): RunFinding => ({ kind, range, severity, source: DIAGNOSTIC_SOURCES.lastRun, message });
  const findings: RunFinding[] = [];
  for (const stub of execution?.uncalledStubs ?? []) {
    const step = scenario.find((candidate) => stubsOf(project, candidate).includes(stub));
    findings.push(
      step === undefined
        ? finding('uncalledStub', onScenario, 2, translate('editor.finding.uncalledStubInHelper', { stub }))
        : finding('uncalledStub', stepRange(step), 2, translate('editor.finding.uncalledStub', { stub })),
    );
  }
  for (const missed of missedOutagesOf(execution ?? {})) {
    const step = puttingDown(project, scenario, missed);
    findings.push(finding('missedOutage', step === undefined ? onScenario : stepRange(step), 2, translate('editor.finding.missedOutage', { failure: missed })));
  }
  for (const operation of unmockedQueriesOwedBy(execution)) findings.push(finding('unmockedQuery', onScenario, 2, translate('editor.finding.unmockedQuery', { operation })));
  for (const early of execution?.earlyEmptiness ?? []) {
    const step = scenario.find((candidate) => candidate.text === early.text);
    findings.push(finding('earlyEmptiness', step === undefined ? onScenario : stepRange(step), 2, translate('editor.finding.earlyEmptiness')));
  }
  const readAsState = writesReadAsStateOf(scenario.map((step) => readingsOf(project, step)), execution);
  for (const effect of unverifiedEffectsOf(execution)) {
    const system = effect.systemKey ?? effect.system;
    const advised = readAsState.find((advice) => advice.written === system);
    const reading = advised === undefined ? undefined : scenario.find((step) => step.line === advised.line);
    if (advised === undefined || reading === undefined) findings.push(finding('silentEffect', onScenario, 3, translate('editor.finding.silentEffect', { system })));
    else findings.push(readAsStateFinding(project, reading, advised, translate));
  }

  const act = scenario.find((step) => step.played[0]?.matches.some(({ declaration }) => isActorsAct(declaration.operation)));
  const onAct = act === undefined ? onScenario : stepRange(act);
  switch (played.scope?.reading) {
    case 'possibleLeak':
      findings.push(finding('possibleLeak', onAct, 1, translate('editor.finding.leak')));
      break;
    case 'unjudgedSuccess':
      findings.push(finding('unjudgedSuccess', onAct, 3, translate('editor.finding.unjudgedSuccess')));
      break;
  }
  return findings;
}

function readAsStateFinding(project: EditorProject, step: ResolvedStep, advised: WriteReadAsState, translate: Translator): RunFinding {
  const change = verbChangeOf(project, step, advised);
  return {
    kind: 'writeReadAsState',
    range: stepRange(step),
    severity: 3,
    source: DIAGNOSTIC_SOURCES.lastRun,
    message: translate(advised.guessed ? 'editor.finding.writeReadAsStateGuessed' : 'editor.finding.writeReadAsState', { system: advised.written, verb: advised.verb }),
    code: 'writeReadAsState',
    ...(change === undefined ? {} : { data: change }),
  };
}

/** The systems a step reads as they stand, named as a run names them: what the judgement of a write only read needs. */
function readingsOf(project: EditorProject, step: ResolvedStep): { text: string; role: string | undefined; line: number; systems: { key: string; mentioned: true; reads?: string }[] } {
  const systems = stateChecksOf(step).flatMap(({ check }) => {
    const key = project.systems.find((site) => site.variable === check.observes.split('.')[0])?.canonicalName;
    const slice = sliceOf(check.observes);
    return key === undefined ? [] : [{ key, mentioned: true as const, ...(slice === undefined ? {} : { reads: `${key}.${slice}` }) }];
  });
  return { text: step.text, role: step.role, line: step.line, systems };
}

function stateChecksOf(step: ResolvedStep) {
  return (step.played[0]?.matches ?? []).flatMap(({ declaration }) =>
    (declaration.checks ?? []).filter((check) => check.verb === 'holdsIn' && check.absent !== true).map((check) => ({ declaration, check })),
  );
}

const KEPT_BY_THE_BROWSER = new Set(['BrowserStorage', 'BrowserDatabase']);

/**
 * Only for what the browser keeps under one name, whose `.changedIn` hands its callback what a `.holdsIn` hands it. On a
 * table the callback of a `.holdsIn` reads the table and the one of a `.createdIn` its new rows: the author writes it anew.
 */
function verbChangeOf(project: EditorProject, step: ResolvedStep, advised: WriteReadAsState): VerbChange | undefined {
  for (const { declaration, check } of stateChecksOf(step)) {
    const site = project.systems.find((candidate) => candidate.variable === check.observes.split('.')[0]);
    const slice = sliceOf(check.observes);
    if (site?.canonicalName === undefined || slice === undefined || `${site.canonicalName}.${slice}` !== advised.written || !KEPT_BY_THE_BROWSER.has(site.kind)) continue;
    return { uri: pathToFileURL(path.resolve(project.root, declaration.file)).href, check: { phrase: declaration.source, verb: 'holdsIn', observes: check.observes }, verb: advised.verb };
  }
  return undefined;
}

/**
 * The step that put down what the run names: the one that names it exactly, a whole system or one of its operations,
 * else one that puts down an operation of the system named.
 */
function puttingDown(project: EditorProject, scenario: readonly ResolvedStep[], missed: string): ResolvedStep | undefined {
  const named = (candidate: ResolvedStep) => namedBy(project, candidate).map(({ name }) => name);
  return scenario.find((candidate) => named(candidate).includes(missed)) ?? scenario.find((candidate) => stubsOf(project, candidate).some((stub) => stub.startsWith(`${missed}:`)));
}

/** The stubs a step may pose, named as the run names them: `<system's canonical name>:<operation>`. */
function stubsOf(project: EditorProject, step: ResolvedStep): string[] {
  return namedBy(project, step).flatMap(({ name, operation }) => (operation ? [name] : []));
}

/** What a step names, as the run names it: a whole system by its canonical name, an operation under it. */
function namedBy(project: EditorProject, step: ResolvedStep): { readonly name: string; readonly operation: boolean }[] {
  return (step.played[0]?.matches ?? []).flatMap(({ declaration }) =>
    referencesOf(declaration, project.systems).flatMap(({ system, path: reference }) => {
      if (system?.canonicalName === undefined) return [];
      const operation = reference[0];
      return [operation === undefined ? { name: system.canonicalName, operation: false } : { name: `${system.canonicalName}:${operation}`, operation: true }];
    }),
  );
}

const stepRange = (step: ResolvedStep): Range => lineRange(step.line, step.textStart, step.textEnd);

function headingRange(line: number, written: string): Range {
  const start = written.length - written.trimStart().length;
  return lineRange(line, start, written.trimEnd().length);
}
