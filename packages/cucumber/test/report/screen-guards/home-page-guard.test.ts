import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { ReportModel } from '../../../src/model/judgements/project/model';
import { ScreenGuard } from './screen-guard';
import { servedPage, walkHome } from './report-views';

// The guard of the home: the page draws the view, it computes nothing. Each place it shows names the field of the
// view it shows (`data-shown`); nothing is shown that is neither a field nor a fixed text of the catalog; every field is
// shown somewhere. Run on the bench's models.
process.env.TZ = 'UTC';

const here = path.dirname(fileURLToPath(import.meta.url));
const MODELS = path.join(here, 'models');

// Fields the page tells by a colour, a width, a mark or a link rather than by a text.
const NOT_TEXT = [
  /\.(kind|state|tier|migrating|diverges|defect|full|key|source|reason|barPercent|shownGroups|called|status|endedAt|dot|way|sheet|measured)$/,
  /\.cells\.\d+\.stack$/,
  /^domains\.rows\.\d+\.cases\.percent$/,
  /^header\.gauges\.\d+\.run\.endedAt$/,
  /^explanations\.plane\.project\.(breadth|depth|routes|cases)\./,
  /^explanations\.plane\.project\.(breadth|depth)$/,
];


function inspect(label: string, part: Element, document: Document, guard: ScreenGuard): void {
  // A front's home has its own guard.
  if (label === 'front home') return;
  guard.inspect(label, part, JSON.parse(document.getElementById('homeView')?.textContent ?? 'null') as unknown);
}

describe('the guard of the home: the page shows the view, all of it, and nothing else', () => {
  for (const file of fs.readdirSync(MODELS).filter((name) => name.endsWith('.model.json')).sort()) {
    it(`holds on ${file}`, async () => {
      const model = JSON.parse(fs.readFileSync(path.join(MODELS, file), 'utf8')) as ReportModel;
      const guard = new ScreenGuard({ notText: NOT_TEXT });
      await walkHome(servedPage(model), (label, part, document) => inspect(label, part, document, guard));

      expect(guard.verdict()).toEqual({ misses: [], strays: [], unshown: [] });
    }, 60_000);
  }
});
