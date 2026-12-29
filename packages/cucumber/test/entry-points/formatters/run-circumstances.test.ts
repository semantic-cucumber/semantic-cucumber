import { describe, expect, it } from 'vitest';
import type * as messages from '@cucumber/messages';
import { RunCircumstances } from '../../../src/entry-points/formatters/run-circumstances';

const at = (seconds: number, nanos = 0): messages.Timestamp => ({ seconds, nanos });
const heard = (...envelopes: unknown[]): RunCircumstances => {
  const circumstances = new RunCircumstances();
  for (const envelope of envelopes) circumstances.listen(envelope as messages.Envelope);
  return circumstances;
};

describe('what played a run, and when it started', () => {
  it('are read in the messages of Cucumber', () => {
    const meta = { protocolVersion: '27.2.0', implementation: { name: 'cucumber-js', version: '11.3.0' }, runtime: { name: 'node.js', version: '22.14.0' }, os: { name: 'linux', version: '6.8.0' }, cpu: { name: 'x64' } };

    expect(heard({ meta }, { testRunStarted: { timestamp: at(1_793_000_000, 250_000_000) } }).provenance).toMatchObject({
      startedAt: '2026-10-26T07:33:20.250Z',
      environment: { node: '22.14.0', cucumber: '11.3.0', os: 'linux', osVersion: '6.8.0' },
    });
  });

  it('are left out when Cucumber did not tell them', () => {
    expect(Object.keys(heard().provenance)).toEqual(['libraryVersion']);
  });

  it('start a scenario played again with its last attempt', () => {
    const started = (id: string, seconds: number, attempt: number) => ({ testCaseStarted: { id: `${id}-${attempt}`, testCaseId: id, attempt, timestamp: at(seconds) } });
    const circumstances = heard(started('case-1', 10, 0), started('case-2', 11, 0), started('case-1', 12, 1));

    expect([circumstances.startOf('case-1'), circumstances.startOf('case-2'), circumstances.startOf('case-3')]).toEqual([12_000, 11_000, undefined]);
  });
});
