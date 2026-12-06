import { describe, expect, it } from 'vitest';
import { DeferredConsole } from '../../../src/entry-points/cli/deferred-console';

describe('a deferred console', () => {
  it('prints nothing until replayed, then every line in order, each on its own stream', () => {
    const deferred = new DeferredConsole();
    const printed: string[] = [];

    deferred.out('Cases written: 7 of 13');
    deferred.err('"docker compose up" failed');
    expect(printed).toEqual([]);

    deferred.replayOn({ out: (line) => printed.push(`out ${line}`), err: (line) => printed.push(`err ${line}`) });

    expect(printed).toEqual(['out Cases written: 7 of 13', 'err "docker compose up" failed']);
  });
});
