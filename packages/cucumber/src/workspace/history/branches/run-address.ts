import { trackFileName } from '../history-directory';

/** A branch or a stack as an address names it: safe in a URL and in the file a published site writes for it. */
export function addressNameOf(name: string): string {
  return trackFileName(name);
}

/** Where the report of a branch's run on a stack opens, below a project's execution address; by its branch alone on no stack. */
export function branchRunAddressOf(executionAddress: string, track: string, stack: string): string {
  const branch = `${executionAddress}/${addressNameOf(track)}`;
  return stack === '' ? branch : `${branch}/${addressNameOf(stack)}`;
}
