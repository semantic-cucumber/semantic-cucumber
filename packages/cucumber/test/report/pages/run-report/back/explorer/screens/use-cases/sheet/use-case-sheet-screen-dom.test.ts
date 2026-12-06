// @vitest-environment happy-dom
import { CATALOGS, createTranslator } from '../../../../../../../../../src/i18n';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ReportModel } from '../../../../../../../../../src/model/judgements/project/model';
import type { PageCommands, ReportAddress } from '../../../../../../../../../src/report/shell/navigation/page-link';
import { pageContextOf } from '../../../../../../../../../src/report/shell/start/page-context';
import { takeOverScreens } from '../../../../../../../../../src/report/shell/start/take-over';
import { UseCaseSheetScreen } from '../../../../../../../../../src/report/pages/run-report/back/explorer/screens/use-cases/sheet/UseCaseSheetScreen';

const translate = createTranslator(CATALOGS.en, 'en');

const useCase = (name: string) => ({
  name,
  constant: name.replace(/ /g, '_').toUpperCase(),
  domain: 'ordering',
  rights: [],
  dependencies: [],
  effects: [],
  branches: [],
  cases: [],
});
const signIn = {
  ...useCase('Sign in'),
  branches: [{ actor: 'visitor', played: [{ feature: 'features/account/sign-in.feature', scenario: 'A visitor signs in', key: 'account/sign-in.feature:3|A visitor signs in' }] }],
  uiCases: [{ kind: 'nominal', expected: true, covered: true, written: true, proof: 'proven', scenarios: 1 }],
  openedPages: ['LoginPage'],
};
const model = {
  actions: [useCase('Place an order'), useCase('Cancel an order'), signIn],
  scenarios: [{ feature: 'features/account/sign-in.feature', scenario: 'A visitor signs in', key: 'account/sign-in.feature:3|A visitor signs in', actions: ['Sign in'] }],
  pages: [{ variable: 'LoginPage', route: '/login' }],
} as unknown as ReportModel;

interface Opened {
  readonly dialog: HTMLDialogElement & { shownView?: { name?: string } };
  readonly commands: PageCommands;
  readonly record: ReturnType<typeof vi.fn>;
  readonly miss: ReturnType<typeof vi.fn>;
  readonly described: () => ReportAddress;
  readonly apply: (address: ReportAddress) => void;
}

function openSheets(): Opened {
  document.body.innerHTML = '<dialog class="sheet" id="detail" data-screen="useCaseSheet" data-screen-model></dialog>';
  const commands: PageCommands = {};
  const record = vi.fn();
  const miss = vi.fn();
  let describer: () => ReportAddress = () => ({});
  let applier: (address: ReportAddress) => void = () => undefined;
  const navigation = {
    describe: (describe: () => ReportAddress) => (describer = describe),
    onApply: (apply: (address: ReportAddress) => void) => (applier = apply),
    record,
    miss,
  };
  takeOverScreens(
    { useCaseSheet: UseCaseSheetScreen as never },
    document,
    pageContextOf('en', translate as never, {}, undefined, { navigation, commands }),
    model,
  );
  return {
    dialog: document.getElementById('detail') as Opened['dialog'],
    commands,
    record,
    miss,
    described: () => describer(),
    apply: (address) => applier(address),
  };
}

const text = (selector: string) => document.querySelector(selector)?.textContent ?? null;
const closed = (dialog: HTMLDialogElement) => new Promise((done) => dialog.addEventListener('close', done, { once: true }));

afterEach(() => {
  document.body.innerHTML = '';
});

describe('the sheet of a use case in components', () => {
  it('draws the frame of the dialog with nothing open: a button to close it and an empty body', () => {
    const { dialog } = openSheets();

    expect(dialog.open).toBe(false);
    const close = document.getElementById('closeDetail')!;
    expect([close.getAttribute('rel'), close.getAttribute('aria-label'), close.getAttribute('data-i18n-aria-label')]).toEqual([
      'prev',
      'Close',
      'dialog.close',
    ]);
    expect(document.getElementById('detailBody')?.innerHTML).toBe('');
  });

  it('opens the sheet of the use case the page names by its command, and records its address', () => {
    const { dialog, commands, record, described } = openSheets();

    commands.openDetail?.('Cancel an order');

    expect(dialog.open).toBe(true);
    expect(text('#detailBody h3')).toBe('Cancel an order');
    expect(dialog.shownView?.name).toBe('Cancel an order');
    expect(described()).toEqual({ action: 'Cancel an order' });
    expect(record).toHaveBeenCalledWith(true);
  });

  it('opens nothing for a name no use case bears', () => {
    const { dialog, commands } = openSheets();

    commands.openDetail?.('Refund an order');

    expect(dialog.open).toBe(false);
  });

  it('forgets the address once closed, whatever closed it, and records it', async () => {
    const { dialog, commands, record, described } = openSheets();
    commands.openDetail?.('Place an order');
    record.mockClear();

    const done = closed(dialog);
    dialog.close();
    await done;

    expect(described()).toEqual({});
    expect(record).toHaveBeenCalledWith(true);
  });

  it('keeps the last sheet drawn once closed, as the page did', async () => {
    const { dialog, commands } = openSheets();
    commands.openDetail?.('Place an order');

    dialog.close();

    expect(text('#detailBody h3')).toBe('Place an order');
  });

  it('closes on its button, and on a click on its backdrop but not inside the sheet', () => {
    const { dialog, commands } = openSheets();
    commands.openDetail?.('Place an order');

    document.querySelector<HTMLElement>('#detailBody h3')!.click();
    expect(dialog.open).toBe(true);
    dialog.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(dialog.open).toBe(false);
    commands.openDetail?.('Place an order');
    document.getElementById('closeDetail')!.click();
    expect(dialog.open).toBe(false);
  });

  it('opens the sheet an address names, closes on an address naming none, and reports a name it does not know', () => {
    const { dialog, apply, miss } = openSheets();

    apply({ action: 'Place an order' });
    expect([dialog.open, text('#detailBody h3')]).toEqual([true, 'Place an order']);
    apply({ tab: 'explorer' });
    expect(dialog.open).toBe(false);
    apply({ action: 'Refund an order' });
    expect([dialog.open, miss.mock.calls]).toEqual([false, [['Refund an order']]]);
  });

  it('draws the sheet of a use case of the screen, and leads from it to a scenario among the front scenarios', () => {
    const { dialog, commands } = openSheets();
    const shown: string[] = [];
    commands.openFrontScenario = (key) => void shown.push(String(key));

    commands.openDetail?.('Sign in');
    document.querySelector<HTMLElement>('#detailBody .uc-played a')!.click();

    expect(text('#detailBody .sheet-meta')).toBe('Starts on /login');
    expect([dialog.open, shown]).toEqual([false, ['account/sign-in.feature:3|A visitor signs in']]);
  });
});
