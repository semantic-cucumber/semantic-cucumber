// @vitest-environment happy-dom
import { CATALOGS, createTranslator } from '../../../../../../../src/i18n';
import { render } from 'preact';
import { afterEach, describe, expect, it } from 'vitest';
import type { CheckResult } from '../../../../../../../src/model/check';
import { HolesBack } from '../../../../../../../src/report/pages/run-report/back/explorer/holes/HolesHeading';
import { HoleScenariosDialog, HolesList } from '../../../../../../../src/report/pages/run-report/back/explorer/holes/HolesScreens';
import { buildReportModel } from '../../../../../../../src/model/judgements/project/model';
import { NO_NAVIGATION, type PageCommands } from '../../../../../../../src/report/shell/navigation/page-link';
import { pageContextOf, type Translate } from '../../../../../../../src/report/shell/start/page-context';
import type { Screen } from '../../../../../../../src/report/shell/start/screen-root';
import { takeOverScreens } from '../../../../../../../src/report/shell/start/take-over';
import { scenarioKey } from '../../../../../../../src/vocabulary/scenario-identity';

// The holes of the use cases: the list of the effects no scenario checks, and the scenarios of a use case.
const translate = createTranslator(CATALOGS.en, 'en') as Translate;
const result = { models: [], actions: [], featureFiles: 1, stepFiles: 1 } as unknown as CheckResult;
const STARTS = 'A shipment starts when the button is pressed';
const scenarioOf = (name: string, line: number, effects: readonly unknown[] = []) => ({
  scenario: name,
  key: scenarioKey('features/shipping.feature', line, name),
  label: name,
  feature: 'features/shipping.feature',
  domain: 'shipping',
  line,
  actors: ['customer'],
  roles: [],
  actions: ['Start a shipment'],
  events: [],
  emittedEvents: [],
  outcomes: ['200'],
  inputs: [],
  effects,
  stateChanges: [],
  absences: [],
  semanticSteps: 1,
  steps: 1,
  gherkin: [{ text: 'a customer starts a shipment', role: 'action', semantic: true }],
});
const starts = scenarioOf(STARTS, 4);
const checks = scenarioOf('A shipment starts and its mail is checked', 9, [{ family: 'mail', system: 'mail:customer', label: 'confirmation' }]);
const sample = { system: 'db:shipping.shipment', change: { kind: 'entries', count: 1 }, samples: ['{"id":1}'] };
const withHole = {
  ...buildReportModel(result),
  scenarios: [starts, checks],
  scenariosWithOneAct: [starts, checks],
  execution: {
    summary: { passed: 2, failed: 0, pending: 0, skipped: 0, other: 0, total: 2, variants: 0, durationMs: 1 },
    byScenario: {
      [starts.key]: { status: 'passed', durationMs: 1, silentEffects: [sample] },
      [checks.key]: { status: 'failed', durationMs: 1 },
    },
  },
};
const withoutHole = { ...withHole, execution: { ...withHole.execution, byScenario: { [starts.key]: { status: 'passed', durationMs: 1 } } } };

let opened: unknown[] = [];
let commands: PageCommands = {};

afterEach(() => {
  for (const id of ['holesBody', 'ucHolesScnDlg']) render(null, document.getElementById(id)!);
  document.body.innerHTML = '';
});

function holesOf(model: unknown): { readonly list: HTMLElement; readonly dialog: HTMLDialogElement } {
  opened = [];
  document.body.innerHTML =
    '<dialog class="holes-overlay" id="holesOverlay"><div class="holes-ov-inner"><div class="holes-ov-bar" data-screen="holesBack" data-screen-model></div><div id="holesBody" data-screen="holes" data-screen-model></div></div><dialog class="sheet uc-dlg uc-dlg-wide" id="ucHolesScnDlg" data-screen="holeScenarios" data-screen-model></dialog></dialog>';
  commands = { showPayload: (payloads) => opened.push(payloads) };
  takeOverScreens(
    { holes: HolesList as Screen<never>, holeScenarios: HoleScenariosDialog as Screen<never>, holesBack: HolesBack as Screen<never> },
    document,
    pageContextOf('en', translate, {}, undefined, { navigation: NO_NAVIGATION, commands }),
    model,
  );
  return { list: document.getElementById('holesBody')!, dialog: document.getElementById('ucHolesScnDlg') as HTMLDialogElement };
}

const text = (element: Element | null | undefined) => (element?.textContent ?? '').replace(/\s+/g, ' ').trim();

describe('the holes of the use cases', () => {
  it('says that no hole was detected, and what a hole is, when it lists none', () => {
    const { list } = holesOf(withoutHole);

    expect(text(list)).toBe('No hole detected. A hole is an effect observed during a use case that none of its scenarios checks in full.');
  });

  it('names each use case with the count of its unchecked effects, and opens the payload of an effect', () => {
    const { list } = holesOf(withHole);

    (list.querySelector('.holes-list__gap') as HTMLElement).click();

    expect([text(list.querySelector('.holes-list__action')), text(list.querySelector('.holes-list__count')), text(list.querySelector('.holes-list__system'))]).toEqual([
      'Start a shipment',
      '1effect not checked',
      'db:shipping.shipment',
    ]);
    expect((opened[0] as { system: string }[])[0]?.system).toBe('db:shipping.shipment');
  });

  it("opens the use case's scenarios, the one producing the effect marked, each with what it checks and its status", () => {
    const { list, dialog } = holesOf(withHole);

    (list.querySelector('.holes-list__go') as HTMLElement).click();
    const cards = Array.from(dialog.querySelectorAll('.hole-scenarios__card'));

    expect([dialog.open, text(dialog.querySelector('#ucHolesScnTitle'))]).toEqual([true, 'Start a shipment']);
    expect(
      cards.map((card) => [
        card.classList.contains('hole-scenarios__card--producing'),
        text(card.querySelector('.hole-scenarios__no-effect')),
        card.querySelectorAll('.hole-scenarios__effect').length,
        text(card.querySelector('.uc-status')),
      ]),
    ).toEqual([
      [true, 'no side effect checked', 0, 'passed'],
      [false, '', 1, 'failed'],
    ]);
    expect(dialog.querySelectorAll('.hole-scenarios__card .gk-line').length).toBe(2);
    expect(cards.map((card) => card.querySelector('.uc-status')?.className)).toEqual(['uc-status st-pass', 'uc-status st-fail']);
  });

  it('closes the scenarios by their button and by their backdrop', () => {
    const { list, dialog } = holesOf(withHole);
    const go = list.querySelector('.holes-list__go') as HTMLElement;

    go.click();
    (dialog.querySelector('#ucHolesScnClose') as HTMLElement).click();
    const byButton = dialog.open;
    go.click();
    dialog.dispatchEvent(new MouseEvent('click', { bubbles: true }));

    expect([byButton, dialog.open]).toEqual([false, false]);
  });

  it('opens in its window on the command, and closes on its back button and on its backdrop', () => {
    holesOf(withHole);
    const overlay = document.getElementById('holesOverlay') as HTMLDialogElement;

    commands['openHoles']?.();
    const openedByCommand = overlay.open;
    document.getElementById('holesOverlayClose')!.click();
    const closedByButton = !overlay.open;
    commands['openHoles']?.();
    document.querySelector<HTMLElement>('.holes-ov-inner')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    const keptByInside = overlay.open;
    overlay.dispatchEvent(new MouseEvent('click', { bubbles: true }));

    expect([openedByCommand, closedByButton, keptByInside, overlay.open]).toEqual([true, true, true, false]);
  });
});
