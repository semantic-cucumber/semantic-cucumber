import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { ReportModel } from '../../../src/model/judgements/project/model';
import { openPage } from './page-reading';
import { servedPage } from './report-views';
import { ScreenGuard } from './screen-guard';

// The guard of the sheet of a use case, opened for each use case of the bench.
process.env.TZ = 'UTC';

const here = path.dirname(fileURLToPath(import.meta.url));
const MODELS = path.join(here, 'models');
// The key of a scenario that plays a use case of the screen opens it: the sheet shows its name.
const NOT_TEXT = [/\.(tone|mark|family|generic)$/, /\.outcomes\.\d+\.tone$/, /^played\.\d+\.key$/];
type Viewed = Element & { shownView?: unknown };

describe('the guard of a use case sheet: the dialog shows the screen, all of it, and nothing else', () => {
  for (const file of fs.readdirSync(MODELS).filter((name) => name.endsWith('.model.json')).sort()) {
    it(`holds on ${file}`, async () => {
      const model = JSON.parse(fs.readFileSync(path.join(MODELS, file), 'utf8')) as ReportModel;
      const guard = new ScreenGuard({ notText: NOT_TEXT });
      const { document, settle, close } = await openPage(servedPage(model));
      const dialog = document.getElementById('detail') as Viewed & HTMLDialogElement;
      for (const name of model.actions.map((action) => action.name)) {
        const card = Array.from(document.querySelectorAll<HTMLElement>('#searchResults [data-name]')).find((each) => decodeURIComponent(each.dataset.name ?? '') === name);
        card?.click();
        await settle();
        if (dialog.open) guard.inspect(name, document.getElementById('detailBody')!, dialog.shownView);
        dialog.close();
        await settle();
      }
      await close();

      expect(guard.verdict()).toEqual({ misses: [], strays: [], unshown: [] });
    }, 300_000);
  }
});
