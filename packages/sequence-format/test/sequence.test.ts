import { describe, expect, it } from 'vitest';
import { sequenceNotStartedLine, sequenceNotStartedReasonOf } from '../src/sequence';

describe('the line a trace carries when the instrumentation did not start', () => {
  it('is read back from the trace, among spans and lines cut short', () => {
    const trace = `{"formatVersion":1,"span":{}}\n${sequenceNotStartedLine('sdk-already-started')}{"formatVersion":1,"notSta`;

    expect(sequenceNotStartedReasonOf(trace)).toBe('sdk-already-started');
  });

  it('is absent from a trace of spans only, and from a line of another format version', () => {
    expect(sequenceNotStartedReasonOf('{"formatVersion":1,"span":{}}\n')).toBeUndefined();
    expect(sequenceNotStartedReasonOf('{"formatVersion":2,"notStarted":"sdk-already-started"}\n')).toBeUndefined();
  });
});
