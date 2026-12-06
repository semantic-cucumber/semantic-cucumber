import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { ReportModel } from '../../../src/model/judgements/project/model';
import { openPage } from './page-reading';
import { servedPage } from './report-views';
import { ScreenGuard } from './screen-guard';

// The guard of the scenario picker and of the tree of the domains, through each kind filter, each
// source of the menu, each scenario of a source, and the tree opened node by node, then searched and filtered.
process.env.TZ = 'UTC';

const here = path.dirname(fileURLToPath(import.meta.url));
const MODELS = path.join(here, 'models');
const PICKER_NOT_TEXT = [/\.(kind|on|status|families\.\d+|domain)$/, /^(scenarios|menu\.\w+)\.\d+\.(kind|on|domain)$/, /\.families\./];
const TREE_NOT_TEXT = [/\.(node|open|current|key|status|chosen|value)$/, /^filters\.text$/];
type Viewed = Element & { shownView?: unknown };

describe('the guard of the scenario picker and of the tree: the page shows the screens, all of them, and nothing else', () => {
  for (const file of fs.readdirSync(MODELS).filter((name) => name.endsWith('.model.json')).sort()) {
    it(`holds on ${file}`, async () => {
      const model = JSON.parse(fs.readFileSync(path.join(MODELS, file), 'utf8')) as ReportModel;
      const picker = new ScreenGuard({ notText: PICKER_NOT_TEXT });
      const tree = new ScreenGuard({ notText: TREE_NOT_TEXT });
      const { document, settle, close } = await openPage(servedPage(model));
      const window = document.defaultView as unknown as typeof globalThis;
      const switcher = document.querySelector<HTMLElement>('#exploreSwitch [data-view="scenario"]');
      const parts = ['ucActionField', 'ucScenarioPicker', 'scnKindField'].map((id) => document.getElementById(id) as (HTMLElement & Viewed) | null);
      const look = (label: string) => {
        for (const part of parts) if (part !== null && !part.hidden && part.shownView !== undefined) picker.inspect(`${label} ${part.id}`, part, part.shownView);
      };
      const treeParts = ['scnTreeFilters', 'scnTree'].map((id) => document.getElementById(id) as Viewed | null);
      const lookAtTree = (label: string) => {
        for (const part of treeParts) if (part !== null && part.shownView !== undefined) tree.inspect(`${label} ${part.id}`, part, part.shownView);
      };
      if (switcher !== null && !switcher.hidden) {
        switcher.click();
        await settle();
        const kinds = Array.from(document.querySelectorAll<HTMLElement>('#scnKindSeg button')).map((button) => button.dataset.k);
        for (const kind of kinds.length > 0 ? kinds : [undefined]) {
          if (kind !== undefined) document.querySelector<HTMLElement>(`#scnKindSeg button[data-k="${kind}"]`)?.click();
          await settle();
          const sources = document.querySelectorAll('#ucActionMenu .uc-opt').length;
          for (let index = 0; index < sources; index += 1) {
            document.querySelectorAll<HTMLElement>('#ucActionMenu .uc-opt')[index]?.click();
            await settle();
            look(`kind ${kind} source ${index}`);
            const rows = document.querySelectorAll('#ucScenarioMenu .uc-opt[data-i]').length;
            for (let row = 1; row < Math.min(rows, 3); row += 1) {
              document.querySelectorAll<HTMLElement>('#ucScenarioMenu .uc-opt[data-i]')[row]?.click();
              await settle();
              look(`kind ${kind} source ${index} scenario ${row}`);
            }
          }
        }
        lookAtTree('tree as it opens');
        for (let opened = 0; opened < 30; opened += 1) {
          const closed = document.querySelector<HTMLElement>('#scnTree .tree-node[aria-expanded="false"]');
          if (closed === null) break;
          closed.click();
          await settle();
          lookAtTree(`tree with ${opened + 1} more open`);
        }
        const filter = document.getElementById('scnTreeFilter') as HTMLInputElement;
        for (const typed of ['order', 'nothing like it']) {
          filter.value = typed;
          filter.dispatchEvent(new window.Event('input'));
          await settle();
          lookAtTree(`tree filtered by ${typed}`);
        }
        filter.value = '';
        filter.dispatchEvent(new window.Event('input'));
        for (const id of ['scnTreeActor', 'scnTreeStatus']) {
          const select = document.getElementById(id) as HTMLSelectElement | null;
          for (const value of select === null ? [] : [...Array.from(select.options).map((option) => option.value), '']) {
            select!.value = value;
            select!.dispatchEvent(new window.Event('change'));
            await settle();
            lookAtTree(`tree filtered by ${id} ${value}`);
          }
        }
      }
      await close();

      expect({ picker: picker.verdict(), tree: tree.verdict() }).toEqual({ picker: { misses: [], strays: [], unshown: [] }, tree: { misses: [], strays: [], unshown: [] } });
    }, 120_000);
  }
});
