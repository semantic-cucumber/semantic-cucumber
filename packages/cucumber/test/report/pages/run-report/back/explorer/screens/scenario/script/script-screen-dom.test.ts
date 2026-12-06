// @vitest-environment happy-dom
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CATALOGS, createTranslator } from '../../../../../../../../../src/i18n';
import { afterEach, describe, expect, it } from 'vitest';
import { startExplorerOf } from '../../../../../../../../../src/report/pages/run-report/back/explorer/page-link/lent-explorer';
import { NO_NAVIGATION, type PageCommands } from '../../../../../../../../../src/report/shell/navigation/page-link';
import { pageContextOf } from '../../../../../../../../../src/report/shell/start/page-context';
import { takeOverScreens } from '../../../../../../../../../src/report/shell/start/take-over';
import { ScriptScreen } from '../../../../../../../../../src/report/pages/run-report/back/explorer/screens/scenario/script/ScriptScreen';
import { WarningsDialog } from '../../../../../../../../../src/report/pages/run-report/back/explorer/screens/scenario/script/WarningsDialog';

const here = path.dirname(fileURLToPath(import.meta.url));
const model = JSON.parse(fs.readFileSync(path.join(here, '../../../../../../..', 'screen-guards/models/demo-shop-orders.model.json'), 'utf8'));
const translate = createTranslator(CATALOGS.en, 'en');

type Viewed = HTMLElement & { shownView?: { lines?: unknown[] } };

function openPage() {
  document.body.innerHTML = `<div id="exploreScenario"><section class="uc-script" id="ucScript" data-screen="script" data-screen-model hidden></section>
    <div id="usecaseBox"><div class="uc-card" data-system="db:orders"></div><div id="ucCore"></div></div></div>
    <dialog class="sheet uc-dlg" id="ucWarnDlg" data-screen="warnings" data-screen-model></dialog>`;
  const commands: PageCommands = {};
  const explorer = startExplorerOf(model, []);
  takeOverScreens(
    { script: ScriptScreen as never, warnings: WarningsDialog as never },
    document,
    pageContextOf('en', translate as never, {}, undefined, { navigation: NO_NAVIGATION, commands, explorer }),
    model,
  );
  const show = (scenario: (typeof model.scenarios)[number]) => explorer.pick({ kind: 'pinned', scenario, name: scenario.actions[0] });
  return { commands, explorer, show };
}

const element = <Shown extends HTMLElement = HTMLElement>(selector: string) => document.querySelector<Shown>(selector);

afterEach(() => {
  document.body.innerHTML = '';
});

describe('the script of the scenario the explorer shows', () => {
  it('draws the steps of the scenario the explorer shows, under its heading, every step a line', () => {
    const { show } = openPage();
    const scenario = model.scenarios[1];

    show(scenario);

    expect(element('#ucScript h2.scn-section-h')?.textContent).toBe(translate('explore.scenario.asWritten'));
    expect(document.querySelectorAll('#ucScript .gk-line')).toHaveLength(scenario.gherkin.length);
    expect(element<Viewed>('#ucScript')?.shownView?.lines).toHaveLength(scenario.gherkin.length);
  });

  it('draws another scenario anew', () => {
    const { show } = openPage();

    show(model.scenarios[0]);
    show(model.scenarios[1]);

    expect(document.querySelectorAll('#ucScript .gk-line')).toHaveLength(model.scenarios[1].gherkin.length);
  });

  it('keeps the last scenario drawn in the Box view while another view is shown', () => {
    const { show, explorer } = openPage();
    show(model.scenarios[1]);
    explorer.view('sequence');

    show(model.scenarios[0]);

    expect(document.querySelectorAll('#ucScript .gk-line')).toHaveLength(model.scenarios[1].gherkin.length);
  });

  it('shows itself with the Box, hidden under another view and while no scenario is shown', () => {
    const { show, explorer } = openPage();
    const hidden = () => element('#ucScript')!.hidden;

    show(model.scenarios[0]);
    const withTheBox = hidden();
    explorer.view('sequence');
    const underTheSequence = hidden();
    explorer.view('box');
    explorer.pick({ kind: 'event', id: 'nothing.happened' });

    expect([withTheBox, underTheSequence, hidden()]).toEqual([false, true, true]);
  });

  it('lights the tiles of the Box a step touches, and the step from its tile, laid again as the Box redraws', () => {
    const { show, commands } = openPage();
    show(model.scenarios[0]);
    const line = element('#ucScript .gk-line[data-systems]')!;
    const tile = element('#usecaseBox .uc-card')!;
    tile.dataset.system = JSON.parse(decodeURIComponent(line.dataset.systems!))[0];

    commands.linkScript?.();
    line.dispatchEvent(new MouseEvent('mouseenter'));
    const lit = [line.classList.contains('gk-linked'), line.classList.contains('lit'), tile.classList.contains('lit')];
    tile.dispatchEvent(new MouseEvent('mouseleave'));

    expect(lit).toEqual([true, true, true]);
    expect([line.classList.contains('lit'), tile.classList.contains('lit')]).toEqual([false, false]);
  });

  it('lights the core of the Box from the step that performs the use case', () => {
    const { show } = openPage();

    show(model.scenarios[0]);
    element('#ucScript .gk-line[data-core]')!.dispatchEvent(new MouseEvent('mouseenter'));

    expect(element('#ucCore')?.classList.contains('lit')).toBe(true);
  });

  it('forgets the links it laid once hidden under another view', () => {
    const { show, explorer } = openPage();
    show(model.scenarios[0]);
    const action = element('#ucScript .gk-line[data-core]')!;

    explorer.view('sequence');
    action.dispatchEvent(new MouseEvent('mouseenter'));

    expect([action.classList.contains('gk-linked'), element('#ucCore')?.classList.contains('lit')]).toEqual([false, false]);
  });

  it('lays no link while hidden, the Box drawn for another view', () => {
    const { show, commands, explorer } = openPage();
    explorer.view('sequence');
    show(model.scenarios[0]);

    commands.linkScript?.();

    expect(document.querySelectorAll('#ucScript .gk-linked')).toHaveLength(0);
  });
});

describe('the warnings of a weak step', () => {
  it('lists each warning, and the example that carries its own markup', () => {
    const { commands } = openPage();
    const dialog = element('#ucWarnDlg') as HTMLDialogElement & { shownView?: unknown };
    const warnings = { items: [{ kind: 'sem' as const, message: { key: 'gherkin.towardCore' as const } }], example: { key: 'gherkin.noStep' } };

    commands.showWarnings?.(warnings);

    expect(dialog.open).toBe(true);
    expect(element('#ucWarnDlg h4.uc-dlg-h')?.textContent).toBe(translate('explore.semanticProblem'));
    expect(Array.from(document.querySelectorAll('#ucWarnBody .uc-warn-item')).map((item) => item.textContent)).toEqual([`⚠${translate('gherkin.towardCore')}`]);
    expect(element('#ucWarnBody')?.dataset.shown).toBe('example');
    expect(dialog.shownView).toEqual(warnings);
  });

  it('marks no example when the warnings have none, and closes on its button and its backdrop', () => {
    const { commands } = openPage();
    const dialog = element('#ucWarnDlg') as HTMLDialogElement;

    commands.showWarnings?.({ items: [{ kind: 'sem' as const, message: { key: 'gherkin.towardCore' as const } }], example: null });
    expect(element('#ucWarnBody')?.hasAttribute('data-shown')).toBe(false);
    element('#ucWarnClose')!.click();
    expect(dialog.open).toBe(false);
    commands.showWarnings?.({ items: [], example: null });
    dialog.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(dialog.open).toBe(false);
  });
});
