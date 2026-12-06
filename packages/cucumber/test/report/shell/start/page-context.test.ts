import { CATALOGS, createTranslator } from '../../../../src/i18n';
import { describe, expect, it } from 'vitest';
import { wordsFromBridge } from '../../../../src/report/shell/navigation/page-bridge';
import { pageContextOf, translatorOf } from '../../../../src/report/shell/start/page-context';

const said = (locale: 'en' | 'fr') => translatorOf(createTranslator(CATALOGS[locale], locale) as never, locale);

describe('a text of a view, as a component says it', () => {
  it('says a catalog key in the reader language, with its parameters', () => {
    expect(said('en')({ key: 'apis.contextOne', params: { name: 'Orders' } })).toBe('Context: <b>Orders</b>');
  });

  it('keeps a count as a number, so that a plural wording agrees with it', () => {
    expect(said('fr')({ key: 'common.scenarios', params: { count: 1 } })).toBe('1 scénario');
    expect(said('fr')({ key: 'common.scenarios', params: { count: 3 } })).toBe('3 scénarios');
  });

  it('says a parameter that is itself a text of the view', () => {
    expect(
      said('en')({
        key: 'apis.contextOne',
        params: { name: { key: 'common.scenarios', params: { count: 2 } } },
      }),
    ).toBe('Context: <b>2 scenarios</b>');
  });

  it('says a list with the separator its language writes for it', () => {
    expect(said('en')({ list: [{ key: 'common.scenarios', params: { count: 2 } }, 'Orders', 7], as: 'dots' })).toBe('2 scenarios · Orders · 7');
    expect(said('fr')({ list: ['GET /orders', 'POST /orders'], as: 'comma' })).toBe('GET /orders, POST /orders');
    expect(said('en')({ list: ['One.', 'Two.'], as: 'sentences' })).toBe('One. Two.');
  });

  it('ends a list as its language does', () => {
    expect(said('en')({ list: ['orders', 'catalog', 'shipping'], as: 'and' })).toBe('orders, catalog, and shipping');
    expect(said('fr')({ list: ['orders', 'catalog', 'shipping'], as: 'and' })).toBe('orders, catalog et shipping');
  });

  it('says a list given as a parameter of a text', () => {
    expect(said('en')({ key: 'events.receiver.trial', params: { name: 'Pay', trial: { list: ['a', 'b'], as: 'comma' } } })).toBe('Pay — a, b');
  });

  it('says data as it is', () => {
    expect(said('en')('Orders')).toBe('Orders');
    expect(said('en')(42)).toBe('42');
  });
});

describe('the context a page gives its components', () => {
  it('carry the reader locale, the translator and what the page lends', () => {
    const openHoles = (): void => undefined;
    const context = pageContextOf('fr', createTranslator(CATALOGS.fr, 'fr') as never, { openHoles });

    expect(context.locale).toBe('fr');
    expect(context.translateKey('common.scenarios', { count: 2 })).toBe('2 scénarios');
    expect(context.actions.openHoles).toBe(openHoles);
  });

  it('lend nothing by default, as in a page no server serves', () => {
    expect(pageContextOf('en', createTranslator(CATALOGS.en, 'en') as never).actions).toEqual({});
  });

  it('know where the page is shown: by default nowhere a server writes', () => {
    expect(pageContextOf('en', createTranslator(CATALOGS.en, 'en') as never).place).toEqual({ tagsAddress: null, served: false, site: false, file: false });
    const served = { tagsAddress: '/tags', served: true, site: false, file: false };
    expect(pageContextOf('en', createTranslator(CATALOGS.en, 'en') as never, {}, served).place).toEqual(served);
  });
});

describe('the context of a page taken over by the browser', () => {
  it('are read from what the page lends: its catalogs, its translator, its locale and its actions', () => {
    const openHoles = (): void => undefined;
    const context = wordsFromBridge({
      locale: 'fr',
      catalogs: CATALOGS,
      createTranslator: createTranslator as never,
      actions: { openHoles },
    });

    expect(context.locale).toBe('fr');
    expect(context.translateKey('common.scenarios', { count: 1 })).toBe('1 scénario');
    expect(context.actions.openHoles).toBe(openHoles);
  });

  it('know where the page is shown as the page that lends them does, so that Node and the browser render alike', () => {
    const lent = { locale: 'en', catalogs: CATALOGS, createTranslator: createTranslator as never };

    const site = { tagsAddress: null, served: false, site: true, file: false };
    expect(wordsFromBridge({ ...lent, place: site }).place).toEqual(site);
    expect(wordsFromBridge(lent).place).toEqual({ tagsAddress: null, served: false, site: false, file: false });
  });
});
