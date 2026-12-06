import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { ReportModel } from '../../../src/model/judgements/project/model';
import { openPage } from './page-reading';
import { servedPage } from './report-views';
import { ScreenGuard } from './screen-guard';

// The guard of the events: the list, filtered and matching nothing, and the sheet of each event.
process.env.TZ = 'UTC';

const here = path.dirname(fileURLToPath(import.meta.url));
const MODELS = path.join(here, 'models');
const LIST_NOT_TEXT = [/\.(complete|key)$/];
const SHEET_NOT_TEXT = [/\.(complete|key)$/];
type Viewed = Element & { shownView?: unknown };

describe('the guard of the events: the page shows the screens, all of them, and nothing else', () => {
  for (const file of fs.readdirSync(MODELS).filter((name) => name.endsWith('.model.json')).sort()) {
    it(`holds on ${file}`, async () => {
      const model = JSON.parse(fs.readFileSync(path.join(MODELS, file), 'utf8')) as ReportModel;
      const list = new ScreenGuard({ notText: LIST_NOT_TEXT, outside: '#eventDlg' });
      const sheet = new ScreenGuard({ notText: SHEET_NOT_TEXT, outside: '#eventBox' });
      const { document, settle, close } = await openPage(servedPage(model));
      const view = document.getElementById('exploreEvents') as Viewed;
      const switcher = document.querySelector<HTMLElement>('#exploreSwitch [data-view="events"]');
      if (switcher !== null && !switcher.hidden) {
        switcher.click();
        await settle();
        list.inspect('all', view, view.shownView);
        const filter = document.getElementById('eventText') as HTMLInputElement;
        for (const typed of ['order', 'nothing like it']) {
          filter.value = typed;
          filter.dispatchEvent(new (document.defaultView as unknown as typeof globalThis).Event('input'));
          await settle();
          list.inspect(`filtered by ${typed}`, view, view.shownView);
        }
        filter.value = '';
        filter.dispatchEvent(new (document.defaultView as unknown as typeof globalThis).Event('input'));
        await settle();
        const dialog = document.getElementById('eventDlg') as Viewed;
        for (const card of Array.from(document.querySelectorAll<HTMLElement>('#eventsList [data-event]'))) {
          card.click();
          await settle();
          sheet.inspect(`sheet of ${card.dataset.event}`, dialog, dialog.shownView);
          (dialog as unknown as HTMLDialogElement).close();
        }
      }
      await close();

      expect({ list: list.verdict(), sheet: sheet.verdict() }).toEqual({ list: { misses: [], strays: [], unshown: [] }, sheet: { misses: [], strays: [], unshown: [] } });
    }, 120_000);
  }
});
