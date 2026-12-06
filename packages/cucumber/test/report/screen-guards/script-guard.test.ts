import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { ReportModel } from '../../../src/model/judgements/project/model';
import { openPage } from './page-reading';
import { servedPage } from './report-views';
import { ScreenGuard } from './screen-guard';

// The guard of the Gherkin script: the script of each scenario under its Box, and the warnings of a line.
process.env.TZ = 'UTC';

const here = path.dirname(fileURLToPath(import.meta.url));
const MODELS = path.join(here, 'models');
const SCRIPT_NOT_TEXT = [/\.(tone|role|actor|state|key|absent)$/, /\.payloads\./, /\.warnings\./];
const WARNINGS_NOT_TEXT = [/\.kind$/];
type Viewed = Element & { shownView?: unknown };
type Opening = { openScenarioByKey?: (key: string) => void };

const runKeyOf = (scenario: { key?: string; feature: string; scenario: string }) => scenario.key || `${scenario.feature.split('/').pop() || scenario.feature}|${scenario.scenario}`;

describe('the guard of the Gherkin script: the page shows the screen, all of it, and nothing else', () => {
  for (const file of fs.readdirSync(MODELS).filter((name) => name.endsWith('.model.json')).sort()) {
    it(`holds on ${file}`, async () => {
      const model = JSON.parse(fs.readFileSync(path.join(MODELS, file), 'utf8')) as ReportModel;
      const script = new ScreenGuard({ notText: SCRIPT_NOT_TEXT });
      const warnings = new ScreenGuard({ notText: WARNINGS_NOT_TEXT });
      const { document, settle, close } = await openPage(servedPage(model));
      const opening = document.defaultView as unknown as Opening;
      const part = document.getElementById('ucScript') as HTMLElement & Viewed;
      const dialog = document.getElementById('ucWarnDlg') as Viewed;
      const switcher = document.querySelector<HTMLElement>('#exploreSwitch [data-view="scenario"]');
      if (switcher !== null && !switcher.hidden && opening.openScenarioByKey) {
        switcher.click();
        await settle();
        document.querySelector<HTMLElement>('#ucViewSwitch [data-view="box"]')?.click();
        await settle();
        for (const scenario of (model.scenarios ?? []) as unknown as { key?: string; feature: string; scenario: string }[]) {
          const key = runKeyOf(scenario);
          opening.openScenarioByKey(key);
          await settle();
          if (part.hidden) continue;
          script.inspect(`scenario ${key}`, part, part.shownView);
          const warned = part.querySelector<HTMLElement>('.gk-hasw');
          if (warned !== null) {
            warned.click();
            await settle();
            warnings.inspect(`warnings of ${key}`, dialog, dialog.shownView);
            (dialog as unknown as HTMLDialogElement).close();
          }
        }
      }
      await close();

      expect({ script: script.verdict(), warnings: warnings.verdict() }).toEqual({
        script: { misses: [], strays: [], unshown: [] },
        warnings: { misses: [], strays: [], unshown: [] },
      });
    }, 120_000);
  }
});
