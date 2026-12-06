import type { MessageKey, Translate } from '../../../../i18n';
import type { MigrationProgress } from '../../../../model/judgements/project/migration/migration';
import { scenarioColumns } from '../scenario-columns';

/**
 * Where the move to a stack stands, after `--all-scenarios`. Named after the stack and told as the gesture
 * to make — « tag them @migrated » — rather than « Migration » and « ready to mark », which read as the semantic
 * migration and assumed the reader knew what the tag was for.
 */
export function stackMoveSection(progress: MigrationProgress, translate: Translate<MessageKey>): string[] {
  const { tags, marked, total, regressions, ready, pending } = progress;
  const lines = [
    translate('run.stackMove.title', { stack: movedToStack(progress, translate) }),
    `  ${marked === 0 ? translate('run.stackMove.noneTagged', { total, tags }) : translate('run.stackMove.tagged', { count: marked, total, tags })}`,
  ];
  if (regressions.length > 0) {
    lines.push(`  ${translate('run.stackMove.regressions', { count: regressions.length, tags })}`, ...scenarioColumns(regressions, '    '));
  }
  if (ready.length > 0) {
    lines.push(`  ${translate('run.stackMove.ready', { count: ready.length, tags })}`, ...scenarioColumns(ready, '    '));
  }
  if (pending.length > 0) lines.push(`  ${translate('run.stackMove.pending', { count: pending.length })}`);
  return lines;
}

/** What the verdict adds after `--all-scenarios`: the scenarios that already pass on the stack, untagged. */
export function stackMoveVerdict(progress: MigrationProgress | undefined, translate: Translate<MessageKey>): string {
  if (progress === undefined || progress.ready.length === 0) return '';
  return translate('run.verdict.readyFor', { count: progress.ready.length, stack: movedToStack(progress, translate) });
}

function movedToStack(progress: MigrationProgress, translate: Translate<MessageKey>): string {
  return progress.stack ?? translate('run.stackMove.thisStack');
}
