import { SuiteCodeFailed } from '../../support/failures/suite-code-failed';
import { UnsupportedLocaleError } from '../../i18n';
import { isReportFailed } from '../../support/failures/report-failed';
import { isUnreadableFeature } from '../../support/failures/unreadable-feature';
import { isUnusableFile, outOfRoomCodeOf } from '../../support/failures/unusable-file';
import { isRefusedInput } from '../../support/failures/refused-input';
import { ServiceUnavailable } from '../../support/failures/service-unavailable';
import { HubRefused, type HubRefusal } from '../../workspace/sharing/hub-refused';

/** What a command answers its shell, a promise of the 1.x: CI jobs decide on it. 70 and 130 are the shells' own habits. */
export const EXIT_CODE = {
  succeeded: 0,
  projectAtFault: 1,
  refused: 2,
  unavailable: 3,
  nothingToTest: 4,
  internalError: 70,
  interrupted: 130,
} as const;

export type ExitCode = (typeof EXIT_CODE)[keyof typeof EXIT_CODE];

const MOST_SEVERE_FIRST: readonly ExitCode[] = [
  EXIT_CODE.interrupted,
  EXIT_CODE.internalError,
  EXIT_CODE.unavailable,
  EXIT_CODE.refused,
  EXIT_CODE.projectAtFault,
  EXIT_CODE.nothingToTest,
  EXIT_CODE.succeeded,
];

export function mostSevere(codes: readonly ExitCode[]): ExitCode {
  return MOST_SEVERE_FIRST.find((code) => codes.includes(code)) ?? EXIT_CODE.succeeded;
}

const ASKED_TO_STOP: ReadonlySet<NodeJS.Signals> = new Set(['SIGINT', 'SIGTERM', 'SIGHUP']);

export function exitCodeOfChild(code: number | null, signal: NodeJS.Signals | null): ExitCode {
  if (signal !== null) return ASKED_TO_STOP.has(signal) ? EXIT_CODE.interrupted : EXIT_CODE.internalError;
  return MOST_SEVERE_FIRST.find((known) => known === code) ?? EXIT_CODE.projectAtFault;
}

// A repository that cannot be reached, or whose server turns the push away, is the outside world's doing. The others
// are answered by the user: another address, a repository of its own, the version of the library, a commit git accepts.
const REFUSED_BY_THE_REPOSITORY: ReadonlySet<HubRefusal> = new Set(['unreachable', 'denied', 'not-found', 'push-refused', 'protected-branch', 'kept-moving']);

export function exitCodeOfHubRefusal(refusal: HubRefusal): ExitCode {
  return REFUSED_BY_THE_REPOSITORY.has(refusal) ? EXIT_CODE.unavailable : EXIT_CODE.refused;
}

export function exitCodeOf(error: unknown): ExitCode {
  if (isReportFailed(error)) return exitCodeOf(error.cause);
  if (isUnreadableFeature(error)) return EXIT_CODE.projectAtFault;
  if (outOfRoomCodeOf(error) !== undefined) return EXIT_CODE.unavailable;
  if (isRefusedInput(error) || isUnusableFile(error) || error instanceof UnsupportedLocaleError) return EXIT_CODE.refused;
  if (error instanceof SuiteCodeFailed) return EXIT_CODE.projectAtFault;
  if (error instanceof ServiceUnavailable) return EXIT_CODE.unavailable;
  if (error instanceof HubRefused) return exitCodeOfHubRefusal(error.refusal);
  if (leftAMenu(error)) return EXIT_CODE.interrupted;
  return EXIT_CODE.internalError;
}

/** The code of an error already said to the user as a refusal: theirs to answer, unless they left the question. */
export function exitCodeOfRefusal(error: unknown): ExitCode {
  return leftAMenu(error) ? EXIT_CODE.interrupted : EXIT_CODE.refused;
}

/** Ctrl-C in a question: the menus' library throws under this name, from a package loaded only in a terminal. */
export function leftAMenu(error: unknown): boolean {
  return error instanceof Error && error.name === 'ExitPromptError';
}
