import path from 'node:path';
import { playedBenchModels } from '../../packages/cucumber/test/report/invariants/bench-models';
import { isFrozenFacts, reportModelOf } from '../../packages/cucumber/src/model/facts/run/frozen-model';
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
  const screens = screensOf(reportModelOf(frozen) as ReportModel);
  if (!isFrozenFacts(frozen)) return screens;
  return { ...screens, 'run-end': normalized(runEndScreenOf(frozen, application)) };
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

/** The screens of each model of the bench but the model itself, committed beside its reference already. */
export function benchScreens(): BenchScreens[] {
  return playedBenchModels().map(({ name, facts }) => {
    const { model: _alreadyCommitted, ...screens } = frozenScreensOf(facts, benchApplicationOf(name));
    return { name, reference: path.join(REFERENCES, name), screens };
  });
}
