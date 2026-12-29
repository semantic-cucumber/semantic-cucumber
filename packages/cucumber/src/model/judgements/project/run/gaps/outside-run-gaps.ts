import type { RunFileConfig } from '../../../../../configuration/project/run-config';

export type OutsideRunGap = 'report' | 'ways' | 'environment' | 'variables' | 'stack';

export interface OutsideRunFacts {
  readonly formatterAttached: boolean;
  readonly inAWorker: boolean;
  readonly waysDeclared: boolean;
  readonly config: Pick<RunFileConfig, 'env' | 'sequenceTrace' | 'mocks' | 'stacks' | 'defaultStack'>;
}

export function outsideRunGapsOf(facts: OutsideRunFacts): readonly OutsideRunGap[] {
  // semantic-cucumber run always loads the formatter, and a command that loads it by hand reads its summary instead.
  if (facts.formatterAttached || facts.inAWorker) return [];
  const { env, sequenceTrace, mocks, stacks, defaultStack } = facts.config;
  const concerned: Readonly<Record<OutsideRunGap, boolean>> = {
    report: true,
    ways: facts.waysDeclared,
    environment: env?.up !== undefined || env?.start !== undefined || env?.down !== undefined,
    variables: Object.keys(env?.vars ?? {}).length > 0 || sequenceTrace !== undefined || Object.values(mocks?.mountPoints ?? {}).some((point) => point.overrides !== undefined),
    // Without stacks, run applies none either.
    stack: defaultStack !== undefined && Object.keys(stacks ?? {}).length > 0,
  };
  return (Object.keys(concerned) as OutsideRunGap[]).filter((gap) => concerned[gap]);
}
