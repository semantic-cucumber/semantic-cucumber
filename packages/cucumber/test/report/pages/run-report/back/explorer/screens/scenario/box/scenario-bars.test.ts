import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { ReportModel } from '../../../../../../../../../src/model/judgements/project/model';
import { openPage } from '../../../../../../../screen-guards/page-reading';
import { servedPage } from '../../../../../../../screen-guards/report-views';

// The head of the scenario and its bars: told by the explorer which scenario it shows, on which way and stack.
process.env.TZ = 'UTC';

const here = path.dirname(fileURLToPath(import.meta.url));
const orders = JSON.parse(fs.readFileSync(path.join(here, '../../../../../../..', 'screen-guards/models/demo-shop-orders.model.json'), 'utf8')) as ReportModel;
const CONFIRMED = 'ordering/place-order.feature:14|The stock is reserved, the order is confirmed';
type Viewed = HTMLElement & { shownView?: unknown };
type Opening = { openScenarioByKey?: (key: string) => void };

async function scenarioOpened(model: ReportModel, key: string) {
  const page = await openPage(servedPage(model));
  const window = page.document.defaultView as unknown as Opening;
  page.document.querySelector<HTMLElement>('#exploreSwitch [data-view="scenario"]')?.click();
  await page.settle();
  window.openScenarioByKey?.(key);
  await page.settle();
  return page;
}

function withStacks(model: ReportModel): ReportModel {
  const execution = (model as unknown as { execution: object }).execution;
  const matrix = {
    stacks: ['postgres', 'sqlite'],
    scenarios: { [CONFIRMED]: { postgres: 'passed' } },
    divergent: [],
    played: { postgres: 1, sqlite: 0 },
    filters: { sqlite: { tags: 'not @ordering' } },
  };
  return { ...model, execution: { ...execution, matrix } } as unknown as ReportModel;
}

describe('the head of the scenario and its bars, in the page', () => {
  it('lends the guard what the head shows, once the explorer opens a scenario', async () => {
    const { document, close } = await scenarioOpened(orders, CONFIRMED);
    const head = document.getElementById('ucHead') as Viewed;

    expect([head.hidden, head.shownView === undefined]).toEqual([false, false]);
    await close();
  });

  it('opens the scenario on the way its chip names', async () => {
    const { document, settle, close } = await scenarioOpened(orders, CONFIRMED);
    const chip = document.querySelector<HTMLElement>('#ucWays .fs-way[data-way="the legacy route"]');
    chip?.click();
    await settle();

    expect(document.querySelector<HTMLElement>('#ucWays .fs-way.on')?.dataset.way).toBe('the legacy route');
    await close();
  });

  it('greys the stack whose filter left the scenario out, and offers no way to choose it', async () => {
    const { document, close } = await scenarioOpened(withStacks(orders), CONFIRMED);
    const chips = Array.from(document.querySelectorAll<HTMLElement>('#ucStacks .fs-way'));

    expect(chips.map((chip) => [chip.textContent?.trim(), chip.classList.contains('fs-way-off'), chip.dataset.stack ?? null])).toEqual([
      ['postgres', false, 'postgres'],
      ['sqlite', true, null],
    ]);
    await close();
  });

  it('leaves the head empty where the Box is embedded: its core says the scenario', async () => {
    const { document, close } = await openPage(servedPage(orders), 'http://localhost/report.html?embed=box&scenario=ordering/place-order.feature:14');
    const head = document.getElementById('ucHead') as HTMLElement;

    expect([head.hidden, head.childElementCount]).toEqual([true, 0]);
    await close();
  });
});
