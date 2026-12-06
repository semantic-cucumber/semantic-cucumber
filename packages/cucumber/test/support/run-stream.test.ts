import { describe, expect, it } from 'vitest';
import { markedLine, markedPayload, RUN_STREAM_MARKERS, type RunStreamKind } from '../../src/support/run-stream';

describe('the marked lines of a run stream', () => {
  it('gives back, read by its kind, the payload a line was marked with', () => {
    for (const kind of Object.keys(RUN_STREAM_MARKERS) as RunStreamKind[]) {
      expect(markedPayload(kind, markedLine(kind, { kind, at: 1 }))).toEqual({ kind, at: 1 });
    }
  });

  it('reads a line as no other kind than its own, and the console text as none', () => {
    const kinds = Object.keys(RUN_STREAM_MARKERS) as RunStreamKind[];
    for (const written of kinds) {
      expect(kinds.filter((read) => markedPayload(read, markedLine(written, {})) !== undefined)).toEqual([written]);
    }
    expect(kinds.filter((read) => markedPayload(read, '3 scenarios (3 passed)') !== undefined)).toEqual([]);
  });

  it('keeps the wire format the IDE and older pages read', () => {
    expect(RUN_STREAM_MARKERS).toEqual({ scenario: '@@SCN@@', step: '@@STEP@@', failure: '@@FAIL@@', plan: '@@PLAN@@', phase: '@@PHASE@@', environment: '@@ENV@@' });
  });
});
