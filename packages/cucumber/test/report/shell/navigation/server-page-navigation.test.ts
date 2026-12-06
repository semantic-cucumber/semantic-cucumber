// @vitest-environment happy-dom
import { CATALOGS, createTranslator } from '../../../../src/i18n';
import { afterEach, describe, expect, it } from 'vitest';
import { BRIDGE_NAME, type PageBridge } from '../../../../src/report/shell/navigation/page-bridge';
import { takeOverPage } from '../../../../src/report/shell/start/page-entry';
import type { ReportAddress } from '../../../../src/report/shell/navigation/page-link';
import { addressOfHash, hashOfAddress, lendServerPageNavigation, serverPageNavigation } from '../../../../src/report/shell/navigation/server-page-navigation';

const settled = () => new Promise((done) => setTimeout(done));

afterEach(() => {
  history.replaceState(null, '', location.pathname);
});

describe('the address of a page of the server', () => {
  it('says what a page shows in its fragment, a part and what it shows of it', () => {
    expect([hashOfAddress({ history: 'cases' }), hashOfAddress({ history: '' }), hashOfAddress({}), hashOfAddress({ history: undefined })]).toEqual([
      '#history/cases',
      '#history',
      '',
      '',
    ]);
  });

  it('writes back exactly the fragment it read, a part followed by an empty slash not being that part', () => {
    expect(addressOfHash('#history/')).not.toEqual(addressOfHash('#history'));
    expect(['#history/', '#history', '#history/cases'].map((hash) => hashOfAddress(addressOfHash(hash)))).toEqual(['#history/', '#history', '#history/cases']);
  });

  it('reads back what it wrote, and nothing from an empty fragment', () => {
    expect([addressOfHash('#history/cases'), addressOfHash('#history'), addressOfHash(''), addressOfHash('#')]).toEqual([
      { history: 'cases' },
      { history: '' },
      {},
      {},
    ]);
  });
});

describe('the navigation of a page of the server', () => {
  it('applies the address the page opened on once started, not before', () => {
    history.replaceState(null, '', '#history/routes');
    const applied: ReportAddress[] = [];
    const navigation = serverPageNavigation(window);
    navigation.onApply((address) => applied.push(address));

    expect(applied).toEqual([]);
    navigation.start();
    expect(applied).toEqual([{ history: 'routes' }]);
  });

  it('applies an address reached afterwards: a link followed, Back', () => {
    const applied: ReportAddress[] = [];
    const navigation = serverPageNavigation(window);
    navigation.onApply((address) => applied.push(address));
    navigation.start();

    history.replaceState(null, '', '#history');
    window.dispatchEvent(new HashChangeEvent('hashchange'));
    history.replaceState(null, '', location.pathname);
    window.dispatchEvent(new HashChangeEvent('hashchange'));

    expect(applied).toEqual([{}, { history: '' }, {}]);
  });

  it('writes what its screens describe, a gesture as a new entry of the history, a correction in place', async () => {
    let shown: ReportAddress = {};
    const navigation = serverPageNavigation(window);
    navigation.describe(() => shown);
    navigation.start();
    const entries = history.length;

    shown = { history: 'cases' };
    navigation.record(true);
    await settled();
    expect([location.hash, history.length]).toEqual(['#history/cases', entries + 1]);

    shown = { history: 'routes' };
    navigation.record(false);
    await settled();
    expect([location.hash, history.length]).toEqual(['#history/routes', entries + 1]);

    shown = {};
    navigation.record(true);
    await settled();
    expect([location.href.endsWith('#'), location.hash, history.length]).toEqual([true, '', entries + 2]);
  });

  it('makes one entry of the several records of one gesture, and writes nothing before it starts', async () => {
    let shown: ReportAddress = { history: 'cases' };
    const navigation = serverPageNavigation(window);
    navigation.describe(() => shown);
    navigation.record(true);
    await settled();
    expect(location.hash).toBe('');

    navigation.start();
    const entries = history.length;
    shown = { history: 'routes' };
    navigation.record(true);
    navigation.record(false);
    await settled();
    expect([location.hash, history.length]).toEqual(['#history/routes', entries + 1]);
  });
});

describe('the navigation of a page of the server, when nothing is to write', () => {
  it('adds no entry when what the screens show is what the address already says', async () => {
    history.replaceState(null, '', '#history/cases');
    const navigation = serverPageNavigation(window);
    navigation.describe(() => ({ history: 'cases' }));
    navigation.start();
    const entries = history.length;

    navigation.record(true);
    await settled();

    expect(history.length).toBe(entries);
  });

  it('writes nothing of what a screen records while it applies an address: applying is not a gesture', async () => {
    history.replaceState(null, '', '#history/cases');
    let shown: ReportAddress = {};
    const navigation = serverPageNavigation(window);
    navigation.describe(() => shown);
    navigation.onApply(() => {
      shown = { history: 'routes' };
      navigation.record(true);
    });
    const entries = history.length;

    navigation.start();
    await settled();

    expect([location.hash, history.length]).toEqual(['#history/cases', entries]);
  });
});

describe('the navigation of a page of the server, a gesture then an address', () => {
  it('writes a gesture still to write before it applies an address reached meanwhile', () => {
    let shown: ReportAddress = {};
    const applied: ReportAddress[] = [];
    const navigation = serverPageNavigation(window);
    navigation.describe(() => shown);
    navigation.onApply((address) => applied.push(address));
    navigation.start();

    shown = { history: 'cases' };
    navigation.record(true);
    window.dispatchEvent(new HashChangeEvent('hashchange'));

    expect(applied.at(-1)).toEqual({ history: 'cases' });
  });
});

describe('a page of the server lent its navigation', () => {
  it('is lent one by the server pages’ script when the page lent none, and keeps one it lent', () => {
    const bare: { navigation?: unknown } = {};
    const own = { describe: () => undefined, onApply: () => undefined, record: () => undefined, start: () => undefined };
    const lent: { navigation?: unknown } = { navigation: own };

    lendServerPageNavigation(bare as never, window);
    lendServerPageNavigation(lent as never, window);

    expect(typeof (bare.navigation as { start?: unknown }).start).toBe('function');
    expect(lent.navigation).toBe(own);
  });
});

describe('a served report with a rail, which both scripts of the components take over', () => {
  it("keeps one navigation, the report's, started once: the server pages' script lends and starts none", () => {
    let started = 0;
    const reportNavigation = { describe: () => undefined, onApply: () => undefined, record: () => undefined, start: () => (started += 1) };
    const bridge: PageBridge = { locale: 'en', catalogs: CATALOGS, createTranslator: createTranslator as never, navigation: reportNavigation };
    (window as unknown as Record<string, unknown>)[BRIDGE_NAME] = bridge;
    const listened: string[] = [];
    const listen = window.addEventListener.bind(window);
    window.addEventListener = ((name: string, ...rest: unknown[]) => {
      listened.push(name);
      return (listen as (...args: unknown[]) => void)(name, ...rest);
    }) as typeof window.addEventListener;

    takeOverPage({});
    lendServerPageNavigation(bridge, window);
    takeOverPage({});
    window.addEventListener = listen;
    delete (window as unknown as Record<string, unknown>)[BRIDGE_NAME];

    expect([bridge.navigation, started, listened.filter((name) => name === 'hashchange' || name === 'popstate')]).toEqual([reportNavigation, 1, []]);
  });
});
