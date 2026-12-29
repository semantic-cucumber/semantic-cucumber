import fs from 'node:fs';
import { latestEndOf, type ScenarioRun } from '../../../model/facts/run/execution';

/** When the run of a run file was played, as a command says it; a run without a scenario has its file's date alone. */
export function runDateText(runs: readonly ScenarioRun[], runFile: string, locale: string): string {
  return spokenRunDate(new Date(latestEndOf(runs) ?? fs.statSync(runFile).mtimeMs), locale);
}

export function spokenRunDate(at: Date, locale: string): string {
  return new Intl.DateTimeFormat(locale, { dateStyle: 'short', timeStyle: 'short' }).format(at);
}
