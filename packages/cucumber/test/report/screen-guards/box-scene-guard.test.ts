import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { ReportModel } from '../../../src/model/judgements/project/model';
import { openPage } from './page-reading';
import { servedPage } from './report-views';
import { ScreenGuard } from './screen-guard';

// The guard of the scene of a Box: each scenario, each of its ways. The lanes towards the other
// services and the zoom into one have their own screen.
process.env.TZ = 'UTC';

const here = path.dirname(fileURLToPath(import.meta.url));
const MODELS = path.join(here, 'models');
const NOT_TEXT = [/^(inputs|outputs)\.\d+\.kind$/, /\.(family|system|key|state|tone|check|route|icon|status)$/, /\.payloads(\.|$)/, /^trigger\.payloads/];
type Viewed = HTMLElement & { shownView?: unknown };
type Opening = { openScenarioByKey?: (key: string) => void };
const runKeyOf = (scenario: { key?: string; feature: string; scenario: string }) => scenario.key || `${scenario.feature.split('/').pop() || scenario.feature}|${scenario.scenario}`;

describe('the guard of the scene of a Box: the page shows the screen, all of it, and nothing else', () => {
  for (const file of fs.readdirSync(MODELS).filter((name) => name.endsWith('.model.json')).sort()) {
    it(`holds on ${file}`, async () => {
      const model = JSON.parse(fs.readFileSync(path.join(MODELS, file), 'utf8')) as ReportModel;
      const guard = new ScreenGuard({ notText: NOT_TEXT, outside: '.uc-xu, .uc-xs, .uc-inline, .xs-reveal, svg' });
      const { document, settle, close } = await openPage(servedPage(model));
      const opening = document.defaultView as unknown as Opening;
      const box = document.getElementById('usecaseBox') as Viewed;
      const switcher = document.querySelector<HTMLElement>('#exploreSwitch [data-view="scenario"]');
      if (switcher !== null && !switcher.hidden && opening.openScenarioByKey) {
        switcher.click();
        await settle();
        document.querySelector<HTMLElement>('#ucViewSwitch [data-view="box"]')?.click();
        await settle();
        for (const scenario of (model.scenarios ?? []) as unknown as { key?: string; feature: string; scenario: string }[]) {
          opening.openScenarioByKey(runKeyOf(scenario));
          await settle();
          if (box.querySelector('#ucStage') !== null) guard.inspect(`scenario ${runKeyOf(scenario)}`, box, box.shownView);
          const ways = document.querySelectorAll('#ucWays .fs-way').length;
          for (let index = 1; index < ways; index += 1) {
            document.querySelectorAll<HTMLElement>('#ucWays .fs-way')[index]?.click();
            await settle();
            if (box.querySelector('#ucStage') !== null) guard.inspect(`scenario ${runKeyOf(scenario)} way ${index}`, box, box.shownView);
          }
        }
      }
      await close();

      expect(guard.verdict()).toEqual({ misses: [], strays: [], unshown: [] });
    }, 120_000);
  }
});
