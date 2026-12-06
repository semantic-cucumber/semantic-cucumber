import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { ReportModel } from '../../../src/model/judgements/project/model';
import { openPage } from './page-reading';
import { servedPage } from './report-views';
import { ScreenGuard } from './screen-guard';

// The guard of the rights tab, in each segment, on each actor, and in the table.
process.env.TZ = 'UTC';

const here = path.dirname(fileURLToPath(import.meta.url));
const MODELS = path.join(here, 'models');
const NOT_TEXT = [/\.(mark|tone|icon|actor|segment|kind)$/];

describe('the guard of the rights tab: the page shows the screen, all of it, and nothing else', () => {
  for (const file of fs.readdirSync(MODELS).filter((name) => name.endsWith('.model.json')).sort()) {
    it(`holds on ${file}`, async () => {
      const model = JSON.parse(fs.readFileSync(path.join(MODELS, file), 'utf8')) as ReportModel;
      const guard = new ScreenGuard({ notText: NOT_TEXT });
      const { document, settle, close } = await openPage(servedPage(model));
      const screen = JSON.parse(document.getElementById('rightsView')?.textContent ?? 'null') as unknown;
      const panel = document.getElementById('p-rights')!;
      for (const segment of Array.from(document.querySelectorAll<HTMLElement>('#actorSeg button'))) {
        segment.click();
        await settle();
        for (const card of Array.from(document.querySelectorAll<HTMLElement>('#actorCards .acard'))) {
          card.click();
          await settle();
          guard.inspect(`${segment.dataset.seg} › ${card.dataset.actor}`, panel, screen);
        }
      }
      document.querySelector<HTMLElement>('#rightsSwitch [data-view="table"]')?.click();
      await settle();
      guard.inspect('table', panel, screen);
      await close();

      expect(guard.verdict()).toEqual({ misses: [], strays: [], unshown: [] });
    }, 60_000);
  }
});
