import { describe, expect, it } from 'vitest';
import { checkPointerOf } from '../../../src/report/generation/check-pointer';

const CWD = '/project';
const SUITE = '/project/reports/semantic-exec.json';

describe('the command a run sends to for the details of its findings', () => {
  it('is check alone when the run was written where check reads', () => {
    expect(checkPointerOf('/project/reports/semantic-exec.json', SUITE, CWD)).toEqual({ kind: 'check' });
  });

  it('is check of the folder the run was written in, when it is another one', () => {
    expect(checkPointerOf('/project/reports/mutation/semantic-exec.json', SUITE, CWD)).toEqual({ kind: 'check', reports: 'reports/mutation' });
  });

  it('quotes a folder whose name holds a space, so that the command can be copied as it is', () => {
    expect(checkPointerOf('/project/reports/my run/semantic-exec.json', SUITE, CWD)).toEqual({ kind: 'check', reports: '"reports/my run"' });
  });

  it('quotes a folder a shell would read otherwise, an apostrophe or a dollar in it', () => {
    expect(checkPointerOf("/project/reports/l'essai/semantic-exec.json", SUITE, CWD)).toEqual({ kind: 'check', reports: '"reports/l\'essai"' });
    expect(checkPointerOf('/project/reports/$run/semantic-exec.json', SUITE, CWD)).toEqual({ kind: 'check', reports: '"reports/\\$run"' });
  });

  it('writes the folder with slashes, on Windows too', () => {
    expect(checkPointerOf('C:\\project\\reports\\semantic\\semantic-exec.json', 'C:\\project\\reports\\semantic-exec.json', 'C:\\project', '\\')).toEqual({
      kind: 'check',
      reports: 'reports/semantic',
    });
  });

  it('promises nothing of check for a run file of another name, which check cannot read', () => {
    expect(checkPointerOf('/project/out/mutation.json', SUITE, CWD)).toEqual({ kind: 'none' });
  });
});
