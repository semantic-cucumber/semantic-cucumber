import type { MessageKey, Translate } from '../../../../i18n';
import { diagnoseRunFailure, type PortHolder } from './run-diagnosis';
import type { NodeOrigin, RunFailure, RunStep } from './run-failure';

/** The step a run stopped at, as the run knows it. */
export interface FailedStep {
  readonly step: RunStep;
  readonly reason: string;
  readonly command: string;
  readonly logFile?: string;
  readonly health?: { readonly url: string; readonly seconds: number };
}

/** What a failure is read against: the log, the machine, and how the console names paths. */
export interface FailureSources {
  readonly nodeFrom: NodeOrigin;
  readonly tail: (file: string | undefined) => string[];
  readonly nodeOnPath: () => string | undefined;
  readonly portHolder: (port: number) => PortHolder | undefined;
  readonly shownPath: (file: string) => string;
  readonly fileName: (file: string) => string;
}

/** The failure of a run that stopped before its scenarios, with the end of its log, the facts and the likely cause. */
export function runFailureOf(failed: FailedStep, sources: FailureSources, translate: Translate<MessageKey>): RunFailure {
  const tail = sources.tail(failed.logFile);
  const node = sources.nodeOnPath();
  const diagnosis = diagnoseRunFailure(
    {
      step: failed.step,
      text: [failed.reason, ...tail].join('\n'),
      nodeFrom: sources.nodeFrom,
      ...(node !== undefined ? { node } : {}),
      ...(failed.health !== undefined ? { health: failed.health } : {}),
      portHolder: sources.portHolder,
    },
    translate,
  );
  const log = failed.logFile;
  return {
    step: failed.step,
    reason: failed.reason,
    tail,
    facts: {
      ...(node !== undefined ? { node } : {}),
      nodeFrom: sources.nodeFrom,
      command: failed.command,
      ...(log !== undefined ? { log: sources.shownPath(log) } : {}),
    },
    ...(log !== undefined ? { logName: sources.fileName(log) } : {}),
    ...(diagnosis !== undefined ? { diagnosis } : {}),
  };
}
