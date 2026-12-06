import { afterEach, describe, expect, it } from 'vitest';
import {
  beginScenarioTrace,
  currentScenarioTraceId,
  currentTraceparent,
  endScenarioTrace,
  newTraceId,
} from '../../src/model/scenario-trace';

afterEach(() => endScenarioTrace());

describe('newTraceId', () => {
  it('returns a W3C identifier of 32 hex digits', () => {
    expect(newTraceId()).toMatch(/^[0-9a-f]{32}$/);
  });

  it('returns a different identifier on each call', () => {
    expect(newTraceId()).not.toBe(newTraceId());
  });
});

describe('currentTraceparent', () => {
  it('is undefined outside a scenario', () => {
    expect(currentTraceparent()).toBeUndefined();
  });

  it('carries the scenario trace-id in sampled traceparent format', () => {
    beginScenarioTrace(() => 'a'.repeat(32));
    expect(currentTraceparent()).toMatch(/^00-a{32}-[0-9a-f]{16}-01$/);
  });

  it('keeps the same trace-id across the scenario requests, with a fresh span-id', () => {
    beginScenarioTrace(() => 'b'.repeat(32));
    const first = currentTraceparent();
    const second = currentTraceparent();
    expect(first).not.toBe(second);
    expect(currentScenarioTraceId()).toBe('b'.repeat(32));
  });

  it('becomes undefined again once the scenario is closed', () => {
    beginScenarioTrace(() => 'c'.repeat(32));
    endScenarioTrace();
    expect(currentTraceparent()).toBeUndefined();
  });

  it('a new scenario replaces the previous trace-id', () => {
    beginScenarioTrace(() => 'd'.repeat(32));
    beginScenarioTrace(() => 'e'.repeat(32));
    expect(currentScenarioTraceId()).toBe('e'.repeat(32));
  });
});
