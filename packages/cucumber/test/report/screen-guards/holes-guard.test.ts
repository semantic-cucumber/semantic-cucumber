import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { ReportModel } from '../../../src/model/judgements/project/model';
import { openPage } from './page-reading';
import { servedPage } from './report-views';
import { ScreenGuard } from './screen-guard';

// The guard of the holes of a use case: the overlay, and the scenarios of each use case with a hole.
process.env.TZ = 'UTC';

const here = path.dirname(fileURLToPath(import.meta.url));
const MODELS = path.join(here, 'models');
const HOLES_NOT_TEXT = [/\.family$/, /\.payload(\.|$)/];
const SCENARIOS_NOT_TEXT = [/\.(family|status|tone|role|actor|state|key|absent)$/, /\.payloads\./, /\.warnings\./];
type Viewed = Element & { shownView?: unknown };

describe('the guard of the holes: the page shows the screens, all of them, and nothing else', () => {
  for (const file of fs.readdirSync(MODELS).filter((name) => name.endsWith('.model.json')).sort()) {
    it(`holds on ${file}`, async () => {
      const model = JSON.parse(fs.readFileSync(path.join(MODELS, file), 'utf8')) as ReportModel;
      const holes = new ScreenGuard({ notText: HOLES_NOT_TEXT });
      const scenarios = new ScreenGuard({ notText: SCENARIOS_NOT_TEXT });
      const { document, settle, close } = await openPage(servedPage(model));
      const body = document.getElementById('holesBody') as Viewed | null;
      const dialog = document.getElementById('ucHolesScnDlg') as Viewed;
      if (body !== null) {
        await settle();
        holes.inspect('holes', body, body.shownView);
        for (const go of Array.from(body.querySelectorAll<HTMLElement>('.holes-list__go'))) {
          go.click();
          await settle();
          scenarios.inspect(`scenarios of ${go.dataset.act}`, dialog, dialog.shownView);
          (dialog as unknown as HTMLDialogElement).close();
        }
      }
      await close();

      expect({ holes: holes.verdict(), scenarios: scenarios.verdict() }).toEqual({
        holes: { misses: [], strays: [], unshown: [] },
        scenarios: { misses: [], strays: [], unshown: [] },
      });
    }, 120_000);
  }
});
