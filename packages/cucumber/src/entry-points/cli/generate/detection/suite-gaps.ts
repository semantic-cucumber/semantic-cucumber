import type { GeneratorKind } from '../../../../authoring/planning/request';

export type SuiteGap = 'pageWithoutBrowser' | 'tableWithoutDatabase';

export function suiteGapsOf(kind: GeneratorKind, initSource: string | undefined): SuiteGap[] {
  if (initSource === undefined) return [];
  if (kind === 'page' && isBackEndOnly(initSource)) return ['pageWithoutBrowser'];
  if (kind === 'table' && !initSource.includes('withDatabase(')) return ['tableWithoutDatabase'];
  return [];
}

function isBackEndOnly(initSource: string): boolean {
  return /\bback\(/.test(initSource) && !/\bfront\(/.test(initSource);
}
