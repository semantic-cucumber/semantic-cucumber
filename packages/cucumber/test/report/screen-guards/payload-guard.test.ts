import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { ReportModel } from '../../../src/model/judgements/project/model';
import { openPage } from './page-reading';
import { servedPage } from './report-views';
import { ScreenGuard } from './screen-guard';

// The guard of a payload's dialog, opened from every tile of every scenario's Box on the bench.
process.env.TZ = 'UTC';

const here = path.dirname(fileURLToPath(import.meta.url));
const MODELS = path.join(here, 'models');
const NOT_TEXT = [/\.(kind|transposed|changed|block|leaf|src)$/, /\.capture\.alt$/, /\.index$/];
const OPENERS = '#usecaseBox [data-pl]';
type Viewed = Element & { shownView?: unknown };

describe('the guard of a payload: the dialog shows the view, all of it, and nothing else', () => {
  for (const file of fs.readdirSync(MODELS).filter((name) => name.endsWith('.model.json')).sort()) {
    it(`holds on ${file}`, async () => {
      const model = JSON.parse(fs.readFileSync(path.join(MODELS, file), 'utf8')) as ReportModel;
      const guard = new ScreenGuard({ notText: NOT_TEXT });
      const { document, settle, close } = await openPage(servedPage(model));
      const window = document.defaultView as unknown as { openScenarioByKey?: (key: string) => void };
      const dialog = document.getElementById('ucPayloadDlg') as Viewed & HTMLDialogElement;
      document.querySelector<HTMLElement>('#exploreSwitch [data-view="scenario"]')?.click();
      await settle();
      for (const scenario of model.scenarios) {
        const key = scenario.key ?? `${scenario.feature.split('/').pop() ?? scenario.feature}|${scenario.scenario}`;
        window.openScenarioByKey?.(key);
        await settle();
        const openers = Array.from(document.querySelectorAll<HTMLElement>(OPENERS));
        for (const [index, opener] of openers.entries()) {
          opener.click();
          await settle();
          if (dialog.open) guard.inspect(`${key} › ${index}`, document.getElementById('ucPayloadBody')!, dialog.shownView);
          dialog.close();
        }
      }
      await close();

      expect(guard.verdict()).toEqual({ misses: [], strays: [], unshown: [] });
    }, 300_000);
  }
});
