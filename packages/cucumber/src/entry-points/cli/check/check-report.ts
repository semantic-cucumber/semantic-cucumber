import type { MessageKey, Translate } from '../../../i18n';
import type { ScenariosToMigrate } from '../../../model/judgements/project/migration/scenarios-to-migrate';
import type { CheckResult } from '../../../model/check';
import { problemsOf } from './check-problems';
import { refusedByCheck } from './check-refusals';

/** A warning found beside the analysis — generated types out of date, a command without `semantics/`. */
export interface CheckWarning {
  readonly text: string;
  readonly summary: string;
}

/** The report of an analysis, and how many problems it printed: `--strict` fails on each of them. */
export interface CheckReport {
  readonly text: string;
  readonly problems: number;
}

/** What `check` says beside its own findings: facts of the model, and the last run's. Never counted as problems. */
export interface CheckNotes {
  /** The project at another address whose id this one bears. */
  readonly otherAddress?: { readonly name: string; readonly repository: string };
  /** The id of a project that declares none: the one its name gives, to write before that name changes. */
  readonly undeclaredId?: string;
  /** Declared systems no phrase names: scenery, or a state nobody looks at. */
  readonly unmeasuredSystems?: readonly string[];
  readonly toMigrate?: ScenariosToMigrate;
  /** The scenarios of several acts, each at its act too many: they count in no coverage. */
  readonly severalActs?: readonly { readonly place: string; readonly text?: string }[];
  /** On a front, a scenario plays several acts for the gestures it plays beside a use case: other remedies. */
  readonly severalActsOnAFront?: boolean;
  /** `init.ts` as the report names its files, absent while the project calls no `initSemantics`. */
  readonly initFile?: string;
  /** The last run's section, already written: absent when no run was ever played. */
  readonly lastRun?: readonly string[];
  /** Under `--strict`, any problem makes check fail. */
  readonly strict?: boolean;
  /** `semantic-cucumber.json` holds what check refuses, outside what it analysed. */
  readonly refusedConfiguration?: boolean;
}

/**
 * Always says what it looked at, above all when it finds nothing: silence reads the same as « never ran ». Each finding
 * says what is wrong, what follows from it and what to do: the roles first, being what
 * the analysis is for; then the notes, and what the last run showed. It ends on the problems counted, then where the
 * details are.
 */
export function reportCheck(result: CheckResult, translate: Translate<MessageKey>, warnings: readonly CheckWarning[] = [], notes: CheckNotes = {}): CheckReport {
  const header = translate('check.header', {
    features: translate('counts.features', { count: result.featureFiles }),
    steps: translate('counts.steps', { count: result.steps }),
    definitions: translate('counts.definitions', { count: result.declarations }),
  });

  // Nothing semantic yet: every step is plain Cucumber, and « no mismatch » would read as a clean suite.
  const semanticSteps = result.models.reduce((total, model) => total + (model.semanticSteps ?? 0), 0);
  const semanticDefinitions = result.editor.declarations.filter((declaration) => declaration.operation !== undefined).length;
  if (semanticDefinitions === 0 && semanticSteps === 0 && result.findings.length === 0 && warnings.length === 0 && !refusedByCheck(result)) {
    return { text: [header, translate('check.noSemanticStep'), firstGesture(notes, translate), ...otherAddressSaid(notes, translate)].join('\n'), problems: 0 };
  }

  const problems = [...problemsOf(result, translate), ...warnings.map(({ text, summary }) => ({ lines: [text], summary }))];
  const blocks = [
    result.findings.length > 0 ? [] : semanticSteps === 0 ? writtenAndNotPlayed(semanticDefinitions, translate) : [translate('check.roles.clean')],
    ...problems.map((problem) => problem.lines),
    sharedMessageNamesNote(result.sharedMessageNames, translate),
    ...notesOf(notes, translate),
  ].filter((lines) => lines.length > 0);
  const lines = [header, ...blocks.flatMap((block) => ['', ...block])];
  // A cross is what makes check fail: the reader of a CI log sorts its lines by it.
  const failsCheck = refusedByCheck(result) || notes.strict === true || notes.refusedConfiguration === true;
  if (notes.lastRun !== undefined && notes.lastRun.length > 0) lines.push('', ...notes.lastRun);
  lines.push(
    '',
    problems.length === 0
      ? translate('check.verdict.clean')
      : translate(failsCheck ? 'check.verdict.problems' : 'check.verdict.warnings', { count: problems.length, problems: problems.map((problem) => problem.summary).join(', ') }),
    translate('check.readFurther'),
  );
  return { text: lines.join('\n'), problems: problems.length };
}

function otherAddressSaid({ otherAddress }: CheckNotes, translate: Translate<MessageKey>): string[] {
  return otherAddress === undefined ? [] : [translate('check.otherAddress', otherAddress)];
}

/** Sent back to `init`, a suite that already called it reads as a broken setup. */
function firstGesture({ initFile }: CheckNotes, translate: Translate<MessageKey>): string {
  return initFile === undefined ? translate('check.startWith') : translate('check.writeFirstStep', { file: initFile });
}

/**
 * The start of a migration: definitions exist, and every scenario that uses their phrases keeps a classic step. Said
 * in place of « the roles hold », which no step played would make read as a clean suite.
 */
function writtenAndNotPlayed(semanticDefinitions: number, translate: Translate<MessageKey>): string[] {
  return [translate('check.noScenarioPlaysSemantic', { count: semanticDefinitions }), translate('check.noScenarioPlaysSemantic.why')];
}

function notesOf(notes: CheckNotes, translate: Translate<MessageKey>): string[][] {
  const systems = notes.unmeasuredSystems ?? [];
  return [
    otherAddressSaid(notes, translate),
    notes.undeclaredId === undefined ? [] : [translate('check.projectNotIdentified'), translate('check.projectNotIdentified.remedy', { id: notes.undeclaredId })],
    systems.length === 0 ? [] : [translate('check.unmeasured', { count: systems.length, names: systems.join(', ') }), translate('check.unmeasured.remedy', { count: systems.length })],
    toMigrateNote(notes.toMigrate, translate),
    severalActsNote(notes.severalActs ?? [], notes.severalActsOnAFront === true, translate),
    notes.lastRun === undefined ? [translate('check.lastRun.none')] : [],
  ];
}

function sharedMessageNamesNote(shared: CheckResult['sharedMessageNames'], translate: Translate<MessageKey>): string[] {
  if (shared.length === 0) return [];
  const addresses = ({ sites }: CheckResult['sharedMessageNames'][number]): string =>
    sites.map(({ bus, topic, file, line }) => `${bus === undefined ? '' : `${bus} · `}${topic} ${file}:${line}`).join(', ');
  return [
    translate('check.sharedMessageNames', { count: shared.length }),
    ...shared.map((message) => `    ${message.name}   ${addresses(message)}`),
    translate('check.sharedMessageNames.limit'),
  ];
}

function toMigrateNote(toMigrate: ScenariosToMigrate | undefined, translate: Translate<MessageKey>): string[] {
  if (toMigrate === undefined || toMigrate.count === 0) return [];
  return [
    translate('check.toMigrate', { count: toMigrate.count, total: toMigrate.total }),
    ...toMigrate.byReason.map(({ reason, count }) => translate(`check.toMigrate.${reason}`, { count })),
  ];
}

function severalActsNote(scenarios: readonly { readonly place: string; readonly text?: string }[], onAFront: boolean, translate: Translate<MessageKey>): string[] {
  if (scenarios.length === 0) return [];
  const width = Math.max(...scenarios.map(({ place }) => place.length));
  return [
    translate('check.severalActs', { count: scenarios.length }),
    ...scenarios.map(({ place, text }) => `    ${place.padEnd(width)}${text === undefined ? '' : `   ${text}`}`),
    translate(onAFront ? 'check.severalActs.remedyOnAFront' : 'check.severalActs.remedy'),
  ];
}
