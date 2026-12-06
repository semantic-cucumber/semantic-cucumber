import type { MessageKey, Translate } from '../../../i18n';
import { cucumberSurfaceOf, unportableConstructs } from './detach-preflight';
import type { MigrationPlan } from './migration';

export function migrationPlanText(plan: MigrationPlan, dryRun: boolean, translate: Translate<MessageKey>): string {
  const lines: string[] = [];

  if (plan.files.length === 0 && !plan.manifestChanged) {
    return `${translate('init.nothing')}${dryRun ? '' : translate('init.upToDate')}`;
  }

  lines.push(translate(dryRun ? 'init.wouldChange' : 'init.changed', { count: plan.files.length }));
  for (const { file, occurrences } of plan.files) {
    lines.push(`  ${file}  (${translate('init.imports', { count: occurrences })})`);
  }
  if (plan.manifestChanged) {
    lines.push(`  package.json  (${translate(plan.direction === 'attach' ? 'init.dependencyAdded' : 'init.dependencyRemoved')})`);
  }

  return lines.join('\n');
}

/** Every construction with no plain Cucumber form, listed before anything is written. */
export function detachRefusal(root: string, translate: Translate<MessageKey>): string | undefined {
  const surface = cucumberSurfaceOf(root);
  if (surface === undefined) return translate('detach.noCucumber');
  const found = unportableConstructs(root, surface);
  if (found.length === 0) return undefined;
  return [
    translate('detach.refuse', { count: found.length }),
    ...found.map(({ file, line, construct, kind }) => `  ${file}:${line}  ${translate(`detach.${kind}`, { construct })}`),
    translate('detach.unmodified'),
  ].join('\n');
}
