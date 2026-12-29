import { formerTrackFileName, trackFileName } from './track-file-name';

/** A branch or a stack as an address names it: safe in a URL and in the file a published site writes for it. */
export function addressNameOf(name: string): string {
  return trackFileName(name);
}

/** Where the report of a branch's run on a stack opens, below a project's execution address; by its branch alone on no stack. */
export function branchRunAddressOf(executionAddress: string, track: string, stack: string): string {
  const branch = `${executionAddress}/${addressNameOf(track)}`;
  return stack === '' ? branch : `${branch}/${addressNameOf(stack)}`;
}

/**
 * The branch or the stack an address names. An address written before 1.0 names it as two could be: it still opens the
 * one it can only mean.
 */
export function namedInAddress(name: string, candidates: readonly string[]): string | undefined {
  const named = candidates.find((candidate) => addressNameOf(candidate) === name);
  if (named !== undefined) return named;
  const formerly = candidates.filter((candidate) => formerTrackFileName(candidate) === name);
  return formerly.length === 1 ? formerly[0] : undefined;
}
