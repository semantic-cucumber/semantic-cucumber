// @vitest-environment happy-dom
import { CATALOGS, createTranslator } from '../../../../src/i18n';
import { h } from 'preact';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BRIDGE_NAME, type PageBridge } from '../../../../src/report/shell/navigation/page-bridge';
import { takeOverPage } from '../../../../src/report/shell/start/page-entry';
import { useAddress, useCommand, type ReportAddress } from '../../../../src/report/shell/navigation/page-link';

function Addressed() {
  useAddress(
    () => ({ view: 'addressed' }),
    () => undefined,
  );
  return h('p', null, 'addressed');
}

afterEach(() => {
  vi.restoreAllMocks();
  delete (window as unknown as Record<string, unknown>)[BRIDGE_NAME];
  document.body.innerHTML = '';
});

describe('the navigation of the page and its screens in components', () => {
  it('starts once every screen is taken over, so the first address reaches the screens too', () => {
    const describers: (() => ReportAddress)[] = [];
    let describedAtStart: ReportAddress[] = [];
    const bridge: PageBridge = {
      locale: 'en',
      catalogs: CATALOGS,
      createTranslator: createTranslator as never,
      navigation: {
        describe: (describer) => describers.push(describer),
        onApply: () => undefined,
        record: () => undefined,
        start: () => {
          describedAtStart = describers.map((describe) => describe());
        },
      },
    };
    (window as unknown as Record<string, unknown>)[BRIDGE_NAME] = bridge;
    document.body.innerHTML = '<section data-screen="addressed"></section><script type="application/json" id="addressedView">{}</script>';

    takeOverPage({ addressed: Addressed as never });

    expect(describedAtStart).toEqual([{ view: 'addressed' }]);
  });

  it('starts once though two scripts take over the page, the report served with the rail of the server pages', () => {
    let starts = 0;
    const bridge: PageBridge = {
      locale: 'en',
      catalogs: CATALOGS,
      createTranslator: createTranslator as never,
      navigation: { describe: () => undefined, onApply: () => undefined, record: () => undefined, start: () => (starts += 1) },
    };
    (window as unknown as Record<string, unknown>)[BRIDGE_NAME] = bridge;
    document.body.innerHTML = '<section data-screen="addressed"></section><script type="application/json" id="addressedView">{}</script>';

    takeOverPage({ addressed: Addressed as never });
    takeOverPage({});

    expect(starts).toBe(1);
  });

  it('starts though a screen fails, as the template went on past a block that failed', () => {
    const reported = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    let started = false;
    const bridge: PageBridge = {
      locale: 'en',
      catalogs: CATALOGS,
      createTranslator: createTranslator as never,
      navigation: { describe: () => undefined, onApply: () => undefined, record: () => undefined, start: () => (started = true) },
    };
    (window as unknown as Record<string, unknown>)[BRIDGE_NAME] = bridge;
    document.body.innerHTML = '<section data-screen="failing"></section><script type="application/json" id="failingView">{}</script>';
    const failure = new Error('a screen that cannot be said');
    const failing = () => {
      throw failure;
    };

    takeOverPage({ failing: failing as never });

    expect(started).toBe(true);
    expect(reported.mock.calls).toEqual([[failure]]);
  });

  it('reaches a command a screen lends on a page without navigation, as a page of the server', () => {
    const bridge: PageBridge = { locale: 'en', catalogs: CATALOGS, createTranslator: createTranslator as never };
    (window as unknown as Record<string, unknown>)[BRIDGE_NAME] = bridge;
    document.body.innerHTML = '<section data-screen="lending"></section><script type="application/json" id="lendingView">{}</script>';
    let called = false;
    function Lending() {
      useCommand('wave', () => (called = true));
      return h('p', null, 'lending');
    }

    takeOverPage({ lending: Lending as never });
    bridge.commands!.wave!();

    expect(called).toBe(true);
  });
});

describe('a screen fed by the model of the page', () => {
  it('is given the model the page lends, read once by the page', () => {
    const model = { scenarios: 3 };
    const bridge: PageBridge = { locale: 'en', catalogs: CATALOGS, createTranslator: createTranslator as never, model };
    (window as unknown as Record<string, unknown>)[BRIDGE_NAME] = bridge;
    document.body.innerHTML = '<section data-screen="fed" data-screen-model></section>';
    let given: unknown;
    function Fed({ view }: { readonly view: unknown }) {
      given = view;
      return h('p', null, 'fed');
    }

    takeOverPage({ fed: Fed as never });

    expect(given).toBe(model);
  });
});
