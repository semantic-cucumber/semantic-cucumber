import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { ReportModel } from '../../../src/model/judgements/project/model';
import { openPage } from './page-reading';
import { servedPage } from './report-views';
import { ScreenGuard } from './screen-guard';

// The guard of the APIs view: each mode, each endpoint chosen, each comparison offered.
process.env.TZ = 'UTC';

const here = path.dirname(fileURLToPath(import.meta.url));
const MODELS = path.join(here, 'models');
// A mock's choices are shown by the comparison's dialog, which its own guard checks.
const VIEW_NOT_TEXT = [/\.choices\.\d+\.title$/];
const NOT_TEXT = [/\.(key|family|underBackend|chosen|evidence|kind|transposed|changed|block|sample|index|leftTone|rightTone)$/, /^detail\.chosen$/];
type Viewed = Element & { shownView?: unknown };

describe('the guard of the APIs view: the page shows the screens, all of them, and nothing else', () => {
  for (const file of fs.readdirSync(MODELS).filter((name) => name.endsWith('.model.json')).sort()) {
    it(`holds on ${file}`, async () => {
      const model = JSON.parse(fs.readFileSync(path.join(MODELS, file), 'utf8')) as ReportModel;
      const view = new ScreenGuard({ notText: [...NOT_TEXT, ...VIEW_NOT_TEXT], outside: '#apiCmpDlg' });
      const comparison = new ScreenGuard({ notText: NOT_TEXT });
      const { document, settle, close } = await openPage(servedPage(model));
      const part = document.getElementById('exploreApis') as Viewed;
      const dialog = document.getElementById('apiCmpDlg') as Viewed & HTMLDialogElement;
      document.querySelector<HTMLElement>('#exploreSwitch [data-view="apis"]')?.click();
      await settle();
      for (const mode of Array.from(document.querySelectorAll<HTMLElement>('#apiModeSwitch button'))) {
        mode.click();
        await settle();
        view.inspect(`${mode.dataset.mode}`, part, part.shownView);
        for (let index = 0; index < document.querySelectorAll('#apiList .api-ep').length; index++) {
          document.querySelectorAll<HTMLElement>('#apiList .api-ep')[index]!.click();
          await settle();
          view.inspect(`${mode.dataset.mode} › ${index}`, part, part.shownView);
          for (const button of Array.from(document.querySelectorAll<HTMLElement>('#apiDetail .api-cmp-btn'))) {
            button.click();
            await settle();
            const select = document.getElementById('apiCmpSel') as HTMLSelectElement;
            for (const option of Array.from(select.options)) {
              select.value = option.value;
              select.dispatchEvent(new (document.defaultView as unknown as typeof globalThis).Event('change'));
              await settle();
              comparison.inspect(`${mode.dataset.mode} › ${index} › ${button.dataset.i} › ${option.value}`, dialog, dialog.shownView);
            }
            dialog.close();
          }
        }
      }
      await close();

      expect({ view: view.verdict(), comparison: comparison.verdict() }).toEqual({ view: { misses: [], strays: [], unshown: [] }, comparison: { misses: [], strays: [], unshown: [] } });
    }, 600_000);
  }
});
