import type { MessageKey } from '../../../../i18n/catalogs';
import type { Translate } from '../../../../i18n/translate';

/** The words the console of a project's page says, in the page's language, their parameters kept between braces. */
export interface RunWords {
  readonly running: string;
  readonly finished: string;
  readonly failed: string;
  /** The run could not even be asked for: the server did not answer. */
  readonly unreachable: string;
  readonly refused: string;
  readonly noStep: string;
  readonly copy: string;
  readonly copied: string;
  readonly tailOf: string;
  readonly node: string;
  readonly command: string;
  readonly log: string;
  readonly nodeFromServer: string;
  readonly nodeFromTerminal: string;
  readonly nodeMissing: string;
  readonly stop: string;
  readonly forceStop: string;
  readonly stopping: string;
  readonly stoppingForced: string;
  readonly stopped: string;
  readonly backfillRunning: string;
  readonly backfillFailed: string;
  readonly backfillFailedSilently: string;
}

/** A scenario as the run's stream tells it. */
export interface StreamedScenario {
  readonly name: string;
  readonly status: string;
  readonly steps?: readonly {
    readonly text: string;
    readonly status: string;
  }[];
}

export type LineTone = 'st-passed' | 'st-failed' | 'st-other';

export interface ConsoleStep {
  readonly glyph: string;
  readonly tone: LineTone;
  readonly text: string;
}

export interface ScenarioLine {
  readonly glyph: string;
  readonly tone: LineTone;
  readonly name: string;
  readonly steps: readonly ConsoleStep[];
  readonly noStep: string | null;
  readonly copied: string;
}

export interface RunStopping {
  readonly status: string;
  readonly stop: string;
  readonly stopShown: boolean;
}

/** How a run ended, as the stream's last word says it. */
export interface RunDone {
  readonly success?: boolean;
  readonly reported?: boolean;
  readonly stopped?: 'gentle' | 'forced';
}

export interface RunEnd {
  readonly status: string;
  readonly forcedShown: boolean;
  readonly reportShown: boolean;
}

/** A run that stopped before its scenarios, as the stream tells it. */
export interface StreamedFailure {
  readonly reason?: string;
  readonly diagnosis?: {
    readonly cause: string;
    readonly action: string;
    readonly command?: string;
  };
  readonly facts?: {
    readonly node?: string;
    readonly nodeFrom?: string;
    readonly command?: string;
    readonly log?: string;
  };
  readonly tail?: readonly string[];
  readonly logName?: string;
}

export interface RunFact {
  readonly label: string;
  readonly value: string;
}

export interface RunFailureShown {
  readonly reason: string;
  readonly diagnosis: {
    readonly cause: string;
    readonly action: string;
    readonly command: string | null;
  } | null;
  readonly facts: readonly RunFact[];
  readonly tail: {
    readonly title: string;
    readonly text: string;
    readonly shown: boolean;
  };
  readonly logHref: string | null;
}

/** The rebuilding of the past, as the server answers. */
export interface BackfillStatus {
  readonly state: string;
  readonly done?: number;
  readonly total?: number;
  readonly reason?: string;
}

export type BackfillShown =
  | { readonly kind: 'running'; readonly text: string }
  | { readonly kind: 'failed'; readonly text: string }
  | { readonly kind: 'done' }
  | { readonly kind: 'idle' };

export function runWordsOf(translate: Translate<MessageKey>): RunWords {
  return {
    running: translate('splash.running'),
    finished: translate('splash.finished'),
    failed: translate('splash.failed'),
    unreachable: translate('splash.unreachable'),
    refused: translate('splash.refused'),
    noStep: translate('splash.noStep'),
    copy: translate('splash.copy'),
    copied: translate('splash.copied'),
    tailOf: translate('splash.failure.tailOf', { log: '{log}' }),
    node: translate('splash.failure.node'),
    command: translate('splash.failure.command'),
    log: translate('splash.failure.log'),
    nodeFromServer: translate('run.failure.nodeFromServer'),
    nodeFromTerminal: translate('run.failure.nodeFromTerminal'),
    nodeMissing: translate('splash.failure.nodeMissing'),
    stop: translate('splash.stop'),
    forceStop: translate('splash.forceStop'),
    stopping: translate('splash.stopping'),
    stoppingForced: translate('splash.stoppingForced'),
    stopped: translate('splash.stopped'),
    backfillRunning: translate('splash.backfill.running', {
      done: '{done}',
      total: '{total}',
    }),
    backfillFailed: translate('splash.backfill.failed', { reason: '{reason}' }),
    backfillFailedSilently: translate('splash.backfill.failedSilently'),
  };
}

/** A scenario as the console lists it: its status, its name without the feature's prefix, its steps. */
export function scenarioLineOf(scenario: StreamedScenario, words: RunWords): ScenarioLine {
  const glyph = (status: string): string => (status === 'passed' ? '✓' : status === 'failed' ? '✗' : '·');
  const tone = (status: string): LineTone => (status === 'passed' ? 'st-passed' : status === 'failed' ? 'st-failed' : 'st-other');
  const name = String(scenario.name).replace(/^\[[^\]]*\]:\s*/, '');
  const steps = (scenario.steps ?? []).map((step) => ({
    glyph: glyph(step.status),
    tone: tone(step.status),
    text: step.text,
  }));
  return {
    glyph: glyph(scenario.status),
    tone: tone(scenario.status),
    name,
    steps,
    noStep: steps.length === 0 ? words.noStep : null,
    copied: `${glyph(scenario.status)} ${name}\n`,
  };
}

export function runStoppingOf(forced: boolean, words: RunWords): RunStopping {
  return {
    status: forced ? words.stoppingForced : words.stopping,
    stop: words.forceStop,
    stopShown: !forced,
  };
}

export function runEndOf(done: RunDone, words: RunWords): RunEnd {
  const status = done.stopped ? words.stopped : done.success ? words.finished : words.failed;
  return {
    status,
    forcedShown: done.stopped === 'forced',
    reportShown: Boolean(done.success || done.reported),
  };
}

/** A run that stopped before its scenarios: the likely cause, the facts, the end of the log. */
export function runFailureOf(failure: StreamedFailure, logAddress: string | null, words: RunWords): RunFailureShown {
  const facts = failure.facts ?? {};
  const origin = facts.nodeFrom === 'server' ? words.nodeFromServer : words.nodeFromTerminal;
  const tail = failure.tail ?? [];
  const diagnosis = failure.diagnosis;
  return {
    reason: failure.reason || '',
    diagnosis: diagnosis
      ? {
          cause: diagnosis.cause,
          action: diagnosis.action,
          command: diagnosis.command ? diagnosis.command : null,
        }
      : null,
    facts: [
      {
        label: words.node,
        value: facts.node ? `${facts.node}, ${origin}` : `${words.nodeMissing} (${origin})`,
      },
      { label: words.command, value: facts.command || '' },
      ...(facts.log ? [{ label: words.log, value: facts.log }] : []),
    ],
    tail: {
      title: words.tailOf.replace('{log}', facts.log || ''),
      text: tail.join('\n'),
      shown: tail.length > 0,
    },
    logHref: logAddress && failure.logName ? logAddress + encodeURIComponent(failure.logName) : null,
  };
}

export function backfillStatusOf(status: BackfillStatus, words: RunWords): BackfillShown {
  if (status.state === 'running')
    return {
      kind: 'running',
      text: words.backfillRunning.replace('{done}', String(status.done)).replace('{total}', String(status.total || '?')),
    };
  if (status.state === 'done') return { kind: 'done' };
  if (status.state === 'failed')
    return {
      kind: 'failed',
      text: status.reason ? words.backfillFailed.replace('{reason}', status.reason) : words.backfillFailedSilently,
    };
  return { kind: 'idle' };
}
