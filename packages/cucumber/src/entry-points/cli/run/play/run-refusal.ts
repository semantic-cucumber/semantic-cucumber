import { RefusedInput } from '../../../../support/failures/refused-input';
import { EXIT_CODE, type ExitCode } from '../../exit-code';

export interface RunRefusal {
  readonly refusal: string;
  readonly code: ExitCode;
}

export function refused(refusal: string): RunRefusal {
  return { refusal, code: EXIT_CODE.refused };
}

export function nothingToPlay(refusal: string): RunRefusal {
  return { refusal, code: EXIT_CODE.nothingToTest };
}

/** A refusal said by whoever read the user's input. Any other error is not theirs to mend, and goes on. */
export function refusalOf(error: unknown): RunRefusal {
  if (!(error instanceof RefusedInput)) throw error;
  return refused(error.message);
}

export function isRefusal(value: object): value is RunRefusal {
  return 'refusal' in value;
}
