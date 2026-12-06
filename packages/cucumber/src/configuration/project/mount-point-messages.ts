import { mountPointProblems, type MountPointProblem } from '@semantic-cucumber/system/internal';
import { CATALOGS, createTranslator, type MessageKey, type Translate } from '../../i18n';

/** The same lines for check and for the run, which refuse the same mount points. */
export function describeMountPointProblems(problems: readonly MountPointProblem[], translate: Translate<MessageKey>): string[] {
  if (problems.length === 0) return [];
  return [translate('check.mountPoints', { count: problems.length }), ...problems.map((problem) => `    ${describedProblem(problem, translate)}`)];
}

function describedProblem(problem: MountPointProblem, translate: Translate<MessageKey>): string {
  switch (problem.kind) {
    case 'missingAt':
      return translate('mountPoint.missingAt', { backend: problem.backend });
    case 'nested':
      return translate('mountPoint.nested', { outer: problem.outer, outerPrefix: problem.outerPrefix, inner: problem.inner, innerPrefix: problem.innerPrefix });
    default:
      return translate(`mountPoint.${problem.kind}`, { backend: problem.backend, at: problem.at });
  }
}

/** Raised while `init.ts` loads, so in English like every error of the library, with the lines check writes. */
export function mountPointsLoadingError(mountPoints: Readonly<Record<string, unknown>>): string | undefined {
  const lines = describeMountPointProblems(mountPointProblems(mountPoints), createTranslator(CATALOGS.en, 'en'));
  return lines.length > 0 ? lines.join('\n') : undefined;
}
