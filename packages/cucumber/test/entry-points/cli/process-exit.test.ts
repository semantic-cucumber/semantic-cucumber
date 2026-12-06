import { describe, expect, it } from 'vitest';
import { exitsOnceDone } from '../../../src/entry-points/cli/process-exit';

describe('exiting once the command is done', () => {
  it('exits a run that writes its report without serving it, even if the suite keeps a connection open', () => {
    expect(exitsOnceDone(['run', '--no-serve'], {}, true)).toBe(true);
    expect(exitsOnceDone(['run'], { CI: 'true' }, true)).toBe(true);
  });

  it('keeps alive a run that serves its report', () => {
    expect(exitsOnceDone(['run'], {}, true)).toBe(false);
    expect(exitsOnceDone(['run', '--serve'], { CI: 'true' }, false)).toBe(false);
  });

  it('exits a server run in the foreground once it has stopped, its idle watch still pending', () => {
    expect(exitsOnceDone(['server', '--foreground'], {}, true)).toBe(true);
  });

  it('forces no other command to exit, report serving its page included', () => {
    expect(exitsOnceDone(['report', '--open'], {}, false)).toBe(false);
  });

  it('leaves a line its command refuses to its refusal', () => {
    expect(exitsOnceDone(['run', '--dry-run'], {}, true)).toBe(false);
  });
});
