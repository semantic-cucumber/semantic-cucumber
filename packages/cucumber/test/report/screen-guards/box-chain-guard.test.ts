import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { linkReports } from '../../../src/model/facts/project/cross-service';
import { crossLinksFor } from '../../../src/model/judgements/application/cross-service-links';
import type { ReportModel } from '../../../src/model/judgements/project/model';
import { renderFromModel } from '../../../src/report/pages/run-report/document/render-report';
import { openPage } from './page-reading';
import { ScreenGuard } from './screen-guard';

// The guard of the lanes towards the other services and of the zoom into one. Lanes exist only in a
// report of several services: the bench's are linked as the server links them; the zoom's model is served by a stubbed fetch.
process.env.TZ = 'UTC';

const here = path.dirname(fileURLToPath(import.meta.url));
const models = ['catalog', 'customers', 'inventory', 'notifications', 'orders', 'shipping'].map(
  (name) => JSON.parse(fs.readFileSync(path.join(here, 'models', `demo-shop-${name}.model.json`), 'utf8')) as ReportModel,
);
const edges = linkReports(models as never);
const LANES_NOT_TEXT = [/\.(family|neverSeen|index|payloads)$/, /\.service\.event$/, /\.payloads\./, /^reveal\./];
const ZOOM_NOT_TEXT = [/\.(best|on|kind|family|system|key|state|tone|check|route|icon|status)$/, /\.payloads(\.|$)/];
type Viewed = HTMLElement & { shownView?: unknown };
const runKeyOf = (scenario: { key?: string; feature: string; scenario: string }) => scenario.key || `${scenario.feature.split('/').pop() || scenario.feature}|${scenario.scenario}`;

describe('the guard of the lanes and of the zoom: the page shows the screens, all of them, and nothing else', () => {
  for (const model of models) {
    const crossLinks = crossLinksFor(models as never, edges, model.project ?? '');
    if (crossLinks.length === 0) continue;
    it(`holds on ${model.project}`, async () => {
      const lanes = new ScreenGuard({ notText: LANES_NOT_TEXT });
      const zoom = new ScreenGuard({ notText: ZOOM_NOT_TEXT, outside: 'svg' });
      const { document, settle, close } = await openPage(renderFromModel(model, { locale: 'en', crossLinks }));
      const window = document.defaultView as unknown as { fetch: unknown; openScenarioByKey: (key: string) => void; Event: typeof Event };
      window.fetch = async (url: string) => ({ ok: true, status: 200, json: async () => models[Number(String(url).split('/').pop())] });
      document.querySelector<HTMLElement>('#exploreSwitch [data-view="scenario"]')?.click();
      await settle();
      for (const scenario of (model.scenarios ?? []) as unknown as { key?: string; feature: string; scenario: string }[]) {
        window.openScenarioByKey(runKeyOf(scenario));
        await settle();
        const reveals = Array.from(document.querySelectorAll<Viewed>('#usecaseBox [data-xs-reveal]'));
        if (reveals.length === 0) continue;
        for (const button of reveals) lanes.inspect(`reveal of ${runKeyOf(scenario)}`, button, button.shownView);
        reveals.forEach((button) => button.click());
        await settle();
        for (const part of Array.from(document.querySelectorAll<Viewed>('#usecaseBox .uc-xu, #usecaseBox .uc-xs'))) lanes.inspect(`lanes of ${runKeyOf(scenario)}`, part, part.shownView);
        const zooms = document.querySelectorAll('#usecaseBox [data-zoom-idx]').length;
        for (let index = 0; index < zooms; index += 1) {
          document.querySelectorAll<HTMLElement>('#usecaseBox [data-zoom-idx]')[index]?.click();
          await settle();
          await new Promise((resolve) => setTimeout(resolve, 20));
          await settle();
          const opened = document.querySelector<Viewed>('#usecaseBox .uc-inline');
          if (opened !== null) zoom.inspect(`zoom ${index} of ${runKeyOf(scenario)}`, opened, opened.shownView);
          window.openScenarioByKey(runKeyOf(scenario));
          await settle();
          document.querySelectorAll<HTMLElement>('#usecaseBox [data-xs-reveal]').forEach((button) => button.click());
          await settle();
        }
      }
      await close();

      expect({ lanes: lanes.verdict(), zoom: zoom.verdict() }).toEqual({ lanes: { misses: [], strays: [], unshown: [] }, zoom: { misses: [], strays: [], unshown: [] } });
    }, 120_000);
  }
});
