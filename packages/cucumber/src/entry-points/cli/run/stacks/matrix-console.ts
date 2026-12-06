import type { ResolvedStack } from '../../../../configuration/project/run-stacks';
import { shownPath } from '../../../../configuration/project/shown-path';
import { refreshedSemanticTypesLine } from '../../commands/types-command';
import type { RunContext } from '../play/run-context';
import type { StackRun } from './run-matrix';
import { stackTable } from './stack-table';

export function announceMatrix(stacks: readonly ResolvedStack[], base: string, { console, translate }: RunContext): void {
  // Written once here: each stack's run then finds it in step, and its line would have gone to a log, unseen.
  const typesRefreshed = refreshedSemanticTypesLine(base, translate);
  if (typesRefreshed !== undefined) console.out(typesRefreshed);
  console.out(translate('run.matrix', { count: stacks.length, stacks: stacks.map((stack) => stack.label).join(' · ') }));
}

export function announceStack({ console, translate }: RunContext): (stack: ResolvedStack, logFile: string) => void {
  return (stack, logFile) => console.out(translate('run.stackRunning', { stack: stack.label, log: shownPath(logFile) }));
}

export function showStackOutcomes(played: readonly StackRun[], { console, translate }: RunContext): void {
  // A stack that did not pass shows what its own run said — its failures, or why it could not start.
  for (const run of played.filter((stackRun) => !stackRun.succeeded)) console.out(`\n${run.log()}`);
  console.out('');
  for (const row of stackTable(
    played.map((run) => ({ stack: run.stack.label, runs: run.scenarios })),
    translate,
  ))
    console.out(row);
}
