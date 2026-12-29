import { isReportFailed } from '../../support/failures/report-failed';
import { CATALOGS, createTranslator, type MessageKey, type Translate } from '../../i18n';
import { projectTranslator, userLocale } from '../../configuration/project/run-config';
import type { Console } from './console';
import { EXIT_CODE, exitCodeOf, type ExitCode } from './exit-code';
import { describeError } from './generate/command';
import { describedFailure } from './described-failure';

/** Plays a command to its exit code, whatever it throws: a refusal says what to change, anything else shows its stack. */
export function outcomeOf(command: () => ExitCode | Promise<ExitCode>, console: Console): ExitCode | Promise<ExitCode> {
  const failed = (error: unknown): ExitCode => {
    const { code, message } = failureOf(error);
    console.err(message);
    return code;
  };
  try {
    const outcome = command();
    return typeof outcome === 'number' ? outcome : outcome.catch(failed);
  } catch (error) {
    return failed(error);
  }
}

function failureOf(error: unknown): { readonly code: ExitCode; readonly message: string } {
  const translate = failureTranslator();
  const code = exitCodeOf(error);
  const described = describedFailure(error, translate) ?? describeError(error, translate);
  if (described !== undefined) return { code: code === EXIT_CODE.internalError ? EXIT_CODE.refused : code, message: described };
  return { code, message: code === EXIT_CODE.internalError ? internalErrorMessage(error, translate) : messageOf(error) };
}

export function internalErrorMessage(error: unknown, translate: Translate<MessageKey>): string {
  return [translate('cli.internalError'), stackOf(isReportFailed(error) ? error.cause : error)].join('\n');
}

function stackOf(error: unknown): string {
  return error instanceof Error ? (error.stack ?? error.message) : String(error);
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

// The failure to say may be the project's configuration itself, or the language asked for: its message still needs one.
function failureTranslator(): Translate<MessageKey> {
  for (const translator of [() => projectTranslator(process.cwd(), process.env), () => createTranslator(CATALOGS[userLocale(process.env)], userLocale(process.env))]) {
    try {
      return translator();
    } catch {
      continue;
    }
  }
  return createTranslator(CATALOGS.en, 'en');
}
