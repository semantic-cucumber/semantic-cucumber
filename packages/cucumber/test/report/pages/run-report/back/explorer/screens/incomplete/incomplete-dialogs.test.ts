// @vitest-environment happy-dom
import { CATALOGS, createTranslator } from '../../../../../../../../src/i18n';
import { render } from 'preact';
import { afterEach, describe, expect, it } from 'vitest';
import { IncompleteBoxDialog, IncompleteExampleDialog } from '../../../../../../../../src/report/pages/run-report/back/explorer/screens/incomplete/IncompleteDialogs';
import type { PageCommands, PageNavigation, ReportAddress } from '../../../../../../../../src/report/shell/navigation/page-link';
import { pageContextOf, type Translate } from '../../../../../../../../src/report/shell/start/page-context';
import type { Screen } from '../../../../../../../../src/report/shell/start/screen-root';
import { takeOverScreens } from '../../../../../../../../src/report/shell/start/take-over';

// The two dialogs of the Incomplete view: the example of a problem, and the Box of a scenario over the list.
const translate = createTranslator(CATALOGS.en, 'en') as Translate;
const SCENARIO = {
  scenario: 'a customer places an order',
  label: 'a customer places an order',
  feature: 'ordering/place.feature',
  line: 7,
  key: 'ordering/place.feature:7|a customer places an order',
};
const KEY = SCENARIO.key;
const model = { scenarios: [SCENARIO] };

let commands: PageCommands = {};
let recorded: boolean[] = [];
let lent: { key: string; container: Element }[] = [];
let given: string[] = [];
let opened: string[] = [];
let described: (() => ReportAddress) | null = null;
let apply: ((address: ReportAddress) => void) | null = null;

afterEach(() => {
  for (const id of ['incExampleDlg', 'incBoxDlg']) render(null, document.getElementById(id)!);
  document.body.innerHTML = '';
});

function dialogs(): { readonly example: HTMLDialogElement; readonly box: HTMLDialogElement } {
  commands = {};
  recorded = [];
  lent = [];
  given = [];
  opened = [];
  document.body.innerHTML =
    '<dialog class="sheet uc-dlg inc-example-dlg" id="incExampleDlg" data-screen="incompleteExample" data-screen-model></dialog>' +
    '<dialog class="sheet uc-dlg inc-box-dlg" id="incBoxDlg" data-screen="incompleteBox" data-screen-model></dialog>';
  const navigation: PageNavigation = {
    describe: (describer) => (described = describer),
    onApply: (applier) => (apply = applier),
    record: (push) => recorded.push(push),
  };
  const actions = {
    showScenarioBoxIn: (key: string, container: Element) => {
      lent.push({ key, container });
      return () => given.push(key);
    },
    openScenarioByKey: (key: string) => opened.push(key),
  };
  takeOverScreens(
    { incompleteExample: IncompleteExampleDialog as Screen<never>, incompleteBox: IncompleteBoxDialog as Screen<never> },
    document,
    pageContextOf('en', translate, actions, undefined, { navigation, commands }),
    model,
  );
  return { example: document.getElementById('incExampleDlg') as HTMLDialogElement, box: document.getElementById('incBoxDlg') as HTMLDialogElement };
}

const text = (element: Element | null | undefined) => (element?.textContent ?? '').trim();

describe('the example of a problem', () => {
  it('shows the code that makes the problem, then the code that fixes it, and filters the list on it', () => {
    const { example } = dialogs();
    let filtered = 0;

    commands['showProblemExample']!('noUseCase', () => (filtered += 1));
    const shown = [
      example.open,
      text(example.querySelector('.tuto-tag.bad')),
      text(example.querySelector('.tuto-tag.ok')),
      (example.querySelector('#incExampleFilter') as HTMLElement).hidden,
    ];
    (example.querySelector('#incExampleFilter') as HTMLElement).click();

    expect(shown).toEqual([true, translate('incomplete.example.bad'), translate('incomplete.example.ok'), false]);
    expect([example.open, filtered]).toEqual([false, 1]);
  });

  it('explains the rule of the folders without offering to filter, and closes by its backdrop', () => {
    const { example } = dialogs();

    commands['showDomainRule']!();
    const shown = [text(example.querySelector('#incExampleTitle')), (example.querySelector('#incExampleFilter') as HTMLElement).hidden];
    example.dispatchEvent(new MouseEvent('click', { bubbles: true }));

    expect(shown).toEqual([translate('home.domainRule.title'), true]);
    expect(example.open).toBe(false);
  });
});

describe('the Box of a scenario over the Incomplete view', () => {
  it("borrows the explorer's Box into the dialog, names the scenario and where it is written, and records the address", () => {
    const { box } = dialogs();

    commands['openScenarioBox']!(KEY);

    expect([box.open, text(box.querySelector('#incBoxTitle')), text(box.querySelector('#incBoxWhere'))]).toEqual([
      true,
      'A customer places an order',
      'ordering/place.feature:7',
    ]);
    expect([lent.map((one) => [one.key, one.container.id]), recorded, described?.()]).toEqual([
      [[KEY, 'incBoxBody']],
      [true],
      { scenario: 'ordering/place.feature:7' },
    ]);
  });

  it('gives the Box back when closed, and records it', () => {
    const { box } = dialogs();

    commands['openScenarioBox']!(KEY);
    (box.querySelector('#incBoxClose') as HTMLElement).click();

    expect([box.open, given, recorded, described?.()]).toEqual([false, [KEY], [true, false], {}]);
  });

  it('opens the scenario in the explorer from its button, the dialog closed', () => {
    const { box } = dialogs();

    commands['openScenarioBox']!(KEY);
    (box.querySelector('#incBoxPage') as HTMLElement).click();

    expect([box.open, opened]).toEqual([false, [KEY]]);
  });

  it('stays closed when the address names the scenario in another view of the explorer', () => {
    const { box } = dialogs();

    apply?.({ explore: 'scenario', scenario: 'ordering/place.feature:7' });

    expect([box.open, lent]).toEqual([false, []]);
  });

  it('opens and closes as the address names the scenario in the Incomplete view', () => {
    const { box } = dialogs();

    apply?.({ explore: 'incomplete', scenario: 'ordering/place.feature:7' });
    const named = box.open;
    apply?.({ explore: 'incomplete' });

    expect([named, box.open, given]).toEqual([true, false, [KEY]]);
  });
});
