import { describe, expect, it } from 'vitest';
import { lastSequenceStartOf, sequenceNotStartedLine, sequenceStartedLine, sequenceStartOf } from '../src/sequence';

const SPAN = '{"formatVersion":1,"span":{}}';

describe('the line a service writes to the trace when it starts', () => {
  it('says the instrumentation started', () => {
    expect(sequenceStartOf(sequenceStartedLine(41))).toBe('started');
  });

  it('says another OpenTelemetry SDK kept the instrumentation from starting', () => {
    expect(sequenceStartOf(sequenceNotStartedLine('sdk-already-started', 41))).toBe('sdk-already-started');
  });

  it('is read from a service instrumented before the line named its process', () => {
    expect(sequenceStartOf('{"formatVersion":1,"notStarted":"sdk-already-started"}')).toBe('sdk-already-started');
  });

  it('is no span, nor a line of another format version, nor a line cut short', () => {
    expect(sequenceStartOf(SPAN)).toBeUndefined();
    expect(sequenceStartOf('{"formatVersion":2,"notStarted":"sdk-already-started"}')).toBeUndefined();
    expect(sequenceStartOf('{"formatVersion":1,"notSta')).toBeUndefined();
  });
});

describe('the last start a trace tells', () => {
  it('is the start the service wrote last: a restart that succeeded replaces a start another SDK refused', () => {
    const trace = [sequenceNotStartedLine('sdk-already-started', 1), SPAN, sequenceStartedLine(2), SPAN, '{"formatVersion":1,"notSta'];

    expect(lastSequenceStartOf(trace)).toBe('started');
  });

  it('is a start another SDK refused when that is what the service wrote last', () => {
    expect(lastSequenceStartOf([sequenceStartedLine(1), SPAN, sequenceNotStartedLine('sdk-already-started', 2)])).toBe('sdk-already-started');
  });

  it('is unknown in a trace of spans only', () => {
    expect(lastSequenceStartOf([SPAN, SPAN])).toBeUndefined();
  });
});
