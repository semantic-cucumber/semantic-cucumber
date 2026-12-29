import { ENVIRONMENT_LOGS } from '../../../../configuration/project/reports-layout';
import { markedLine } from '../../../../support/run-stream';
import type { MessageKey, Translate } from '../../../../i18n';

/** Where a run stopped before its scenarios: the environment's `up`, its `start`, its health, or Cucumber itself. */
export type RunStep = 'up' | 'start' | 'health' | 'cucumber';

/** A run started from the page inherits the server's environment, not the terminal one works in. */
export type NodeOrigin = 'server' | 'terminal';

/** What nobody thinks of checking, always said after a failure. */
export interface RunFacts {
  /** The `node` the environment's commands find on their PATH; none when there is none. */
  readonly node?: string;
  readonly nodeFrom: NodeOrigin;
  readonly command: string;
  /** The log of the failed step, as the console shows paths. */
  readonly log?: string;
}

/** A likely cause, recognised in the log, and what to do about it. */
export interface Diagnosis {
  readonly cause: string;
  readonly action: string;
  readonly command?: string;
}

export interface RunFailure {
  readonly step: RunStep;
  readonly reason: string;
  /** The log's last meaningful lines. */
  readonly tail: readonly string[];
  readonly facts: RunFacts;
  /** The log's file name in the reports, which the page links to. */
  readonly logName?: string;
  readonly diagnosis?: Diagnosis;
}

/** The logs the environment's commands write in the reports: the only ones the page may open. */

export function isEnvironmentLog(name: string): boolean {
  return Object.values(ENVIRONMENT_LOGS).some((log) => log === name);
}

/**
 * Why a run stopped, causes included: Cucumber 10 says only where a BeforeAll failed, and carries why in `cause` —
 * a browser that did not launch, say. Without it, the reader learns nothing they can act on.
 */
export function reasonOf(error: unknown): string {
  if (!(error instanceof Error)) return String(error);
  return error.cause === undefined ? error.message : `${error.message}\n${reasonOf(error.cause)}`;
}

export function runFailureEvent(failure: RunFailure): string {
  return markedLine('failure', failure);
}

/**
 * The failure as the console ends a run with it: the reason, the log's end, the facts, then the likely cause — the
 * last lines are the ones read.
 */
export function failureLines(failure: RunFailure, translate: Translate<MessageKey>): string[] {
  const { facts, diagnosis } = failure;
  return [
    failure.reason,
    ...(failure.tail.length > 0 && facts.log !== undefined ? ['', translate('run.failure.logTail', { log: facts.log }), ...failure.tail.map((line) => `  │ ${line}`)] : []),
    '',
    translate('run.failure.node', { node: nodeFact(facts, translate) }),
    translate('run.failure.command', { command: facts.command }),
    ...(facts.log !== undefined ? [translate('run.failure.log', { log: facts.log })] : []),
    ...(diagnosis !== undefined
      ? [
          '',
          translate('run.failure.cause', { cause: diagnosis.cause }),
          translate('run.failure.action', { action: diagnosis.action }),
          ...(diagnosis.command !== undefined ? [`  $ ${diagnosis.command}`] : []),
        ]
      : []),
  ];
}

/** « v22.14.0, the server's », said the same on the page and in the console. */
function nodeFact(facts: RunFacts, translate: Translate<MessageKey>): string {
  const origin = translate(facts.nodeFrom === 'server' ? 'run.failure.nodeFromServer' : 'run.failure.nodeFromTerminal');
  return facts.node === undefined ? translate('run.failure.nodeMissing', { origin }) : `${facts.node}, ${origin}`;
}
