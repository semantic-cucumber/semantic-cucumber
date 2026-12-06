// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CATALOGS, createTranslator } from '../../../../../../src/i18n';
import type { ReportModel } from '../../../../../../src/model/judgements/project/model';
import { NO_NAVIGATION } from '../../../../../../src/report/shell/navigation/page-link';
import { pageContextOf } from '../../../../../../src/report/shell/start/page-context';
import { takeOverScreens } from '../../../../../../src/report/shell/start/take-over';
import { FrontUseCasesScreen } from '../../../../../../src/report/pages/run-report/front/use-cases/FrontUseCasesScreen';

const translate = createTranslator(CATALOGS.en, 'en');

const useCase = (name: string, domain: string) => ({
  name,
  constant: name.replace(/ /g, ''),
  domain,
  rights: [{ actor: 'customer', grant: 'allowed' }],
  dependencies: [],
  effects: [],
  branches: [],
  cases: [],
  uiCases: [],
});

const storefront = {
  actions: [useCase('Place the order in the cart', 'orders'), useCase('Cancel an order', 'orders'), useCase('Add a product to the cart', 'cart')],
  scenarios: [],
  actorKinds: { customer: 'human' },
} as unknown as ReportModel;

function openUseCases(model: ReportModel): ReturnType<typeof vi.fn> {
  const openDetail = vi.fn();
  document.body.innerHTML = '<section id="p-front-uc" data-screen="frontUseCases" data-screen-model></section>';
  takeOverScreens({ frontUseCases: FrontUseCasesScreen as never }, document, pageContextOf('en', translate as never, {}, undefined, { navigation: NO_NAVIGATION, commands: { openDetail } }), model);
  return openDetail;
}

const all = (selector: string) => Array.from(document.querySelectorAll<HTMLElement>(selector));
const cards = () => all('.act-card').map((card) => decodeURIComponent(card.dataset.name ?? ''));

afterEach(() => {
  document.body.innerHTML = '';
});

describe('the use cases of a front', () => {
  it('shows each use case as a card, grouped by domain', () => {
    openUseCases(storefront);

    expect(all('.catalog-domain h2').map((title) => title.textContent)).toEqual(['Cart', 'Orders']);
    expect(cards()).toEqual(['Add a product to the cart', 'Place the order in the cart', 'Cancel an order']);
    expect(document.querySelector('#p-front-uc .view-filter span')?.innerHTML).toBe('<b>3</b> use cases');
  });

  it('keeps the use cases whose name holds the text typed', () => {
    openUseCases(storefront);
    const field = document.querySelector<HTMLInputElement>('#fuText')!;

    field.value = 'order';
    field.dispatchEvent(new Event('input', { bubbles: true }));

    expect(cards()).toEqual(['Place the order in the cart', 'Cancel an order']);
  });

  it('opens the sheet of the use case clicked', () => {
    const openDetail = openUseCases(storefront);

    all('.act-card')[0]!.click();

    expect(openDetail).toHaveBeenCalledWith('Add a product to the cart');
  });

  it('says no use case is declared rather than an empty list', () => {
    openUseCases({ ...storefront, actions: [] } as ReportModel);

    expect(document.querySelector('#p-front-uc .muted')?.textContent).toBe('No use case declared.');
    expect(cards()).toEqual([]);
  });
});
