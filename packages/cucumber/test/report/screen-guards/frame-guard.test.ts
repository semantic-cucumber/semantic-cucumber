import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { ReportModel } from '../../../src/model/judgements/project/model';
import { renderFromModel } from '../../../src/report/pages/run-report/document/render-report';
import { openPage } from './page-reading';
import { ScreenGuard } from './screen-guard';

// The guard of the served report's frame: its banners, alone and together.
process.env.TZ = 'UTC';

const here = path.dirname(fileURLToPath(import.meta.url));
const model = JSON.parse(fs.readFileSync(path.join(here, 'models', 'demo-shop-orders.model.json'), 'utf8')) as ReportModel;
const NOT_TEXT = [/\.(id|at|href)$/];
const partialRun = { played: 3, total: 40, at: new Date('2026-10-29T08:15:00Z') };
const frames = {
  'a partial run with a complete one': { partialRun: { ...partialRun, completeAddress: '/projects/orders/' } },
  'a partial run alone, sources changed': { partialRun, sourcesChanged: { analysisAddress: '/projects/orders/analyse' } },
};

describe('the guard of the frame: the page shows its banners, all of them, and nothing else', () => {
  it('holds on each frame', async () => {
    const guard = new ScreenGuard({ notText: NOT_TEXT });
    for (const [label, frame] of Object.entries(frames)) {
      const { document, close } = await openPage(renderFromModel(model, { locale: 'en', ...frame }));
      guard.inspect(label, document.getElementById('frameBanners')!, JSON.parse(document.getElementById('frameView')?.textContent ?? 'null') as unknown);
      await close();
    }

    expect(guard.verdict()).toEqual({ misses: [], strays: [], unshown: [] });
  }, 60_000);
});
