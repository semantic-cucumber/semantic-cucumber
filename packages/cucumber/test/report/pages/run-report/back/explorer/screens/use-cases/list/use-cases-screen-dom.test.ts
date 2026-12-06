// @vitest-environment happy-dom
import { CATALOGS, createTranslator } from '../../../../../../../../../src/i18n';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ReportModel } from '../../../../../../../../../src/model/judgements/project/model';
import { NO_NAVIGATION } from '../../../../../../../../../src/report/shell/navigation/page-link';
import { pageContextOf } from '../../../../../../../../../src/report/shell/start/page-context';
import { takeOverScreens } from '../../../../../../../../../src/report/shell/start/take-over';
import { UseCasesScreen } from '../../../../../../../../../src/report/pages/run-report/back/explorer/screens/use-cases/list/UseCasesScreen';

const translate = createTranslator(CATALOGS.en, 'en');

const useCase = (name: string, domain: string, actor: string, effects: readonly { family: string; system: string; label: string }[]) => ({
  name,
  constant: name.replace(/ /g, '_').toUpperCase(),
  domain,
  rights: [{ actor, granted: true }],
  dependencies: [],
  effects,
  branches: [],
});

const model = {
  actions: [
    useCase('Place an order', 'ordering', 'alice', [{ family: 'mail', system: 'mail:outbox', label: 'mail:outbox' }]),
    useCase('Cancel an order', 'ordering', 'carol', []),
    useCase('Ship a parcel', 'shipping', 'warehouse', [{ family: 'event', system: 'ParcelShipped', label: 'ParcelShipped' }]),
  ],
  scenarios: [],
  incompleteness: { counts: { noUseCase: 2 } },
  actorKinds: { alice: 'human', carol: 'human', warehouse: 'system' },
} as unknown as ReportModel;

interface Opened {
  readonly openDetail: ReturnType<typeof vi.fn>;
  readonly openIncomplete: ReturnType<typeof vi.fn>;
}

function openUseCases(): Opened {
  const opened = { openDetail: vi.fn(), openIncomplete: vi.fn() };
  document.body.innerHTML = '<div id="exploreActions" data-screen="useCases" data-screen-model></div><div id="elsewhere"></div>';
  const context = pageContextOf('en', translate as never, { openIncomplete: opened.openIncomplete }, undefined, { navigation: NO_NAVIGATION, commands: { openDetail: opened.openDetail } });
  takeOverScreens({ useCases: UseCasesScreen as never }, document, context, model);
  return opened;
}

const element = (selector: string) => document.querySelector<HTMLElement>(selector)!;
const all = (selector: string) => Array.from(document.querySelectorAll<HTMLElement>(selector));
const cards = () => all('.act-card').map((card) => decodeURIComponent(card.dataset.name ?? ''));
const tick = (selector: string) => {
  const box = element(selector) as HTMLInputElement;
  box.checked = !box.checked;
  box.dispatchEvent(new Event('change', { bubbles: true }));
};
const menusOpen = () => ['fActorMenu', 'fApiMenu', 'fDomMenu'].filter((id) => !element(`#${id}`).hidden);

afterEach(() => {
  document.body.innerHTML = '';
});

describe('the menus of the use cases screen in components', () => {
  it('opens one menu at a time, and closes it on its button again', () => {
    openUseCases();

    element('#fActorBtn').click();
    element('#fApiBtn').click();
    expect(menusOpen()).toEqual(['fApiMenu']);
    element('#fApiBtn').click();
    expect(menusOpen()).toEqual([]);
  });

  it('closes a menu on a click outside its picker, not on a click inside it', () => {
    openUseCases();
    element('#fActorBtn').click();

    element('#fActorMenu').click();
    expect(menusOpen()).toEqual(['fActorMenu']);
    element('#elsewhere').click();
    expect(menusOpen()).toEqual([]);
  });

  it('keeps the value chosen in a single facet and closes its menu', () => {
    openUseCases();
    element('#fDomBtn').click();

    all('#fDomMenu .uc-opt')
      .find((option) => option.dataset.v === 'shipping')!
      .click();

    expect(cards()).toEqual(['Ship a parcel']);
    expect(menusOpen()).toEqual([]);
  });
});

describe('the filters of the use cases screen', () => {
  it('keeps the use cases an actor chosen plays, and every one once unchosen', () => {
    openUseCases();

    tick('#fActorMenu input[data-act="alice"]');
    expect(cards()).toEqual(['Place an order']);
    tick('#fActorMenu input[data-act="alice"]');
    expect(cards()).toHaveLength(3);
  });

  it('half-checks a group partly chosen, and chooses its every actor when its box is ticked', () => {
    openUseCases();

    tick('#fActorMenu input[data-act="alice"]');
    expect((element('#fActorMenu input[data-grp="human"]') as HTMLInputElement).indeterminate).toBe(true);
    tick('#fActorMenu input[data-grp="human"]');
    expect(cards().sort()).toEqual(['Cancel an order', 'Place an order']);
  });

  it('reads the text and the boxes whichever of them changed, as the page did', () => {
    openUseCases();

    (element('#fText') as HTMLInputElement).value = 'order';
    tick('#fMail');

    expect(cards()).toEqual(['Place an order']);
  });

  it('says so when no use case matches', () => {
    openUseCases();

    (element('#fText') as HTMLInputElement).value = 'nothing like it';
    element('#fText').dispatchEvent(new Event('input'));

    expect(element('#searchResults .muted').textContent).toBe(translate('explore.noAction'));
  });
});

describe('the cards and the count of the use cases screen', () => {
  it('opens the sheet of a use case on a click, on Enter and on Space, not on another key', () => {
    const { openDetail } = openUseCases();
    const card = all('.act-card')[0]!;

    card.click();
    for (const key of ['Enter', ' ', 'a']) card.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));

    expect(openDetail.mock.calls).toHaveLength(3);
  });

  it('leads from the count to the scenarios no use case names', () => {
    const { openIncomplete } = openUseCases();

    element('#searchCount .no-use-case').click();

    expect(openIncomplete).toHaveBeenCalledWith('noUseCase');
  });

  it('leaves on its container the screen it shows, for the guard to read', () => {
    openUseCases();
    tick('#fKafka');

    expect((element('#exploreActions') as HTMLElement & { shownView?: { groups: unknown[] } }).shownView?.groups).toHaveLength(1);
  });
});
