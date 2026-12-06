import { reachedItsChecks } from '../../../../../../../../model/judgements/project/migration/unverified-effects';
import { httpCodeToneOf, type ResponseTone } from '../../../../../../../ui/http-code-tone';
import { catalogText, listed, type CatalogText, type Listed, type ViewText } from '../../../../../../../../support/view-text';
import type { BoxRun } from '../box/box-stage';
import { documentationPage } from '../../../../../../../../vocabulary/documentation';
import { isUnnamedActor } from '../../../../../../../../model/sequence/sequence-view';

export interface SequenceRunReading extends BoxRun {
  readonly sequence?: unknown;
  readonly sequenceView?: { readonly messages: readonly unknown[]; readonly technical: readonly unknown[] } | null;
  readonly requests?: readonly { readonly method: string; readonly path: string; readonly request?: string; readonly response?: string }[];
}

export type SequenceShown =
  { readonly kind: 'setup' } | { readonly kind: 'none' } | { readonly kind: 'technicalOnly'; readonly count: number } | { readonly kind: 'diagram' };

export interface SequenceDiagnosisReading {
  readonly stage: string;
  readonly startedByCompose?: boolean;
  readonly packageFound?: boolean;
}

export type SequenceSetupStepKey = 'declare' | 'install' | 'start' | 'forward';

/** `check`: a step the diagnosis knows one of two missed, without knowing which. */
export type SequenceSetupStepState = 'done' | 'current' | 'todo' | 'check';

export type SequenceSetup =
  | { readonly quiet: 'untraced' | 'otherSdk' }
  | {
      readonly where: 'compose' | 'other';
      readonly steps: readonly { readonly key: SequenceSetupStepKey; readonly done: boolean; readonly state: SequenceSetupStepState }[];
      readonly done: number;
      readonly next: 'instrument' | 'run';
    };

export interface SequenceMessageReading {
  readonly label: string;
  readonly effect?: string;
  readonly answered?: number;
  readonly detail:
    | { readonly kind: 'entry'; readonly request: number }
    | { readonly kind: 'message'; readonly direction: string; readonly topic?: string }
    | { readonly kind: 'rows'; readonly rows: readonly unknown[] }
    | { readonly kind: 'effects'; readonly effects: readonly { readonly channel: 'observed' | 'consumed' | 'silent'; readonly index: number }[] }
    | { readonly kind: 'span'; readonly declared?: { readonly system: string; readonly description: string } };
}

export interface SequenceStepReading {
  readonly category: string;
  readonly name: string;
  readonly target?: string;
  readonly status: string;
  readonly startUnixNano?: string;
  readonly endUnixNano?: string;
  readonly attributes?: Readonly<Record<string, unknown>>;
}

export type SequenceDetail =
  | {
      readonly kind: 'entry';
      readonly label: string;
      readonly exchange?: { readonly method: string; readonly path: string; readonly request?: string; readonly response?: string };
    }
  | { readonly kind: 'message'; readonly label: string; readonly direction: string; readonly topic?: string; readonly body?: unknown }
  | { readonly kind: 'rows'; readonly label: string; readonly rows: readonly unknown[] }
  | { readonly kind: 'effects'; readonly payloads: readonly unknown[] }
  | {
      readonly kind: 'span';
      readonly category: string;
      readonly name: string;
      readonly target?: string;
      readonly declared?: { readonly system: string; readonly description: string };
      readonly status: string;
      readonly durationMs?: number;
      readonly attributes: readonly (readonly [string, string])[];
    };

export interface SequenceSetupReading extends SequenceDiagnosisReading {
  readonly configFile: string;
  readonly declarationLine: string;
  readonly installCommand: string;
  readonly startCommand: string;
}

export interface SequenceDiagramReading {
  readonly participants: readonly { readonly name: string; readonly kind: string; readonly label: string }[];
  readonly messages: readonly (SequenceMessageReading & { readonly from: number; readonly to: number; readonly category: string; readonly step: number })[];
  readonly rows: readonly { readonly kind: string; readonly message: number }[];
  readonly technical: readonly { readonly step: number; readonly path: string }[];
}

export interface SequenceSetupStepShown {
  readonly key: SequenceSetupStepKey;
  readonly state: SequenceSetupStepState;
  readonly mark: string;
  readonly title: CatalogText;
  readonly tag: CatalogText | null;
  readonly body: {
    readonly text: CatalogText;
    readonly command: string;
    readonly copy: CatalogText;
    readonly note: CatalogText | null;
    readonly add: CatalogText | null;
  } | null;
}

export interface SequenceRowShown {
  readonly kind: string;
  readonly message: number;
  readonly from: number;
  readonly to: number;
  readonly category: string;
  readonly label: { readonly text: string; readonly title: ViewText; readonly silent: boolean; readonly back: boolean; readonly tone: ResponseTone | null };
}

/** What the sequence view shows for a scenario: its setup guide, an empty state, or its diagram, every text decided. */
export type SequenceScreen =
  | { readonly kind: 'setupQuiet'; readonly title: CatalogText; readonly text: CatalogText }
  | {
      readonly kind: 'setup';
      readonly title: CatalogText;
      readonly intro: CatalogText;
      readonly progress: { readonly percent: number; readonly label: CatalogText };
      readonly steps: readonly SequenceSetupStepShown[];
      readonly next: { readonly label: CatalogText; readonly warn: boolean };
    }
  | { readonly kind: 'none' | 'technicalOnly'; readonly title: CatalogText; readonly hint: CatalogText }
  | {
      readonly kind: 'diagram';
      readonly participants: readonly { readonly kind: string; readonly label: ViewText }[];
      readonly rows: readonly SequenceRowShown[];
      readonly foot: CatalogText;
      readonly technical: { readonly summary: CatalogText; readonly items: readonly { readonly name: string; readonly path: string }[] } | null;
    };

export type SequenceDetailScreen<Table> =
  | {
      readonly kind: 'entry';
      readonly title: string;
      readonly sub: string | null;
      readonly received: CatalogText;
      readonly request: string | null;
      readonly responseOf: CatalogText;
      readonly response: string | null;
    }
  | { readonly kind: 'message'; readonly title: string; readonly topic: string | null; readonly heading: CatalogText; readonly body: string | null }
  | { readonly kind: 'rows'; readonly title: string; readonly summary: CatalogText; readonly table: Table }
  | { readonly kind: 'effects'; readonly payloads: readonly unknown[] }
  | {
      readonly kind: 'span';
      readonly title: CatalogText;
      readonly target: string | null;
      readonly declared: CatalogText | null;
      readonly meta: Listed;
      readonly attributes: readonly (readonly [string, string])[];
      readonly empty: CatalogText | null;
    };

const SETUP_STEP_NOTES: Readonly<Partial<Record<SequenceSetupStepKey, CatalogText>>> = { declare: { key: 'sequence.setup.versioned' } };

function sequenceSetupStepBodyOf(
  key: SequenceSetupStepKey,
  diagnosis: SequenceSetupReading,
  where: 'compose' | 'other',
  declarable: boolean,
): NonNullable<SequenceSetupStepShown['body']> {
  const texts: Readonly<Record<SequenceSetupStepKey, { readonly text: CatalogText; readonly command: string }>> = {
    declare: { text: { key: 'sequence.setup.step.declare.text', params: { file: diagnosis.configFile } } as CatalogText, command: diagnosis.declarationLine },
    install: { text: { key: 'sequence.setup.step.install.text' }, command: diagnosis.installCommand },
    start: { text: { key: `sequence.setup.step.start.${where}` } as CatalogText, command: diagnosis.startCommand },
    forward: {
      text: { key: `sequence.setup.step.forward.${where}` } as CatalogText,
      command: diagnosis.startedByCompose ? 'SEMANTIC_CUCUMBER_TRACE_FILE: ${SEMANTIC_CUCUMBER_TRACE_FILE:-}' : 'SEMANTIC_CUCUMBER_TRACE_FILE',
    },
  };
  return {
    ...texts[key],
    copy: { key: 'sequence.setup.copy' },
    note: SETUP_STEP_NOTES[key] ?? null,
    add: key === 'declare' && declarable ? { key: 'sequence.setup.add' } : null,
  };
}

function quietTextOf(quiet: 'untraced' | 'otherSdk'): CatalogText {
  if (quiet === 'otherSdk') return catalogText('sequence.setup.otherSdk', { docs: documentationPage('run/sequence-diagrams#existing-sdk') });
  return catalogText('sequence.setup.untraced');
}

function sequenceSetupScreenOf(diagnosis: SequenceSetupReading, declarable: boolean): SequenceScreen {
  const setup = sequenceSetupOf(diagnosis);
  if ('quiet' in setup) return { kind: 'setupQuiet', title: { key: 'sequence.none' }, text: quietTextOf(setup.quiet) };
  return {
    kind: 'setup',
    title: { key: 'sequence.setup.title' },
    intro: { key: 'sequence.setup.intro' },
    progress: { percent: setup.done * 25, label: { key: 'sequence.setup.progress', params: { count: setup.done, total: setup.steps.length } } },
    steps: setup.steps.map((step, index) => ({
      key: step.key,
      state: step.state,
      mark: step.done ? '✓' : String(index + 1),
      title: { key: `sequence.setup.step.${step.key}.title` } as CatalogText,
      tag: step.done ? { key: 'sequence.setup.done' } : step.state === 'check' ? { key: 'sequence.setup.toCheck' } : null,
      body: step.done ? null : sequenceSetupStepBodyOf(step.key, diagnosis, setup.where, declarable),
    })),
    next:
      setup.next === 'instrument'
        ? { label: { key: 'sequence.setup.next.instrument' }, warn: true }
        : { label: { key: 'sequence.setup.next.run' }, warn: false },
  };
}

function sequenceRowLabelOf(kind: string, message: SequenceDiagramReading['messages'][number], failed: boolean, effectsJudged: boolean): SequenceRowShown['label'] {
  if (kind === 'return') {
    const back = returnArrowOf(message, failed);
    return { text: back.text, title: { key: 'sequence.responseTitle', params: { label: back.titleLabel } }, silent: false, back: true, tone: back.tone };
  }
  if (kind === 'self') return { text: message.label, title: message.label, silent: false, back: false, tone: null };
  const forward = forwardArrowOf(message, effectsJudged);
  return {
    text: forward.text,
    title: forward.silent ? { key: 'sequence.silentWrite', params: { label: message.label } } : message.label,
    silent: forward.silent,
    back: false,
    tone: null,
  };
}

export function sequenceScreenOf(
  run: (SequenceRunReading & { readonly sequence?: { readonly steps?: readonly { readonly name?: string }[] } | null }) | undefined,
  diagnosis: SequenceSetupReading | null,
  declarable: boolean,
): SequenceScreen {
  const sequenceShown = sequenceShownOf(run, diagnosis !== null);
  if (sequenceShown.kind === 'setup' && diagnosis !== null) return sequenceSetupScreenOf(diagnosis, declarable);
  if (sequenceShown.kind === 'technicalOnly')
    return { kind: 'technicalOnly', title: { key: 'sequence.noBusiness' }, hint: { key: 'sequence.technicalOnly', params: { count: sequenceShown.count } } };
  if (sequenceShown.kind !== 'diagram') return { kind: 'none', title: { key: 'sequence.none' }, hint: { key: 'sequence.noneHint' } };
  const view = run?.sequenceView as unknown as SequenceDiagramReading;
  const steps = run?.sequence?.steps ?? [];
  return {
    kind: 'diagram',
    participants: view.participants.map((participant) => ({ kind: participant.kind, label: isUnnamedActor(participant) ? catalogText('sequence.unnamedActor') : participant.label })),
    rows: view.rows.map((row) => {
      const message = view.messages[row.message]!;
      return {
        kind: row.kind,
        message: row.message,
        from: message.from,
        to: message.to,
        category: message.category,
        label: sequenceRowLabelOf(row.kind, message, run?.response?.message === row.message, reachedItsChecks(run)),
      };
    }),
    foot: { key: 'sequence.foot', params: { count: view.messages.length } },
    technical:
      view.technical.length === 0
        ? null
        : {
            summary: { key: 'sequence.technicalCalls', params: { count: view.technical.length } },
            items: view.technical.map((call) => ({ name: steps[call.step]?.name || '', path: call.path })),
          },
  };
}

function sequencePrettyOf(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  try {
    return JSON.stringify(JSON.parse(value as string), null, 2);
  } catch {
    return String(value);
  }
}

// The table of rows is given, not imported: the page, which declares this function too, knows no import.
export function sequenceDetailScreenOf<Table>(
  message: SequenceMessageReading,
  step: SequenceStepReading,
  run: SequenceRunReading | undefined,
  project: string | undefined,
  rowsTable: (rows: readonly unknown[]) => Table,
): SequenceDetailScreen<Table> {
  const detail = sequenceDetailOf(message, step, run);
  if (detail.kind === 'entry') {
    const app: ViewText = project || { key: 'sequence.testedApp' };
    const exchange = detail.exchange;
    return {
      kind: 'entry',
      title: detail.label,
      sub: exchange ? `${exchange.method} ${exchange.path}` : null,
      received: { key: 'sequence.requestReceived', params: { app } },
      request: sequencePrettyOf(exchange?.request),
      responseOf: { key: 'sequence.responseOf', params: { app } },
      response: sequencePrettyOf(exchange?.response),
    };
  }
  if (detail.kind === 'message')
    return {
      kind: 'message',
      title: detail.label,
      topic: detail.topic ?? null,
      heading: { key: detail.direction === 'received' ? 'box.eventReceived' : 'sequence.eventEmitted' },
      body: sequencePrettyOf(detail.body),
    };
  if (detail.kind === 'rows')
    return {
      kind: 'rows',
      title: detail.label,
      summary: { key: 'sequence.rowsWritten', params: { count: detail.rows.length } },
      table: rowsTable(detail.rows),
    };
  if (detail.kind === 'effects') return { kind: 'effects', payloads: detail.payloads };
  return {
    kind: 'span',
    title: catalogText('sequence.detail.title', { category: detail.category, name: detail.name }),
    target: detail.target ?? null,
    declared: detail.declared ? catalogText('sequence.detail.declared', { system: detail.declared.system, description: detail.declared.description }) : null,
    meta: listed(
      [catalogText('sequence.status', { status: detail.status }), ...(detail.durationMs !== undefined ? [`${detail.durationMs.toFixed(1)} ms`] : [])],
      'dots',
    ),
    attributes: detail.attributes,
    empty: detail.attributes.length === 0 ? { key: 'sequence.noPayload' } : null,
  };
}

export function sequenceShownOf(run: SequenceRunReading | undefined, hasDiagnosis: boolean): SequenceShown {
  const view = run?.sequenceView;
  if (!run?.sequence || !view) return hasDiagnosis ? { kind: 'setup' } : { kind: 'none' };
  return view.messages.length ? { kind: 'diagram' } : { kind: 'technicalOnly', count: view.technical.length };
}

/** The steps are all done where the trace waits on a choice in the service's code, which the README explains. */
/** A run that wrote no trace: the service missed the instrumentation or the variable, and the trace cannot tell which. */
const UNTOLD_APART: readonly SequenceSetupStepKey[] = ['start', 'forward'];

export function sequenceSetupOf(diagnosis: SequenceDiagnosisReading): SequenceSetup {
  if (diagnosis.stage === 'untraced') return { quiet: 'untraced' };
  if (diagnosis.stage === 'other-sdk') return { quiet: 'otherSdk' };
  const done: Readonly<Record<SequenceSetupStepKey, boolean>> = {
    declare: diagnosis.stage !== 'declare',
    install: Boolean(diagnosis.packageFound),
    start: false,
    forward: false,
  };
  const keys: SequenceSetupStepKey[] = ['declare', 'install', 'start', 'forward'];
  const current = keys.findIndex((key) => !done[key]);
  const stateOf = (key: SequenceSetupStepKey, index: number): SequenceSetupStepState => {
    if (done[key]) return 'done';
    if (diagnosis.stage === 'instrument' && UNTOLD_APART.includes(key)) return 'check';
    return index === current ? 'current' : 'todo';
  };
  return {
    where: diagnosis.startedByCompose ? 'compose' : 'other',
    steps: keys.map((key, index) => ({ key, done: done[key], state: stateOf(key, index) })),
    done: keys.filter((key) => done[key]).length,
    next: diagnosis.stage === 'instrument' ? 'instrument' : 'run',
  };
}

/** A write no phrase checked says so on its own arrow, not only in the list under the diagram. */
export function forwardArrowOf(message: SequenceMessageReading, effectsJudged: boolean): { readonly text: string; readonly silent: boolean } {
  const silent = effectsJudged && message.effect === 'silent';
  return { text: silent ? `⚠ ${message.label}` : message.label, silent };
}

export function returnArrowOf(message: SequenceMessageReading, failed = false): { readonly text: string; readonly titleLabel: string; readonly tone: ResponseTone | null } {
  const titleLabel = message.answered ? `${message.answered} · ${message.label}` : message.label;
  return { text: `↳ ${titleLabel}`, titleLabel, tone: answerToneOf(message.answered, failed) };
}

function answerToneOf(answered: number | undefined, failed: boolean): ResponseTone | null {
  if (answered === undefined) return null;
  return failed ? 'failed' : httpCodeToneOf(answered);
}

function spanDurationMsOf(step: SequenceStepReading): number | undefined {
  try {
    return Number(BigInt(step.endUnixNano ?? '') - BigInt(step.startUnixNano ?? '')) / 1e6;
  } catch {
    return undefined;
  }
}

export function sequenceDetailOf(message: SequenceMessageReading, step: SequenceStepReading, run: SequenceRunReading | undefined): SequenceDetail {
  const detail = message.detail;
  const attributes = step.attributes ?? {};
  if (detail.kind === 'entry') {
    const exchange = run?.requests?.[detail.request];
    return { kind: 'entry', label: message.label, ...(exchange ? { exchange } : {}) };
  }
  if (detail.kind === 'message')
    return {
      kind: 'message',
      label: message.label,
      direction: detail.direction,
      ...(detail.topic ? { topic: detail.topic } : {}),
      body: attributes['messaging.message.body'],
    };
  if (detail.kind === 'rows') return { kind: 'rows', label: message.label, rows: detail.rows };
  if (detail.kind === 'effects') {
    const channels = { observed: run?.observedEffects ?? [], consumed: run?.consumedQueries ?? [], silent: run?.silentEffects ?? [] };
    return { kind: 'effects', payloads: detail.effects.map((reference) => channels[reference.channel][reference.index]).filter(Boolean) };
  }
  const durationMs = spanDurationMsOf(step);
  return {
    kind: 'span',
    category: step.category,
    name: step.name,
    ...(step.target ? { target: step.target } : {}),
    ...(detail.declared ? { declared: detail.declared } : {}),
    status: step.status,
    ...(durationMs !== undefined ? { durationMs } : {}),
    attributes: Object.keys(attributes)
      .sort()
      .map((name) => [name, String(attributes[name])] as const),
  };
}
