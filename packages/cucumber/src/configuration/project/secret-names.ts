import { declareSecretNames, secretNameProblems, type SecretNameProblem, type SecretNames } from '@semantic-cucumber/system/internal';
import { CATALOGS, createTranslator, type MessageKey, type Translate } from '../../i18n';
import { loadRunConfig } from './run-config';

/** The same lines for check and for the run, which refuse the same names. */
export function describeSecretNameProblems(problems: readonly SecretNameProblem[], translate: Translate<MessageKey>): string[] {
  if (problems.length === 0) return [];
  return [translate('check.secretNames', { count: problems.length }), ...problems.map((problem) => `    ${describedProblem(problem, translate)}`)];
}

function describedProblem(problem: SecretNameProblem, translate: Translate<MessageKey>): string {
  switch (problem.kind) {
    case 'notLists':
      return translate('secretNames.notLists');
    case 'unreadKey':
      return translate('secretNames.unreadKey', { key: problem.key });
    case 'notNames':
      return translate('secretNames.notNames', { list: problem.list });
    default:
      return translate('secretNames.inBothLists', { name: problem.name });
  }
}

/**
 * The names `semantic-cucumber.json` declares take effect in this process. Each process that writes a value reads
 * them itself: the steps and the formatter may each hold their own copy of the rule. Raised in English like every
 * error of the library, with the lines check writes.
 */
export function secretNamesRefusal(declared: unknown, translate: Translate<MessageKey>): string | undefined {
  const lines = describeSecretNameProblems(secretNameProblems(declared), translate);
  return lines.length > 0 ? lines.join('\n') : undefined;
}

export function useDeclaredSecretNames(cwd: string): void {
  const declared: unknown = loadRunConfig(cwd).secrets;
  const refusal = secretNamesRefusal(declared, createTranslator(CATALOGS.en, 'en'));
  if (refusal !== undefined) throw new Error(refusal);
  declareSecretNames((declared ?? {}) as SecretNames);
}
