import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { ReportModel } from '../../../src/model/judgements/project/model';
import { openPage } from './page-reading';
import { servedPage } from './report-views';
import { ScreenGuard } from './screen-guard';

// The guard of the list of use cases: its facets, its count and its cards, in each state the facets give it.
process.env.TZ = 'UTC';

const here = path.dirname(fileURLToPath(import.meta.url));
const MODELS = path.join(here, 'models');
const NOT_TEXT = [/\.(segment|check|actor|checked|on|tone|generic|warn)$/, /\.options\.\d+\.value$/];
type Viewed = Element & { shownView?: unknown };

describe('the guard of the list of use cases: the page shows the screen, all of it, and nothing else', () => {
  for (const file of fs.readdirSync(MODELS).filter((name) => name.endsWith('.model.json')).sort()) {
    it(`holds on ${file}`, async () => {
      const model = JSON.parse(fs.readFileSync(path.join(MODELS, file), 'utf8')) as ReportModel;
      const guard = new ScreenGuard({ notText: NOT_TEXT, outside: '#detail' });
      const { document, settle, close } = await openPage(servedPage(model));
      const window = document.defaultView as unknown as typeof globalThis;
      const view = document.getElementById('exploreActions') as Viewed;
      const look = async (label: string) => {
        await settle();
        guard.inspect(label, view, view.shownView);
      };
      const tick = async (box: HTMLInputElement | null, label: string) => {
        if (box === null) return;
        box.checked = !box.checked;
        box.dispatchEvent(new window.Event('change', { bubbles: true }));
        await look(label);
      };
      const choose = async (menu: string, label: string) => {
        const options = Array.from(document.querySelectorAll<HTMLElement>(`#${menu} .uc-opt`));
        for (const option of [options[options.length - 1], options[0]]) {
          if (option === undefined) continue;
          option.click();
          await look(`${label} ${option.dataset.v}`);
        }
      };

      await look('nothing chosen');
      const text = document.getElementById('fText') as HTMLInputElement;
      for (const typed of ['order', 'nothing like it', '']) {
        text.value = typed;
        text.dispatchEvent(new window.Event('input'));
        await look(`typed ${typed}`);
      }
      await tick(document.querySelector<HTMLInputElement>('#fActorMenu input[data-act]'), 'one actor');
      await tick(document.querySelector<HTMLInputElement>('#fActorMenu input[data-grp]'), 'a group');
      await tick(document.querySelector<HTMLInputElement>('#fActorMenu input[data-event]'), 'by event');
      await tick(document.querySelector<HTMLInputElement>('#fActorMenu input[data-grp]'), 'a group again');
      await choose('fApiMenu', 'api');
      await choose('fDomMenu', 'domain');
      await tick(document.getElementById('fMail') as HTMLInputElement, 'sends a mail');
      await tick(document.getElementById('fKafka') as HTMLInputElement, 'emits an event');
      await close();

      expect(guard.verdict()).toEqual({ misses: [], strays: [], unshown: [] });
    }, 120_000);
  }
});
