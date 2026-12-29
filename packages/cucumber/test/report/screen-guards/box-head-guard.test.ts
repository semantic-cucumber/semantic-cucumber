import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { ReportModel } from '../../../src/model/judgements/project/model';
import { openPage } from './page-reading';
import { servedPage } from './report-views';
import { ScreenGuard } from './screen-guard';

// The guard of the head of a scenario and of its bars (the Box): each scenario, each of its ways and stacks.
process.env.TZ = 'UTC';

const here = path.dirname(fileURLToPath(import.meta.url));
const MODELS = path.join(here, 'models');
const NOT_TEXT = [/\.(way|on|played|status)$/, /^status\.status$/];
type Viewed = HTMLElement & { shownView?: unknown };
type Opening = { openScenarioByKey?: (key: string) => void };
const runKeyOf = (scenario: { key?: string; feature: string; scenario: string }) => scenario.key || `${scenario.feature.split('/').pop() || scenario.feature}|${scenario.scenario}`;

/** The first scenario played could see none of its systems: no run of the bench says so of itself. */
function withUnobservedSystems(model: ReportModel): ReportModel {
  const [first] = Object.entries(model.execution?.byScenario ?? {});
  if (first === undefined) return model;
  const [key, run] = first;
  const unobserved = [{ reason: 'channelRefused' as const, system: 'push:live', cause: 'Refused (401).' }, { reason: 'busLate' as const, system: 'default', waitedMs: 500 }, { reason: 'viewBuiltLate' as const, system: 'db:late' }];
  return { ...model, execution: { ...model.execution!, byScenario: { ...model.execution!.byScenario, [key]: { ...run, unobserved } } } };
}

describe('the guard of the head of a scenario and of its bars: the page shows the screens, all of them, and nothing else', () => {
  for (const file of fs.readdirSync(MODELS).filter((name) => name.endsWith('.model.json')).sort()) {
    it(`holds on ${file}`, async () => {
      const model = withUnobservedSystems(JSON.parse(fs.readFileSync(path.join(MODELS, file), 'utf8')) as ReportModel);
      const guard = new ScreenGuard({ notText: NOT_TEXT });
      const { document, settle, close } = await openPage(servedPage(model));
      const opening = document.defaultView as unknown as Opening;
      const parts = ['ucHead', 'ucWays', 'ucStacks'].map((id) => document.getElementById(id) as Viewed | null);
      const look = (label: string) => {
        for (const part of parts) if (part !== null && !part.hidden && part.shownView !== undefined) guard.inspect(`${label} ${part.id}`, part, part.shownView);
      };
      const switcher = document.querySelector<HTMLElement>('#exploreSwitch [data-view="scenario"]');
      if (switcher !== null && !switcher.hidden && opening.openScenarioByKey) {
        switcher.click();
        await settle();
        for (const scenario of (model.scenarios ?? []) as unknown as { key?: string; feature: string; scenario: string }[]) {
          opening.openScenarioByKey(runKeyOf(scenario));
          await settle();
          look(`scenario ${runKeyOf(scenario)}`);
          for (const selector of ['#ucWays .fs-way', '#ucStacks .fs-way[data-stack]']) {
            const count = document.querySelectorAll(selector).length;
            for (let index = 1; index < count; index += 1) {
              document.querySelectorAll<HTMLElement>(selector)[index]?.click();
              await settle();
              look(`scenario ${runKeyOf(scenario)} ${selector} ${index}`);
            }
          }
        }
      }
      await close();

      expect(guard.verdict()).toEqual({ misses: [], strays: [], unshown: [] });
    }, 120_000);
  }
});
