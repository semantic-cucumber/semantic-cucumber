import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Window } from '../../../page-window';
import { describe, expect, it } from 'vitest';
import type { ReportModel } from '../../../../../src/model/judgements/project/model';
import { renderFromModel } from '../../../../../src/report/pages/run-report/document/render-report';
import { openPage } from '../../../screen-guards/page-reading';

// Nothing on the page's window but what its tools read: the bridge, the four functions the
// verification tools call, and the rrweb rebuild a replaying run carries.
const here = path.dirname(fileURLToPath(import.meta.url));
const modelOf = (name: string) => JSON.parse(fs.readFileSync(path.join(here, '../../..', 'screen-guards', 'models', `${name}.model.json`), 'utf8')) as ReportModel;
const TOOLS = ['__reportPage', 'openHoles', 'openScenarioByKey', 'showScenarioBoxIn', 'wayReport'];

/** What the page set on its window: neither the window's own nor an element reached by its id. */
async function globalsOf(model: ReportModel): Promise<string[]> {
  const blank = new Set(Object.keys(new Window()));
  const { document, close } = await openPage(renderFromModel(model, { locale: 'en' }));
  const window = document.defaultView as unknown as Record<string, unknown>;
  const set = Object.keys(window).filter((key) => !blank.has(key) && document.getElementById(key) === null);
  await close();
  return set.sort();
}

describe("the report page's window", () => {
  it('holds the bridge and the functions the tools call, nothing else', async () => {
    expect(await globalsOf(modelOf('demo-shop-orders'))).toEqual(TOOLS);
  });

  it('holds the rrweb rebuild and the measure of the capture besides, when the run replays', async () => {
    expect(await globalsOf(modelOf('demo-shop-storefront'))).toEqual([...TOOLS, 'rrwebSnapshot', 'semanticElementBox'].sort());
  });
});
