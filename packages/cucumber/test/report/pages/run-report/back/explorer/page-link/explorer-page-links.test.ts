// @vitest-environment happy-dom
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { linkExplorerToPage } from '../../../../../../../src/report/pages/run-report/back/explorer/page-link/explorer-page-links';
import { startExplorerOf } from '../../../../../../../src/report/pages/run-report/back/explorer/page-link/lent-explorer';
import type { PageBridge } from '../../../../../../../src/report/shell/navigation/page-bridge';

const here = path.dirname(fileURLToPath(import.meta.url));
const modelOf = (name: string) => JSON.parse(fs.readFileSync(path.join(here, '../../../../..', `screen-guards/models/${name}.model.json`), 'utf8'));
const shipping = modelOf('demo-shop-shipping');
const storefront = modelOf('demo-shop-storefront');
const DELIVERED = 'shipping/delivery.feature:10|The carrier reports a parcel delivered';

type PageWindow = Window & Record<string, unknown>;

const PAGE = `<div id="exploreScenario"><input id="scnTreeFilter" value=""><div class="uc-viewswitch"><div id="ucViewSwitch"></div></div><div id="ucStacks"></div><div id="ucWays"></div><div id="usecaseBox"></div><section id="ucScript"></section><dialog id="ucWarnDlg"></dialog></div><div id="sheet"></div>`;

let called: unknown[][] = [];

afterEach(() => {
  document.body.innerHTML = '';
  for (const name of ['openScenarioByKey', 'showScenarioBoxIn', 'wayReport', 'openHoles']) delete (window as unknown as PageWindow)[name];
});

function linked(model: { scenarios: unknown[] }, filter = '') {
  document.body.innerHTML = PAGE;
  (document.getElementById('scnTreeFilter') as HTMLInputElement).value = filter;
  called = [];
  const command =
    (name: string) =>
    (...asked: unknown[]) =>
      called.push([name, ...asked]);
  const bridge = {
    actions: {},
    commands: { openScenario: command('openScenario'), openHoles: command('openHoles'), openIncomplete: command('openIncomplete') },
    navigation: {
      describe: () => undefined,
      onApply: () => undefined,
      record: (push: boolean) => called.push(['record', push]),
      miss: () => undefined,
      start: () => undefined,
    },
    model,
  } as unknown as PageBridge;
  const explorer = startExplorerOf(model as never, []);
  linkExplorerToPage(bridge, explorer, window);
  return { actions: bridge.actions as Record<string, (...args: never[]) => unknown>, explorer, page: window as unknown as PageWindow };
}

describe('what the page reaches of the explorer', () => {
  it('opens a scenario by its key, by a way of doing or a stack, and from a chip, through the explorer’s command', () => {
    const { actions, page } = linked(shipping);
    const wayReport = page['wayReport'] as { open: (key: string, way: string) => void; openOnStack: (key: string, stack: string) => void };

    (page['openScenarioByKey'] as (key: string) => void)(DELIVERED);
    actions['openScenarioByKey']!(DELIVERED as never);
    wayReport.open(DELIVERED, 'by phone');
    wayReport.openOnStack(DELIVERED, 'mysql');
    actions['reopenScenario']!({ key: DELIVERED } as never, { stack: 'mysql' } as never);
    actions['reopenScenario']!({ key: DELIVERED } as never, { way: 'by phone' } as never);

    expect([called, actions['wayReport']]).toEqual([
      [
        ['openScenario', DELIVERED],
        ['openScenario', DELIVERED],
        ['openScenario', DELIVERED, { way: 'by phone' }],
        ['openScenario', DELIVERED, { stack: 'mysql' }],
        ['openScenario', DELIVERED, { stack: 'mysql' }],
        ['openScenario', DELIVERED, { way: 'by phone' }],
      ],
      wayReport,
    ]);
  });

  it('opens the holes and the incomplete scenarios, and shows a view of the explorer, as a new entry of the history', () => {
    const { actions, page, explorer } = linked(shipping);

    (page['openHoles'] as () => void)();
    actions['openHoles']!();
    actions['openIncomplete']!('noUseCase' as never);
    actions['showExplore']!('apis' as never);

    expect([called, explorer.state().explore]).toEqual([[['openHoles'], ['openHoles'], ['openIncomplete', 'noUseCase'], ['record', true]], 'apis']);
  });

  it('lends the Box to a part of the page', () => {
    const { actions, explorer } = linked(shipping);

    (actions['showScenarioBoxIn'] as (key: string, container: Element) => () => void)(DELIVERED, document.getElementById('sheet')!);

    expect([document.getElementById('sheet')!.children.length, explorer.state().lent]).toEqual([5, true]);
  });

  it('filters the tree by a text the browser put back in its field', () => {
    const { explorer } = linked(shipping, 'parcel');

    expect(explorer.state().tree.text).toBe('parcel');
  });

  it("lends a front's detail only on a front", () => {
    const back = linked(shipping).actions;
    const front = linked(storefront).actions;

    expect([typeof back['showFrontScenario'], typeof front['showFrontScenario'], typeof front['lendFrontScenario'], typeof front['openCaptureReplay']]).toEqual(
      ['undefined', 'function', 'function', 'function'],
    );
  });
});
