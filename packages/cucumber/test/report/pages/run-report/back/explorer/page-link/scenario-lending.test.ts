// @vitest-environment happy-dom
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { startExplorerOf } from '../../../../../../../src/report/pages/run-report/back/explorer/page-link/lent-explorer';
import { lendScenarioBox } from '../../../../../../../src/report/pages/run-report/back/explorer/page-link/scenario-lending';

const here = path.dirname(fileURLToPath(import.meta.url));
const shipping = JSON.parse(fs.readFileSync(path.join(here, '../../../../..', 'screen-guards/models/demo-shop-shipping.model.json'), 'utf8'));
const DELIVERED = 'shipping/delivery.feature:10|The carrier reports a parcel delivered';

const EXPLORER_DETAIL = `<div id="exploreScenario"><div class="uc-viewswitch"><div id="ucViewSwitch"></div></div><div id="ucStacks"></div><div id="ucWays"></div><div id="boxFit"></div><div id="usecaseBox"></div><section id="ucScript"></section><dialog id="ucWarnDlg"></dialog></div><div id="sheet"></div>`;

afterEach(() => {
  document.body.innerHTML = '';
});

const childIds = (element: Element) => Array.from(element.children).map((child) => child.id || child.className);

describe("a scenario's Box lent to a part of the page", () => {
  it('moves the switch, the bars, the Box and the script into the part, the explorer showing the scenario lent', () => {
    document.body.innerHTML = EXPLORER_DETAIL;
    const explorer = startExplorerOf(shipping, []);

    lendScenarioBox(document, explorer, shipping, DELIVERED, document.getElementById('sheet')!);

    expect([childIds(document.getElementById('sheet')!), (explorer.shown() as { key: string }).key, explorer.state().lent]).toEqual([
      ['uc-viewswitch', 'ucStacks', 'ucWays', 'usecaseBox', 'ucScript'],
      DELIVERED,
      true,
    ]);
  });

  // The Box's frame never moves: given back before the warnings' dialog, the rest lands after it (O109, kept as it was).
  it("gives everything back before the warnings' dialog, the explorer back on its own choice", () => {
    document.body.innerHTML = EXPLORER_DETAIL;
    const explorer = startExplorerOf(shipping, []);
    const own = explorer.shown();

    lendScenarioBox(document, explorer, shipping, DELIVERED, document.getElementById('sheet')!)();

    expect([childIds(document.getElementById('exploreScenario')!), explorer.shown(), explorer.state().lent]).toEqual([
      ['boxFit', 'uc-viewswitch', 'ucStacks', 'ucWays', 'usecaseBox', 'ucScript', 'ucWarnDlg'],
      own,
      false,
    ]);
  });

  it('lends nothing for a scenario the report does not hold', () => {
    document.body.innerHTML = EXPLORER_DETAIL;
    const explorer = startExplorerOf(shipping, []);

    const giveBack = lendScenarioBox(document, explorer, shipping, 'shipping/lost.feature:1|Lost', document.getElementById('sheet')!);
    giveBack();

    expect([document.getElementById('sheet')!.children.length, explorer.state().lent]).toEqual([0, false]);
  });
});
