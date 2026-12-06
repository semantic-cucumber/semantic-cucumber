import type { RunHost } from '../../../../../src/entry-points/cli/run/play/run-host';

export interface FakeHost extends RunHost {
  readonly told: string[];
}

export function fakeHost(overrides: Partial<Omit<RunHost, 'tell' | 'now'>> & { readonly at?: number } = {}): FakeHost {
  const told: string[] = [];
  return {
    cwd: '/project',
    environment: {},
    exportedAtStart: {},
    commandLine: ['run'],
    pid: 4242,
    ...overrides,
    now: () => overrides.at ?? 1_000,
    tell: (line) => told.push(line),
    told,
  };
}
