import type { MessageKey, Translate } from '../../i18n';
import { describeMismatch, type RoleMismatch } from './role-mismatch';

const YELLOW = '\u001b[33m';
const DIM = '\u001b[2m';
const RESET = '\u001b[0m';

export interface ReportOptions {
  readonly colour: boolean;
  /** Confirms the analysis did run. */
  readonly observed?: number;
  readonly translate: Translate<MessageKey>;
}

/**
 * Written by an `AfterAll`, between the progress dots and the summary, so it is the last thing seen before the counts.
 * A confirmation line when there is nothing to report: silence reads the same as « never ran ».
 */
export function formatReport(
  mismatches: readonly RoleMismatch[],
  options: ReportOptions,
): string {
  const paint = (code: string, text: string) => (options.colour ? `${code}${text}${RESET}` : text);

  if (mismatches.length === 0) {
    const observed = options.observed ?? 0;
    if (observed === 0) {
      return paint(DIM, `\n${options.translate('diagnostics.noStep')}\n`);
    }
    return paint(DIM, `\n${options.translate('diagnostics.clean', { count: observed })}\n`);
  }

  const total = mismatches.reduce((sum, m) => sum + m.occurrences, 0);

  const lines = [
    '',
    paint(YELLOW, options.translate('diagnostics.title', { count: total })),
    '',
  ];

  for (const mismatch of mismatches) {
    const [phrase, ...details] = describeMismatch(mismatch, options.translate);
    lines.push(`  ${paint(YELLOW, phrase ?? '')}`);
    for (const detail of details) lines.push(`  ${paint(DIM, detail)}`);
    lines.push('');
  }

  lines.push(...options.translate('diagnostics.why').split('\n').map((line) => paint(DIM, `  ${line}`)), '');

  return lines.join('\n');
}

/** Honours `NO_COLOR`, and stays plain off a terminal so CI logs carry no escape sequences. */
export function shouldUseColour(env: NodeJS.ProcessEnv, isTTY: boolean): boolean {
  if (env['NO_COLOR'] !== undefined && env['NO_COLOR'] !== '') return false;
  if (env['FORCE_COLOR'] !== undefined && env['FORCE_COLOR'] !== '') return true;
  return isTTY;
}
