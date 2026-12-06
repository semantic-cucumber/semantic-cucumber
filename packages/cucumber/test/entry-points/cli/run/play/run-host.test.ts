import { afterEach, describe, expect, it } from 'vitest';
import { processHost } from '../../../../../src/entry-points/cli/run/play/run-host';

describe('the host a run plays in, read from the process', () => {
  const variable = 'SEMANTIC_CUCUMBER_HOST_TEST';
  afterEach(() => {
    delete process.env[variable];
  });

  it('keeps the environment the shell exported, even once a run of the same process changed it', () => {
    process.env[variable] = 'from the shell';
    processHost();
    process.env[variable] = 'set by a run';

    expect(processHost().exportedAtStart[variable]).toBe('from the shell');
  });

  it('reads and changes the process environment itself', () => {
    processHost().environment[variable] = 'set by a run';

    expect(process.env[variable]).toBe('set by a run');
  });

  it('gives the command line without node and the entry point', () => {
    expect(processHost().commandLine).toEqual(process.argv.slice(2));
  });
});
