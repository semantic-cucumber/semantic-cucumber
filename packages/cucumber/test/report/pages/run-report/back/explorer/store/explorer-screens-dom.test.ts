// @vitest-environment happy-dom
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CATALOGS, createTranslator } from '../../../../../../../src/i18n';
import { afterEach, describe, expect, it } from 'vitest';
import { ScenarioPickersScreen } from '../../../../../../../src/report/pages/run-report/back/explorer/screens/scenario/pickers/ScenarioPickersScreen';
import { ScenarioTreeFiltersScreen, ScenarioTreeScreen } from '../../../../../../../src/report/pages/run-report/back/explorer/screens/scenario/tree/ScenarioTreeScreen';
import { startExplorerOf } from '../../../../../../../src/report/pages/run-report/back/explorer/page-link/lent-explorer';
import { NO_NAVIGATION } from '../../../../../../../src/report/shell/navigation/page-link';
import { pageContextOf } from '../../../../../../../src/report/shell/start/page-context';
import { takeOverScreens } from '../../../../../../../src/report/shell/start/take-over';

const here = path.dirname(fileURLToPath(import.meta.url));
const shipping = JSON.parse(fs.readFileSync(path.join(here, '../../../../..', 'screen-guards/models/demo-shop-shipping.model.json'), 'utf8'));
const translate = createTranslator(CATALOGS.en, 'en');

const DELIVERED = 'shipping/delivery.feature:10|The carrier reports a parcel delivered';

function openExplorer() {
  document.body.innerHTML = `<div id="exploreScenario"><div id="scnTreeFiltersRow" data-screen="scenarioTreeFilters" data-screen-model></div><aside class="scn-tree-panel" id="scnTreePanel" data-screen="scenarioTree" data-screen-model></aside>
    <div class="uc-pick" data-screen="scenarioPickers" data-screen-model hidden></div></div><p id="elsewhere"></p>`;
  const explorer = startExplorerOf(shipping, []);
  const drawn: string[] = [];
  explorer.subscribe((state) => {
    if (state.shown > drawn.length) drawn.push(explorer.shown()?.key ?? '');
  });
  const recorded: boolean[] = [];
  takeOverScreens(
    { scenarioTree: ScenarioTreeScreen as never, scenarioTreeFilters: ScenarioTreeFiltersScreen as never, scenarioPickers: ScenarioPickersScreen as never },
    document,
    pageContextOf('en', translate as never, {}, undefined, {
      navigation: { ...NO_NAVIGATION, record: (push: boolean) => recorded.push(push) },
      commands: {},
      explorer,
    }),
    shipping,
  );
  return { explorer, drawn, recorded };
}

const text = (selector: string) => document.querySelector(selector)?.textContent?.replace(/\s+/gu, ' ').trim();
const click = (selector: string) => document.querySelector<HTMLElement>(selector)!.dispatchEvent(new MouseEvent('click', { bubbles: true }));

afterEach(() => {
  document.body.innerHTML = '';
});

describe('the tree of the explorer, following its store', () => {
  it('unfolds down to the scenario the explorer follows, and marks it', () => {
    const { explorer } = openExplorer();

    explorer.followInTree(DELIVERED);

    expect([
      document.querySelector('.tree-d')?.getAttribute('aria-expanded'),
      document.querySelector('.tree-u[aria-expanded="true"] .tree-label')?.textContent,
      decodeURIComponent(document.querySelector<HTMLElement>('.tree-scn[aria-current="true"]')?.dataset.key ?? ''),
    ]).toEqual(['true', 'Report a parcel delivered', DELIVERED]);
  });

  it('opens a domain on a click, showing its use cases', () => {
    openExplorer();

    click('.tree-d');

    expect([document.querySelector('.tree-d')?.getAttribute('aria-expanded'), document.querySelectorAll('.tree-u').length]).toEqual(['true', 5]);
  });

  it('keeps only what matches the text the reader types', () => {
    const { explorer } = openExplorer();
    const field = document.querySelector<HTMLInputElement>('#scnTreeFilter')!;

    field.value = 'nothing of the kind';
    field.dispatchEvent(new Event('input', { bubbles: true }));

    expect([explorer.state().tree.text, document.querySelectorAll('#scnTree .tree-d').length]).toEqual(['nothing of the kind', 0]);
  });

  it('keeps only the scenarios the actor chosen in the bar above the tree plays, every node left opened', () => {
    const { explorer } = openExplorer();
    const select = document.querySelector<HTMLSelectElement>('#scnTreeActor')!;

    select.value = 'carrier';
    select.dispatchEvent(new Event('change', { bubbles: true }));

    expect([explorer.state().tree.actor, document.querySelectorAll('#scnTree .tree-scn').length, document.querySelectorAll('#scnTree [aria-expanded="false"]').length]).toEqual([
      'carrier',
      2,
      0,
    ]);
  });

  it('pins the scenario a click picks under the use case it plays, has it drawn, and records the address', () => {
    const { explorer, drawn, recorded } = openExplorer();
    explorer.followInTree(DELIVERED);

    click('.tree-scn[aria-current="true"]');

    expect([explorer.state().source, drawn, recorded]).toEqual([
      { kind: 'pinned', scenario: shipping.scenarios.find((scenario: { key: string }) => scenario.key === DELIVERED), name: 'Report a parcel delivered' },
      [DELIVERED],
      [true],
    ]);
  });
});

describe('the pickers of the explorer, following its store', () => {
  it('say the first action of the first domain, and its first scenario', () => {
    openExplorer();

    expect([text('#ucActionLabel'), text('#ucScenarioLabel')]).toEqual(['Hand a parcel over to the carrier', 'HTTP The warehouse hands a parcel over']);
  });

  it('keep the scenarios an event triggers on the first event of the corpus, then have them drawn', () => {
    const { drawn, recorded } = openExplorer();

    click('#scnKindSeg button[data-k="event"]');

    expect([text('#ucActionLabel'), text('#ucScenarioLabel'), drawn, recorded]).toEqual([
      'OrderConfirmed',
      'OrderConfirmed A confirmed order gets a shipment to prepare',
      ['shipping/prepare-shipment.feature:9|A confirmed order gets a shipment to prepare'],
      [true],
    ]);
  });

  it('open their source menu on its button and pick the source clicked, closing it', () => {
    const { explorer } = openExplorer();

    click('#ucActionBtn');
    const opened = document.querySelector<HTMLElement>('#ucActionMenu')!.hidden;
    click('#ucActionMenu [data-ev="OrderCancelled"]');

    expect([opened, explorer.state().source, document.querySelector<HTMLElement>('#ucActionMenu')!.hidden]).toEqual([
      false,
      { kind: 'event', id: 'OrderCancelled' },
      true,
    ]);
  });

  it('choose the scenario clicked in their scenario menu', () => {
    const { explorer } = openExplorer();

    click('#ucScenarioBtn');
    click('#ucScenarioMenu .uc-opt-scn[data-i="1"]');

    expect([explorer.state().chosen, text('#ucScenarioLabel')]).toEqual([1, 'HTTP A customer cannot hand a parcel over']);
  });

  it("keep saying the explorer's own choice while a part borrowing its Box has the source lent", () => {
    const { explorer } = openExplorer();

    explorer.lend({
      kind: 'pinned',
      scenario: shipping.scenarios.find((scenario: { key: string }) => scenario.key === DELIVERED),
      name: 'Report a parcel delivered',
    });

    expect([text('#ucActionLabel'), text('#ucScenarioLabel')]).toEqual(['Hand a parcel over to the carrier', 'HTTP The warehouse hands a parcel over']);
  });

  it('close a menu open on a click elsewhere in the page', () => {
    openExplorer();

    click('#ucScenarioBtn');
    click('#elsewhere');

    expect(document.querySelector<HTMLElement>('#ucScenarioMenu')!.hidden).toBe(true);
  });
});
