import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { ReportModel } from '../../../src/model/judgements/project/model';
import { openPage } from './page-reading';
import { servedPage } from './report-views';
import { ScreenGuard } from './screen-guard';

// The guard of the sheet of a card of the home, opened for each card of each model of the bench, front and back.
process.env.TZ = 'UTC';

const here = path.dirname(fileURLToPath(import.meta.url));
const MODELS = path.join(here, 'models');
const NOT_TEXT = [/(^|\.)opens(\.\w+)?$/, /(^|\.)go\.to(\.\w+)?$/];
type Viewed = Element & { shownView?: unknown };

describe('the guard of the sheet of a card: the dialog shows the screen, all of it, and nothing else', () => {
  for (const file of fs.readdirSync(MODELS).filter((name) => name.endsWith('.model.json')).sort()) {
    it(`holds on ${file}`, async () => {
      const model = JSON.parse(fs.readFileSync(path.join(MODELS, file), 'utf8')) as ReportModel;
      const guard = new ScreenGuard({ notText: NOT_TEXT });
      const { document, settle, close } = await openPage(servedPage(model));
      const dialog = document.getElementById('guidanceDlg') as Viewed & HTMLDialogElement;
      const cards = Array.from(document.querySelectorAll<HTMLElement>('.home-cta-card'));
      for (const [at, card] of cards.entries()) {
        card.click();
        await settle();
        if (dialog.open) guard.inspect(`card ${at}`, document.getElementById('guidanceBody')!, dialog.shownView);
        dialog.close();
        await settle();
      }
      await close();

      expect(guard.verdict()).toEqual({ misses: [], strays: [], unshown: [] });
    }, 300_000);
  }
});
