// @vitest-environment happy-dom
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { startExplorerOf, type ExplorerScenario, type LentExplorer } from '../../../../../../../src/report/pages/run-report/back/explorer/page-link/lent-explorer';
import { startFrontDetail, type FrontDetail } from '../../../../../../../src/report/pages/run-report/back/explorer/page-link/front-detail';
import type { PageCommands } from '../../../../../../../src/report/shell/navigation/page-link';

const here = path.dirname(fileURLToPath(import.meta.url));
const storefront = JSON.parse(fs.readFileSync(path.join(here, '../../../../..', 'screen-guards/models/demo-shop-storefront.model.json'), 'utf8'));
const FIRST = storefront.scenarios[0].key as string;
const CART = 'access/session-state.feature:10|A signed-in customer opens their cart';

const PAGE = `<div id="exploreScenario"><div id="fsHead"></div><div class="uc-viewswitch"><div id="ucViewSwitch"></div></div><div id="usecaseBox"></div><section id="ucScript"></section><dialog id="ucWarnDlg"></dialog></div>
<div id="fsDetail"></div><div id="sheet"></div><button class="tab" data-panel="p-front-scn"></button><dialog id="pageSheet"></dialog><dialog id="feDlg"></dialog>`;

let explorer: LentExplorer<ExplorerScenario>;
let detail: FrontDetail;
let recorded: boolean[] = [];
let shownBeside: unknown[] = [];
let opened: unknown[][] = [];

afterEach(() => {
  document.body.innerHTML = '';
});

function frontOf(): void {
  document.body.innerHTML = PAGE;
  recorded = [];
  shownBeside = [];
  opened = [];
  explorer = startExplorerOf(storefront, []);
  const commands: PageCommands = {
    frontScenarioShown: (scenario) => shownBeside.push((scenario as { key?: string } | undefined)?.key),
    openFrontScenario: (...asked) => opened.push(asked),
  };
  detail = startFrontDetail(document, explorer, storefront, commands, { record: (push) => recorded.push(push) });
}

const childIds = (id: string) => Array.from(document.getElementById(id)!.children).map((child) => child.id || child.className);
const shownKey = () => (explorer.shown() as { key?: string } | undefined)?.key;

describe("the detail of a front's scenario", () => {
  it('opens on the replay, a front being first what the user saw', () => {
    frontOf();

    expect(explorer.state().viewMode).toBe('replay');
  });

  it('shows the scenario chosen beside the list, its head, switch, Box, script and warnings moved there', () => {
    frontOf();

    detail.showScenario(FIRST, '', true);

    expect([childIds('fsDetail'), shownKey(), explorer.state().lent, shownBeside, recorded, detail.currentScenario()]).toEqual([
      ['fsHead', 'uc-viewswitch', 'usecaseBox', 'ucScript', 'ucWarnDlg'],
      FIRST,
      true,
      [FIRST],
      [true],
      FIRST,
    ]);
  });

  it('shows the scenario as the way chosen ran it, as written for a way it lacks, and nothing when none is chosen', () => {
    frontOf();

    detail.showScenario(CART, 'the Cart tab', false);
    const viaWay = shownKey();
    detail.showScenario(CART, 'by phone', false);
    const asWritten = shownKey();
    detail.showScenario(null, '', false);

    expect([viaWay, asWritten, shownKey(), explorer.scenarios(), recorded]).toEqual([`${CART} · via the Cart tab`, CART, undefined, [], []]);
  });

  it('shows the scenario again through another way, where it is shown, the address kept in place', () => {
    frontOf();
    detail.showScenario(CART, '', false);

    detail.showScenarioWay('the Cart tab');

    expect([shownKey(), childIds('fsDetail')[0], recorded]).toEqual([`${CART} · via the Cart tab`, 'fsHead', [false]]);
  });

  it('lends the detail to a sheet, then brings it back beside the list as it was', () => {
    frontOf();
    detail.showScenario(FIRST, '', false);

    const giveBack = detail.lendScenario(document.getElementById('sheet')!, CART)!;
    const lent = [childIds('sheet').length, shownKey()];
    giveBack();

    expect([lent, childIds('fsDetail').length, shownKey()]).toEqual([[5, CART], 5, FIRST]);
  });

  it('lends nothing for a scenario the report does not hold', () => {
    frontOf();

    expect(detail.lendScenario(document.getElementById('sheet')!, 'lost.feature:1|Lost')).toBeNull();
  });

  it("opens a capture's scenario on its replay at the frame of the capture, the sheets that showed it closed", () => {
    frontOf();
    let clicked = 0;
    document.querySelector('.tab[data-panel="p-front-scn"]')!.addEventListener('click', () => (clicked += 1));
    (document.getElementById('pageSheet') as HTMLDialogElement).showModal();

    detail.openCaptureReplay(CART, 3);

    expect([explorer.state().replayFrom, (document.getElementById('pageSheet') as HTMLDialogElement).open, opened, clicked, recorded]).toEqual([
      { scenario: CART, frame: 3 },
      false,
      [[CART, '']],
      1,
      [true],
    ]);
  });
});
