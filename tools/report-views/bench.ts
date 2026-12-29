import path from 'node:path';
import { playedBenchModels } from '../../packages/cucumber/test/report/invariants/bench-models';
import { reportModelOf } from '../../packages/cucumber/src/model/facts/run/frozen-model';
import { factsIn, persistedModelOf } from '../../packages/cucumber/src/model/facts/run/persisted-model';
import type { ReportModel } from '../../packages/cucumber/src/model/judgements/project/model';
import { normalized } from './normalized';
import type { Screens } from './references';
import { reportScreensOf } from './screens';
import { runEndScreenOf } from './run-end-screen';

const REFERENCES = path.join(__dirname, 'references');

/** The glance says how long ago the run was: read from a fixed day, the capture does not age. */
export const READ_AT = new Date('2026-01-01T00:00:00Z');

export function screensOf(model: Parameters<typeof reportScreensOf>[0]): Screens {
  return normalized(reportScreensOf(model, READ_AT)) as Screens;
}

/** The screens of a model file, the end of its run among them when the file froze facts rather than a model. */
export function frozenScreensOf(frozen: unknown, application?: string): Screens {
  const screens = screensOf(reportModelOf(frozen, 'the bench') as ReportModel);
  const facts = factsIn(frozen, 'the bench');
  return facts === undefined ? screens : { ...screens, 'run-end': normalized(runEndScreenOf(facts, application)) };
}

/** The application each project of the bench declares in its semantic-cucumber.json; get-started declares none. */
export function benchApplicationOf(name: string): string | undefined {
  if (name === 'demo-shop-get-started') return undefined;
  if (name.startsWith('demo-shop-')) return 'demo-shop';
  return name.startsWith('examples-technical-bench') ? 'technical-bench' : undefined;
}

export interface BenchScreens {
  readonly name: string;
  readonly reference: string;
  readonly screens: Screens;
}

export const referenceOf = (name: string): string => path.join(REFERENCES, name);

/** The screens of a model of the bench but the model itself, committed beside its reference already. */
export function benchScreensOf(name: string, frozen: unknown): Screens {
  const { model: _alreadyCommitted, ...screens } = frozenScreensOf(frozen, benchApplicationOf(name));
  return screens;
}

export function benchScreens(): BenchScreens[] {
  return playedBenchModels().map(({ name, facts }) => ({ name, reference: referenceOf(name), screens: benchScreensOf(name, persistedModelOf(facts)) }));
}
