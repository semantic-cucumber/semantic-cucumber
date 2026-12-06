import type { MessageKey, Translate } from '../../../../i18n';
import { scenarioTally } from '../../../../model/facts/run/execution';
import { outcomeOf, type TalliedRun } from '../run-verdict';
import type { RunFilter } from '../../../../configuration/project/run-stacks';

export interface StackOutcome {
  readonly stack: string;
  readonly runs: readonly (TalliedRun & { readonly filter?: RunFilter })[];
}

/**
 * How each stack of `--stack all` went, one aligned row each: its scenarios, what did not pass, what passed.
 * The exit codes it replaces said nothing a reader could act on. A stack that plays only its tagged scenarios says
 * so, and of how many: « 3 scenarios » beside « 5 » read as scenarios lost.
 */
export function stackTable(outcomes: readonly StackOutcome[], translate: Translate<MessageKey>): string[] {
  const rows = outcomes.map(({ stack, runs }) => {
    const filter = runs.find((run) => run.filter !== undefined)?.filter;
    const scenarios = scenarioTally(runs).total;
    return [
      stack,
      filter === undefined
        ? translate('run.stackTable.scenarios', { count: scenarios })
        : translate('run.stackTable.scenariosOf', { count: scenarios, total: filter.declared }),
      outcomeOf(runs, translate),
      filter === undefined ? '' : translate('run.stackTable.tagged', { tags: filter.tags }),
    ];
  });
  const widths = [0, 1, 2].map((column) => Math.max(...rows.map((row) => row[column]!.length)));
  return rows.map(([stack, scenarios, outcome, tagged]) =>
    `  ${stack!.padEnd(widths[0]!)}   ${scenarios!.padEnd(widths[1]!)}   ${outcome!.padEnd(widths[2]!)}   ${tagged}`.trimEnd(),
  );
}
