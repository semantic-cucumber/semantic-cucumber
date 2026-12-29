import { describe, expect, it } from 'vitest';
import { exitCodeOf, exitCodeOfChild, mostSevere, type ExitCode } from '../../../src/entry-points/cli/exit-code';
import { UnsupportedLocaleError } from '../../../src/i18n';
import { asSuiteCode } from '../../../src/support/failures/suite-code-failed';
import { ReportFailed } from '../../../src/support/failures/report-failed';
import { RefusedInput } from '../../../src/support/failures/refused-input';
import { ServiceUnavailable } from '../../../src/support/failures/service-unavailable';
import { HubRefused, type HubRefusal } from '../../../src/workspace/sharing/hub-refused';

describe('the exit code of a matrix', () => {
  it.each<[readonly ExitCode[], ExitCode]>([
    [[0, 0], 0],
    [[0, 4], 4],
    [[4, 1], 1],
    [[1, 2], 2],
    [[1, 3, 0], 3],
    [[2, 3], 3],
    [[3, 70], 70],
    [[70, 130, 1], 130],
  ])('of stacks ended with %j is the most severe, %i', (codes, expected) => {
    expect(mostSevere(codes)).toBe(expected);
  });
});

describe('the exit code of the run of one stack', () => {
  it('is the one its command returned', () => {
    expect(exitCodeOfChild(3, null)).toBe(3);
  });

  it('says interrupted when a signal asked it to stop, and an internal error when another ended it', () => {
    expect(exitCodeOfChild(null, 'SIGINT')).toBe(130);
    expect(exitCodeOfChild(null, 'SIGTERM')).toBe(130);
    expect(exitCodeOfChild(null, 'SIGSEGV')).toBe(70);
  });

  it('blames the project for a code the library never returns: its own code ended the process', () => {
    expect(exitCodeOfChild(12, null)).toBe(1);
  });
});

describe('the exit code of a failure', () => {
  it('is 2 for what the user gave and must change', () => {
    expect(exitCodeOf(new RefusedInput('No such folder.'))).toBe(2);
    expect(exitCodeOf(new UnsupportedLocaleError('xx', 'the environment'))).toBe(2);
  });

  it.each(['ENOSPC', 'EDQUOT', 'EMFILE'])('is 3 for a machine out of room (%s), whose error names no file', (code) => {
    expect(exitCodeOf(new ReportFailed(Object.assign(new Error('write'), { code })))).toBe(3);
  });

  it('is 2 for a folder of a read-only disk, which another folder answers', () => {
    expect(exitCodeOf(Object.assign(new Error('open'), { code: 'EROFS', path: '/reports/page.html' }))).toBe(2);
  });

  it('is 3 for a service the command needs and does not reach', () => {
    expect(exitCodeOf(new ServiceUnavailable('"compose up" failed (code 1).'))).toBe(3);
  });

  it.each<[HubRefusal, ExitCode]>([
    ['unreachable', 3],
    ['denied', 3],
    ['not-found', 3],
    ['push-refused', 3],
    ['protected-branch', 3],
    ['kept-moving', 3],
    ['newer-format', 2],
    ['holds-another', 2],
    ['holds-files', 2],
    ['holds-links', 2],
    ['not-a-url', 2],
    ['commit-failed', 2],
  ])('of a results repository refused as %s is %i', (refusal, expected) => {
    expect(exitCodeOf(new HubRefused(refusal, ''))).toBe(expected);
  });

  it('is 1 when the code of the suite threw, and 70 when the report failed as the suite was played', async () => {
    await expect(asSuiteCode(() => Promise.reject(new TypeError('x is undefined'))).catch(exitCodeOf)).resolves.toBe(1);
    await expect(asSuiteCode(() => Promise.reject(new ReportFailed(new TypeError('x is undefined')))).catch(exitCodeOf)).resolves.toBe(70);
  });

  it('is 130 for a menu left by Ctrl-C', () => {
    expect(exitCodeOf(Object.assign(new Error('closed'), { name: 'ExitPromptError' }))).toBe(130);
  });

  it('is 70 for anything the library did not foresee', () => {
    expect(exitCodeOf(new TypeError('x is undefined'))).toBe(70);
    expect(exitCodeOf('thrown as text')).toBe(70);
  });
});
