import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { ReportModel } from '../../../src/model/judgements/project/model';
import { openPage } from './page-reading';
import { servedPage } from './report-views';
import { ScreenGuard } from './screen-guard';

// The guard of the incomplete view: the view in the states its filters, its order and its folds give
// it, the peek of a step, and the example of a kind.
process.env.TZ = 'UTC';

const here = path.dirname(fileURLToPath(import.meta.url));
const MODELS = path.join(here, 'models');
const VIEW_NOT_TEXT = [/\.(kind|family|pressed|dimmed|peekable|open|folded|background|faulty|key|domain|value)$/, /\.payloads\./, /^scope\.endedAt$/];
const PEEK_NOT_TEXT = [/\.current$/];
const EXAMPLE_NOT_TEXT = [/^filter$/];
type Viewed = Element & { shownView?: unknown };

describe('the guard of the incomplete view: the page shows the screens, all of them, and nothing else', () => {
  for (const file of fs.readdirSync(MODELS).filter((name) => name.endsWith('.model.json')).sort()) {
    it(`holds on ${file}`, async () => {
      const model = JSON.parse(fs.readFileSync(path.join(MODELS, file), 'utf8')) as ReportModel;
      const view = new ScreenGuard({ notText: VIEW_NOT_TEXT, outside: '.inc-peek' });
      const peek = new ScreenGuard({ notText: PEEK_NOT_TEXT });
      const example = new ScreenGuard({ notText: EXAMPLE_NOT_TEXT });
      const { document, settle, close } = await openPage(servedPage(model));
      const window = document.defaultView as unknown as typeof globalThis;
      const part = document.getElementById('exploreIncomplete') as Viewed;
      const dialog = document.getElementById('incExampleDlg') as Viewed;
      const switcher = document.querySelector<HTMLElement>('#exploreSwitch [data-view="incomplete"]');
      const look = async (label: string) => {
        await settle();
        view.inspect(label, part, part.shownView);
      };
      const press = async (selector: string, label: string) => {
        for (const index of Array.from(document.querySelectorAll(selector)).keys()) {
          const button = document.querySelectorAll<HTMLElement>(selector)[index];
          if (button === undefined) continue;
          button.click();
          await look(`${label} ${index}`);
        }
      };
      const lookAtExample = async (label: string) => {
        await settle();
        example.inspect(label, dialog, dialog.shownView);
        (dialog as unknown as HTMLDialogElement).close();
      };
      if (switcher !== null && !switcher.hidden) {
        switcher.click();
        await look('nothing chosen');
        for (const opener of Array.from(document.querySelectorAll<HTMLElement>('#incFilters .inc-family-open'))) {
          const family = opener.dataset.family;
          document.querySelector<HTMLElement>(`#incFilters .inc-family-open[data-family="${family}"]`)?.click();
          await look(`menu of ${family}`);
          await press(`#incFilters .inc-family-menu[data-family="${family}"] .inc-filter`, `kind of ${family}`);
          const toggle = document.getElementById('incExampleToggle') as HTMLElement;
          if (!toggle.hidden) {
            toggle.click();
            await lookAtExample(`example of a kind of ${family}`);
          }
        }
        await press('#incFilters .inc-filter[data-family]', 'family');
        const families = document.querySelectorAll<HTMLElement>('#incFamilyKinds .inc-family-example');
        if (families[0] !== undefined) {
          families[0].click();
          await lookAtExample('example of a kind of the family');
        }
        document.querySelector<HTMLElement>('#incFilters .inc-filter[data-family=""]')?.click();
        const order = document.getElementById('incOrder') as HTMLSelectElement;
        for (const value of ['problemsAsc', 'densityDesc', 'densityAsc', 'problemsDesc']) {
          order.value = value;
          order.dispatchEvent(new window.Event('change'));
          await look(`ordered by ${value}`);
        }
        await press('#incRows .inc-expand-all', 'expand all');
        for (const line of Array.from(document.querySelectorAll<HTMLElement>('#incRows .inc-line')).slice(0, 40)) {
          line.dispatchEvent(new window.Event('mouseover', { bubbles: true }));
        }
        await press('#incRows .inc-expand-all', 'collapse all');
        for (const line of Array.from(document.querySelectorAll<HTMLElement>('#incRows .inc-line-peek')).slice(0, 40)) {
          line.dispatchEvent(new window.Event('mouseover', { bubbles: true }));
          await settle();
          const shown = line.closest('.inc-at')?.querySelector('.inc-peek') as Viewed | null;
          if (shown) peek.inspect('peek', shown, shown.shownView);
        }
        await look('peeks open');
        const chip = document.querySelector<HTMLElement>('#incRows .inc-kind');
        if (chip !== null) {
          chip.click();
          await lookAtExample('example of a chip');
        }
        await press('#incRows .inc-group-toggle', 'fold');
      }
      await close();

      expect({ view: view.verdict(), peek: peek.verdict(), example: example.verdict() }).toEqual({
        view: { misses: [], strays: [], unshown: [] },
        peek: { misses: [], strays: [], unshown: [] },
        example: { misses: [], strays: [], unshown: [] },
      });
    }, 120_000);
  }
});
