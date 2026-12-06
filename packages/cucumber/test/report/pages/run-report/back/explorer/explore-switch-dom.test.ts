// @vitest-environment happy-dom
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CATALOGS, createTranslator } from '../../../../../../src/i18n';
import { afterEach, describe, expect, it } from 'vitest';
import { ExploreSwitchScreen } from '../../../../../../src/report/pages/run-report/back/explorer/ExploreSwitchScreen';
import { startExplorerOf, type ExplorerScenario, type LentExplorer } from '../../../../../../src/report/pages/run-report/back/explorer/page-link/lent-explorer';
import type { PageCommands, ReportAddress } from '../../../../../../src/report/shell/navigation/page-link';
import { pageContextOf, type Translate } from '../../../../../../src/report/shell/start/page-context';
import type { Screen } from '../../../../../../src/report/shell/start/screen-root';
import { takeOverScreens } from '../../../../../../src/report/shell/start/take-over';

const here = path.dirname(fileURLToPath(import.meta.url));
const modelOf = (name: string) => JSON.parse(fs.readFileSync(path.join(here, '../../../..', `screen-guards/models/${name}.model.json`), 'utf8'));
const shipping = modelOf('demo-shop-shipping');
const storefront = modelOf('demo-shop-storefront');
const translate = createTranslator(CATALOGS.en, 'en') as Translate;

const VIEWS = ['actions', 'scenario', 'systems', 'apis', 'events', 'failures', 'incomplete'];
const SECTIONS = ['exploreActions', 'exploreScenario', 'exploreSystems', 'exploreApis', 'exploreEvents', 'exploreFailures', 'exploreIncomplete'];

let explorer: LentExplorer<ExplorerScenario>;
let recorded: boolean[] = [];
let missed: string[] = [];
let commands: PageCommands = {};
let describeExplorer: (() => ReportAddress) | undefined;
let applyAddress: (address: ReportAddress) => void = () => undefined;

afterEach(() => {
  document.body.innerHTML = '';
});

function switchOf(model: unknown): void {
  recorded = [];
  missed = [];
  commands = {};
  describeExplorer = undefined;
  explorer = startExplorerOf(model as never, []);
  document.body.innerHTML = `<button class="tab" data-panel="p-search"></button><section class="panel" id="p-search"></section><div class="actor-seg" id="exploreSwitch" data-screen="exploreSwitch" data-screen-model>${VIEWS.map(
    (view, i) => `<button data-view="${view}"${i === 0 ? ' class="on"' : ''}></button>`,
  ).join('')}</div>${SECTIONS.map((id, i) => `<div id="${id}"${i === 0 ? '' : ' hidden'}></div>`).join('')}`;
  takeOverScreens(
    { exploreSwitch: ExploreSwitchScreen as Screen<never> },
    document,
    pageContextOf('en', translate, {}, undefined, {
      navigation: {
        describe: (describe) => (describeExplorer = describe),
        onApply: (apply) => (applyAddress = apply),
        record: (push) => recorded.push(push),
        miss: (what) => missed.push(what),
      },
      commands,
      explorer,
    }),
    model,
  );
}

const settle = async () => {
  for (let turn = 0; turn < 5; turn++) await new Promise((resolve) => setTimeout(resolve));
};
const buttons = () =>
  Array.from(document.querySelectorAll<HTMLElement>('#exploreSwitch button'))
    .filter((button) => !button.hidden)
    .map((button) => `${button.dataset.view}${button.classList.contains('on') ? ' on' : ''}`);
const shownSections = () => SECTIONS.filter((id) => !document.getElementById(id)!.hidden);

describe('the switch between the views of the explorer', () => {
  it('offers the views the report holds, its use cases shown', () => {
    switchOf(shipping);

    expect([buttons(), shownSections()]).toEqual([['actions on', 'scenario', 'systems', 'apis', 'events', 'incomplete'], ['exploreActions']]);
  });

  it('offers the failures once a scenario failed', () => {
    const [failedKey] = Object.keys(shipping.execution.byScenario);
    const failed = { ...shipping, execution: { ...shipping.execution, byScenario: { ...shipping.execution.byScenario, [failedKey!]: { ...shipping.execution.byScenario[failedKey!], status: 'failed' } } } };
    switchOf(failed);

    expect(buttons()).toContain('failures');
  });

  it('offers no systems on a front', () => {
    switchOf(storefront);

    expect(buttons()).not.toContain('systems');
  });

  it('shows the view clicked and its part alone, as a new entry of the history', async () => {
    switchOf(shipping);

    document.querySelector<HTMLElement>('#exploreSwitch [data-view="events"]')!.click();
    await settle();

    expect([explorer.state().explore, buttons().find((button) => button.endsWith(' on')), shownSections(), recorded]).toEqual([
      'events',
      'events on',
      ['exploreEvents'],
      [true],
    ]);
  });

  it('follows the view the explorer is asked for elsewhere', async () => {
    switchOf(shipping);

    explorer.explore('scenario');
    await settle();

    expect([buttons().find((button) => button.endsWith(' on')), shownSections()]).toEqual(['scenario on', ['exploreScenario']]);
  });

  it('says each view in the reader’s language', () => {
    switchOf(shipping);

    expect(Array.from(document.querySelectorAll('#exploreSwitch button span')).map((span) => span.textContent)).toEqual(
      VIEWS.map((view) => translate(`explore.view.${view}` as never)),
    );
  });
});

const DELIVERED = 'shipping/delivery.feature:10|The carrier reports a parcel delivered';
const shownKey = () => (explorer.shown() as { key?: string } | undefined)?.key;

describe('the address of the explorer', () => {
  it('says the view of the explorer while its tab is shown, and the scenario shown in the scenario view', () => {
    switchOf(shipping);
    const hidden = describeExplorer!();
    document.getElementById('p-search')!.classList.add('active');
    explorer.explore('events');
    const events = describeExplorer!();
    explorer.explore('scenario');
    explorer.pick({ kind: 'pinned', scenario: shipping.scenarios.find((one: { key: string }) => one.key === DELIVERED), name: 'Report a parcel delivered' });

    expect([hidden, events, describeExplorer!()]).toEqual([
      {},
      { explore: 'events' },
      { explore: 'scenario', scenario: 'shipping/delivery.feature:10', view: 'box' },
    ]);
  });

  it('shows the view an address names, and the scenario it names in the scenario view', () => {
    switchOf(shipping);

    applyAddress({ explore: 'apis' });
    const apis = explorer.state().explore;
    applyAddress({ scenario: 'shipping/delivery.feature:10' });

    expect([apis, explorer.state().explore, shownKey()]).toEqual(['apis', 'scenario', DELIVERED]);
  });

  it('says what an address names that the report does not hold, and leaves the explorer to an address that names nothing of it', () => {
    switchOf(shipping);
    explorer.explore('events');

    applyAddress({ tab: 'rights' });
    const untouched = explorer.state().explore;
    applyAddress({ scenario: 'shipping/lost.feature:3' });

    expect([untouched, missed]).toEqual(['events', ['shipping/lost.feature:3']]);
  });

  it('says nothing and applies nothing on a front, whose facet says its own address', () => {
    switchOf(storefront);
    document.getElementById('p-search')!.classList.add('active');

    applyAddress({ explore: 'apis' });

    expect([describeExplorer!(), explorer.state().explore]).toEqual([{}, 'actions']);
  });
});

describe('a scenario opened in the explorer', () => {
  it('shows the scenario of a key in the scenario view, its tab clicked, as a new entry of the history', () => {
    switchOf(shipping);
    let clicked = 0;
    document.querySelector('.tab[data-panel="p-search"]')!.addEventListener('click', () => (clicked += 1));

    commands['openScenario']?.(DELIVERED);

    expect([clicked, explorer.state().explore, shownKey(), recorded.includes(true)]).toEqual([1, 'scenario', DELIVERED, true]);
  });

  it('shows the scenario as a way of doing or a stack ran it', () => {
    switchOf({ ...shipping, execution: { ...shipping.execution, matrix: { stacks: ['postgres', 'mysql'] } } });

    commands['openScenario']?.(DELIVERED, { way: 'by phone' });
    const viaWay = shownKey();
    commands['openScenario']?.(DELIVERED, { stack: 'mysql' });

    expect([viaWay, shownKey()]).toEqual([`${DELIVERED} · via by phone`, `${DELIVERED} · on mysql`]);
  });

  it('does nothing for a key the report does not hold', () => {
    switchOf(shipping);
    explorer.explore('events');

    commands['openScenario']?.('shipping/lost.feature:3|Lost');

    expect(explorer.state().explore).toBe('events');
  });
});

describe('the incomplete scenarios opened from elsewhere', () => {
  it('shows the incomplete view in the explorer, its tab clicked, filtered on the kind asked within its family, else on the scenarios out of coverage', () => {
    switchOf(shipping);
    let clicked = 0;
    document.querySelector('.tab[data-panel="p-search"]')!.addEventListener('click', () => (clicked += 1));
    const filtered: unknown[][] = [];
    commands['filterIncomplete'] = (...asked: unknown[]) => filtered.push(asked);

    commands['openIncomplete']?.('noUseCase');
    commands['openIncomplete']?.('missedOutage');
    commands['openIncomplete']?.();

    expect([clicked, explorer.state().explore, filtered, recorded.includes(true)]).toEqual([
      3,
      'incomplete',
      [
        ['outOfCoverage', 'noUseCase'],
        ['testGaps', 'missedOutage'],
        ['outOfCoverage', ''],
      ],
      true,
    ]);
  });
});
