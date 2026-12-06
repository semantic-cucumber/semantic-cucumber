// @vitest-environment happy-dom
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CATALOGS, createTranslator } from '../../../../../../../../../src/i18n';
import { afterEach, describe, expect, it } from 'vitest';
import { startExplorerOf, type ExplorerScenario, type LentExplorer } from '../../../../../../../../../src/report/pages/run-report/back/explorer/page-link/lent-explorer';
import { ViewSwitchScreen } from '../../../../../../../../../src/report/pages/run-report/back/explorer/screens/scenario/view-switch/ViewSwitchScreen';
import { NO_NAVIGATION } from '../../../../../../../../../src/report/shell/navigation/page-link';
import { pageContextOf, type Translate } from '../../../../../../../../../src/report/shell/start/page-context';
import type { Screen } from '../../../../../../../../../src/report/shell/start/screen-root';
import { takeOverScreens } from '../../../../../../../../../src/report/shell/start/take-over';

const here = path.dirname(fileURLToPath(import.meta.url));
const modelOf = (name: string) => JSON.parse(fs.readFileSync(path.join(here, '../../../../../../..', `screen-guards/models/${name}.model.json`), 'utf8'));
const shipping = modelOf('demo-shop-shipping');
const storefront = modelOf('demo-shop-storefront');
const translate = createTranslator(CATALOGS.en, 'en') as Translate;
const runKeyOf = (scenario: { key?: string; feature: string; scenario: string }) => scenario.key || `${scenario.feature.split('/').pop()}|${scenario.scenario}`;

let explorer: LentExplorer<ExplorerScenario>;
let recorded: boolean[] = [];

afterEach(() => {
  document.body.innerHTML = '';
});

const settle = async () => {
  for (let turn = 0; turn < 5; turn++) await new Promise((resolve) => setTimeout(resolve));
};

const SWITCH = `<div class="actor-seg" id="ucViewSwitch" data-screen="viewSwitch" data-screen-model></div><div id="usecaseBox"></div>`;

function switchOf(model: { scenarios: unknown[] }, headed = true): void {
  recorded = [];
  explorer = startExplorerOf(model as never, []);
  document.body.innerHTML = headed ? `<div id="exploreScenario">${SWITCH}</div>` : SWITCH;
  takeOverScreens(
    { viewSwitch: ViewSwitchScreen as Screen<never> },
    document,
    pageContextOf('en', translate, {}, undefined, { navigation: { ...NO_NAVIGATION, record: (push) => recorded.push(push) }, commands: {}, explorer }),
    model,
  );
}

const buttons = () =>
  Array.from(document.querySelectorAll<HTMLButtonElement>('#ucViewSwitch button')).map(
    (button) =>
      `${button.dataset.view}${button.classList.contains('on') ? ' on' : ''}${button.hidden ? ' hidden' : ''}${button.textContent === translate(`view.${button.dataset.view}` as never) ? '' : ' unsaid'}`,
  );

describe('the switch between the views of a scenario', () => {
  it('marks the view chosen, the sequence offered on a back corpus, no replay where no scenario has one', async () => {
    switchOf(shipping);
    await settle();

    expect(buttons()).toEqual(['box on', 'sequence', 'replay hidden']);
  });

  it('leads with the replay on a front, which offers no sequence', async () => {
    switchOf(storefront);
    explorer.view('replay');
    await settle();

    expect(buttons()).toEqual(['replay on', 'box', 'sequence hidden']);
  });

  it('marks in the explorer the view chosen, even for a scenario that cannot show it', async () => {
    const replayed = storefront.scenarios[0];
    const { replay: _, ...run } = storefront.execution.byScenario[runKeyOf(replayed)];
    switchOf({ ...storefront, execution: { ...storefront.execution, byScenario: { ...storefront.execution.byScenario, [runKeyOf(replayed)]: run } } });

    explorer.view('replay');
    explorer.pick({ kind: 'pinned', scenario: replayed, name: replayed.actions[0] });
    await settle();

    expect(buttons()[0]).toBe('replay on');
  });

  it('marks outside the explorer the view the scenario shows, and offers the replay only if it has one', async () => {
    const replayed = storefront.scenarios[0];
    const { replay: _, ...run } = storefront.execution.byScenario[runKeyOf(replayed)];
    switchOf({ ...storefront, execution: { ...storefront.execution, byScenario: { ...storefront.execution.byScenario, [runKeyOf(replayed)]: run } } }, false);

    explorer.view('replay');
    explorer.lend({ kind: 'pinned', scenario: replayed, name: replayed.actions[0] });
    await settle();

    expect(buttons()).toEqual(['replay on hidden', 'box', 'sequence hidden']);
  });

  it('shows the view clicked, the address kept in place', async () => {
    switchOf(shipping);
    await settle();

    document.querySelector<HTMLElement>('#ucViewSwitch [data-view="sequence"]')!.click();
    await settle();

    expect([explorer.state().viewMode, recorded, buttons()[1]]).toEqual(['sequence', [false], 'sequence on']);
  });

  it('keeps what it said while the explorer shows no scenario', async () => {
    switchOf(shipping);
    explorer.view('sequence');
    await settle();

    explorer.pick({ kind: 'event', id: 'nothing.happened' });
    explorer.view('box');
    await settle();

    expect(buttons()[1]).toBe('sequence on');
  });
});
