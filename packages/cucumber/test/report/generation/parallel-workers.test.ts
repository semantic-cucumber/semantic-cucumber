import { describe, expect, it } from 'vitest';
import { configuresWorkers, startedInWorker } from '../../../src/report/generation/parallel-workers';

describe('configuresWorkers', () => {
  it('tells a configuration that asks for parallel workers', () => {
    expect(configuresWorkers({ parallel: 2 })).toBe(true);
  });

  it('lets a configuration that plays in one process through', () => {
    expect(configuresWorkers({ parallel: 0 })).toBe(false);
    expect(configuresWorkers({})).toBe(false);
  });
});

describe('startedInWorker', () => {
  it('tells a scenario started by a parallel worker', () => {
    expect(startedInWorker({ workerId: '1' })).toBe(true);
  });

  it('lets a scenario started in the formatter process through', () => {
    expect(startedInWorker({})).toBe(false);
  });
});
