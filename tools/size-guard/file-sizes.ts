import { ratchetProblems, type SizeBaseline } from './size-ratchet';

export interface MeasuredFile {
  readonly key: string;
  readonly file: string;
  readonly lines: number;
}

export function measureFile(file: string, text: string): MeasuredFile {
  const lines = text.split('\n').length - (text.endsWith('\n') ? 1 : 0);
  return { key: file, file, lines };
}

export function fileSizeProblems(measured: readonly MeasuredFile[], baseline: SizeBaseline, threshold: number): string[] {
  return ratchetProblems(
    measured.map((each) => ({ key: each.key, where: each.file, lines: each.lines })),
    baseline,
    { threshold, remedy: 'split it into modules, one per responsibility' },
  );
}
