import { Window } from '../../../../../page-window';
import { afterEach, describe, expect, it } from 'vitest';
import { renderFromModel } from '../../../../../../../src/report/pages/run-report/document/render-report';
import { benchModelOf, frozenFactsNamed, oneStackFailing, secondStackFailingOneScenario } from '../../../../../invariants/bench-models';

const windows: Window[] = [];
afterEach(() => windows.splice(0).forEach((window) => window.close()));

async function lastRunTileOf(model: unknown) {
  const window = new Window({ url: 'http://localhost/report.html#tab=summary' });
  windows.push(window);
  window.document.write(renderFromModel(model as never));
  await window.happyDOM.waitUntilComplete();
  const tile = window.document.querySelector('.hh-stat-run');
  return { tile, text: (tile?.textContent ?? '').replace(/\s+/g, ' ').trim() };
}

describe('the last run tile of a run on several stacks', () => {
  it('says the run over every stack and the stack a scenario failed on', async () => {
    const { text } = await lastRunTileOf(secondStackFailingOneScenario().model);

    expect(text).toContain('on 2 stacks');
    expect(text).toContain('19/20');
    expect(text).toContain('19 passed everywhere · 1 failed on postgres + rabbit');
  });

  it('leads to the matrix of the stacks, the one screen that shows each scenario on each stack', async () => {
    const { tile } = await lastRunTileOf(secondStackFailingOneScenario().model);

    expect(tile?.tagName).toBe('A');
    expect(tile?.getAttribute('href')).toBe('#homeMatrixSec');
  });

  it('marks in red the value and the failure of a run a stack failed, nothing else', async () => {
    const { tile } = await lastRunTileOf(secondStackFailingOneScenario().model);

    expect(tile?.querySelector('.hh-pct')?.classList.contains('hh-pct-fail')).toBe(true);
    expect(Array.from(tile?.querySelectorAll('.hh-run-fail') ?? []).map((line) => line.textContent)).toEqual(['1 failed on postgres + rabbit']);
  });

  it('marks nothing in red when every scenario passed', async () => {
    const { tile } = await lastRunTileOf(benchModelOf('customers', frozenFactsNamed('demo-shop-customers.model.json')).model);

    expect(tile?.querySelectorAll('.hh-pct-fail, .hh-run-fail')).toHaveLength(0);
  });

  it('stays a plain tile for a run on one stack where nothing failed', async () => {
    const { tile, text } = await lastRunTileOf(benchModelOf('orders', frozenFactsNamed('demo-shop-orders.model.json')).model);

    expect(tile?.tagName).toBe('DIV');
    expect(text).not.toContain('stacks');
  });
});

describe('the last run tile of a run on one stack that failed', () => {
  it('opens the one scenario that failed, and says so', async () => {
    const { tile, text } = await lastRunTileOf(oneStackFailing(1).model);

    expect(tile?.tagName).toBe('A');
    expect(tile?.getAttribute('href')).toMatch(/^#tab=explorer&explore=scenario&scenario=[^&]+\.feature%3A\d+$/);
    expect(text).toContain('See the scenario at fault');
  });

  it('opens the list of the failures when several scenarios failed', async () => {
    const { tile, text } = await lastRunTileOf(oneStackFailing(2).model);

    expect(tile?.getAttribute('href')).toBe('#tab=explorer&explore=failures');
    expect(text).toContain('See the 2 scenarios at fault');
  });
});
