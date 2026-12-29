import { Window } from '../../../page-window';
import { describe, expect, it } from 'vitest';
import type { CheckResult } from '../../../../../src/model/check';
import type { ScenarioRun } from '../../../../../src/model/facts/run/execution';
import { buildReportModel } from '../../../../../src/model/judgements/project/model';
import type { EventCaseKind } from '../../../../../src/model/events/event-kind';
import { renderFromModel } from '../../../../../src/report/pages/run-report/document/render-report';
import { scenarioKey } from '../../../../../src/vocabulary/scenario-identity';

const scenario = {
  feature: 'test/integration/features/order/read.feature',
  scenario: 'A customer reads an order',
  line: 3,
  key: scenarioKey('test/integration/features/order/read.feature', 3, 'A customer reads an order'),
  actors: ['customer'],
  actions: ['Read an order'],
  outcomes: ['200'],
  entities: [],
  actorSettings: [],
  resourceScope: [],
  resourceScopeExplicit: false,
  writes: [],
  dependencies: [],
  steps: 2,
  semanticSteps: 1,
};

const result = {
  models: [scenario],
  actions: [{ name: 'readOrder', description: 'Read an order', routes: [{ method: 'GET', path: '/v1/order/:id' }], domain: 'order' }],
  featureFiles: 1,
  stepFiles: 1,
} as unknown as CheckResult;

const http = { routes: [{ method: 'GET', path: '/v1/order/:id', tag: 'order' }, { method: 'GET', path: '/v1/checkout', tag: 'checkout' }, { method: 'DELETE', path: '/v1/reviews/:id', tag: 'reviews' }] };

const run: ScenarioRun = {
  feature: scenario.feature,
  scenario: scenario.scenario,
  line: scenario.line,
  status: 'passed',
  durationMs: 1,
  // The scenario reads its order, and a step not migrated yet calls the checkout: called, not tested.
  sutCalls: [{ method: 'GET', path: '/v1/order/o1' }, { method: 'GET', path: '/v1/checkout' }],
};

/** The page as a browser runs it: what its scripts throw, and the home it draws. */
async function home(runs?: readonly ScenarioRun[]): Promise<{ errors: string[]; text: string; routesCard: { unit?: string; note?: string } }> {
  const window = new Window({ url: 'http://localhost/' });
  const errors: string[] = [];
  window.addEventListener('error', (event) => errors.push(String((event as unknown as { error?: Error }).error ?? event)));
  window.document.write(renderFromModel(buildReportModel(result, { http: http as never, runs })));
  await window.happyDOM.waitUntilComplete();
  const text = window.document.querySelector('#homeCta')?.textContent ?? '';
  const section = window.document.querySelector('#homeUncovered')?.textContent ?? '';
  const card = Array.from(window.document.querySelectorAll('#homeCta .home-cta-card')).find((each) => each.querySelector('.home-cta-verb')?.textContent === 'Attach the missing routes');
  const routesCard = { unit: `${card?.querySelector('.home-cta-n')?.textContent} ${card?.querySelector('.home-cta-u')?.textContent}`, note: card?.querySelector('.home-cta-note')?.textContent };
  await window.happyDOM.close();
  return { errors, text: `${text} ${section}`, routesCard };
}

// An analysis-only branch referred to a variable of another scope, and the whole home stayed blank.
describe('the summary page', () => {
  it('draws its home without a run, counting the routes no action attaches, and how to know which the tests call', async () => {
    const { errors, text, routesCard } = await home();

    expect(errors).toEqual([]);
    expect(text).not.toContain('routes of 3 attached to a use case');
    expect(routesCard).toEqual({ unit: '2 routes not attached to a use case', note: 'Run the tests: the routes your tests already call will be marked “called”, and they are the first to declare in a use case.' });
  });

  it('draws its home with a run, counting the routes no action attaches', async () => {
    const { errors, text } = await home([run]);

    expect(errors).toEqual([]);
    expect(text).toContain('not attached to a use case');
  });
});

/** The home's elements, for what its text alone does not say. */
async function homeDocument(
  checked: CheckResult,
  runs?: readonly ScenarioRun[],
  locale: 'en' | 'fr' = 'en',
  routes: typeof http = http,
): Promise<{ document: Document; window: Window; close: () => Promise<void> }> {
  const window = new Window({ url: 'http://localhost/' });
  window.document.write(renderFromModel(buildReportModel(checked, { http: routes as never, runs }), { locale }));
  await window.happyDOM.waitUntilComplete();
  return { document: window.document as unknown as Document, window, close: () => window.happyDOM.close() };
}

// A click records the address in a microtask: closing before it would run the page on a torn-down document.
async function closeOnceSettled(window: Window): Promise<void> {
  await new Promise((settled) => setTimeout(settled));
  await window.happyDOM.close();
}

// The card of the use cases that test only the nominal case, told by its title: its link is shared with another card.
const SHALLOW_EN = 'Deepen the edge cases';
const SHALLOW_FR = 'Approfondir les cas limites';

describe('the summary page in the editorial style', () => {
  it('counts the unattached routes of each API tag, split between those a run called and those it never did', async () => {
    const { document, close } = await homeDocument(result, [run]);
    const splits = Array.from(document.querySelectorAll('#homeUncovered .home-uncov-split')).map((element) => element.textContent);
    const totals = Array.from(document.querySelectorAll('#homeUncovered .home-uncov-n')).map((element) => element.textContent);
    await close();

    expect(splits).toEqual(['1 called · 0 never called', '0 called · 1 never called']);
    expect(totals).toEqual(['1', '1']);
  });

  it('says each count of routes in the singular or the plural it takes, in French', async () => {
    const { document, close } = await homeDocument(result, [run], 'fr');
    const splits = Array.from(document.querySelectorAll('#homeUncovered .home-uncov-split')).map((element) => element.textContent);
    await close();

    expect(splits).toEqual(['1 appelée · 0 jamais appelée', '0 appelée · 1 jamais appelée']);
  });

  it('hides the groups of routes past the fourth until asked, the button counting the groups and routes it adds (d11, d31)', async () => {
    const tags = ['carts', 'checkout', 'invoices', 'reviews', 'wishlists'];
    const routes = { routes: [{ method: 'GET', path: '/v1/order/:id', tag: 'order' }, ...tags.map((tag) => ({ method: 'GET', path: `/v1/${tag}`, tag })), { method: 'GET', path: '/v1/health' }] };
    const { document, window, close } = await homeDocument(result, [run], 'en', routes as typeof http);
    const shown = () => Array.from(document.querySelectorAll('#homeUncovered .home-routes-tag')).map((row) => window.getComputedStyle(row as never).display !== 'none');
    const button = document.getElementById('homeUncovMore') as HTMLButtonElement;
    const before = shown();
    const label = button.textContent;
    button.click();
    const after = shown();
    await close();

    expect(before).toEqual([true, true, true, true, false, false]);
    expect(label).toBe('See 2 more groups · 2 routes →');
    expect(after).toEqual([true, true, true, true, true, true]);
  });

  it('says in the singular the one group of one route it adds, in English and in French (d31)', async () => {
    const tags = ['carts', 'checkout', 'invoices', 'reviews'];
    const routes = { routes: [{ method: 'GET', path: '/v1/order/:id', tag: 'order' }, ...tags.map((tag) => ({ method: 'GET', path: `/v1/${tag}`, tag })), { method: 'GET', path: '/v1/health' }] };
    const label = async (locale: 'en' | 'fr') => {
      const { document, close } = await homeDocument(result, [run], locale, routes as typeof http);
      const said = document.getElementById('homeUncovMore')?.textContent;
      await close();
      return said;
    };

    expect(await label('en')).toBe('See 1 more group · 1 route →');
    expect(await label('fr')).toBe('Voir 1 groupe de plus · 1 route →');
  });

  it('draws a dash for a domain no API tag is associated with, and suggests the tags its use cases call', async () => {
    const feature = 'test/integration/features/billing/read.feature';
    const billing = {
      ...result,
      models: [{ ...scenario, feature, key: scenarioKey(feature, 3, scenario.scenario) }],
      actions: [{ name: 'readOrder', description: 'Read an order', routes: [{ method: 'GET', path: '/v1/order/:id' }], domain: 'billing' }],
    } as unknown as CheckResult;
    const { document, close } = await homeDocument(billing);
    const route = document.querySelector('#homeDomains .home-dom-route');
    const text = route?.textContent;
    const title = route?.querySelector('[title]')?.getAttribute('title');
    await close();

    expect(text).toBe('-');
    expect(title).toBe('No API tag is associated with this domain. Its use cases call routes tagged: order. Declare it in semantic-cucumber.json: "domainTags": { "billing": ["order"] }');
  });

  // The expected cases left untested come before the routes, whatever each counts.
  it('lays each card in their written order, under the number of them', async () => {
    const { document, close } = await homeDocument(result, [run]);
    const verbs = Array.from(document.querySelectorAll('#homeCta .home-cta-card')).map((card) => card.querySelector('.home-cta-verb')?.textContent);
    const count = document.querySelector('#homeCta .home-cta-count')?.textContent;
    await close();

    expect(verbs).toEqual(['Cover the expected cases', 'Attach the missing routes', 'Deepen the edge cases']);
    expect(count).toBe('3');
  });

  it('opens on the expected cases left untested the sheet that names, by use case, the cases without a scenario', async () => {
    const { document, window } = await homeDocument(result, [run]);
    const card = Array.from(document.querySelectorAll('#homeCta .home-cta-card')).find((element) => element.textContent?.includes('Cover the expected cases')) as HTMLElement | undefined;

    card?.click();
    await window.happyDOM.waitUntilComplete();
    const sheet = document.getElementById('guidanceDlg') as HTMLDialogElement | null;

    expect([sheet?.open, sheet?.querySelector('.uc-dlg-h')?.textContent, card?.classList.contains('active')]).toEqual([true, 'Cover the expected cases', true]);
    await closeOnceSettled(window);
  });

  // The units were written in the plural only, « 1 use cases test only the nominal case ».
  it('says the unit of a card in the singular for one, in English and in French', async () => {
    const shallowUnit = async (locale: 'en' | 'fr') => {
      const window = new Window({ url: 'http://localhost/' });
      window.document.write(renderFromModel(buildReportModel(result, { http: http as never, runs: [run] }), { locale }));
      await window.happyDOM.waitUntilComplete();
      const card = Array.from(window.document.querySelectorAll('#homeCta .home-cta-card')).find((element) => element.querySelector('.home-cta-verb')?.textContent === (locale === 'en' ? SHALLOW_EN : SHALLOW_FR));
      const said = `${card?.querySelector('.home-cta-n')?.textContent} ${card?.querySelector('.home-cta-u')?.textContent}`;
      await window.happyDOM.close();
      return said;
    };

    expect(await shallowUnit('en')).toBe('1 use case tests only the nominal case'); // readOrder, tested on its 200 only
    expect(await shallowUnit('fr')).toBe('1 use case ne teste que le nominal');
  });

  it('says in its details how many of the scenarios that play a use case test the nominal case, in English and in French (d22)', async () => {
    const nominalLine = async (locale: 'en' | 'fr', models: unknown[] = [scenario]) => {
      const window = new Window({ url: 'http://localhost/' });
      window.document.write(renderFromModel(buildReportModel({ ...result, models } as never, { http: http as never }), { locale }));
      await window.happyDOM.waitUntilComplete();
      const line = Array.from(window.document.querySelectorAll('#hhMore .hh-m')).map((element) => `${element.querySelector('.hh-m-n')?.firstChild?.textContent} ${element.querySelector('.hh-m-l')?.textContent}`).find((said) => said.includes('nominal'));
      await window.happyDOM.close();
      return line;
    };

    expect(await nominalLine('en')).toBe('1/1 use case scenario tests the nominal case (100%)');
    expect(await nominalLine('fr')).toBe("1/1 scénario d'un use case teste le cas nominal (100 %)");
    const again = { ...scenario, scenario: 'A customer reads an order again', line: 7, key: scenarioKey(scenario.feature, 7, 'A customer reads an order again') };
    expect(await nominalLine('fr', [scenario, again])).toBe("2/2 scénarios d'un use case testent le cas nominal (100 %)");
  });

  it('explains on its total which scenarios count, and how many have no use case to tie them to (d22)', async () => {
    const unattached = { ...scenario, scenario: 'A step not migrated yet calls the checkout', line: 9, key: scenarioKey(scenario.feature, 9, 'A step not migrated yet calls the checkout'), actions: [], outcomes: [] };
    const hintOf = async (models: unknown[], locale: 'en' | 'fr') => {
      const window = new Window({ url: 'http://localhost/' });
      window.document.write(renderFromModel(buildReportModel({ ...result, models } as never, { http: http as never }), { locale }));
      await window.happyDOM.waitUntilComplete();
      const hint = window.document.querySelector('#hhMore .hh-m-info')?.getAttribute('title');
      await window.happyDOM.close();
      return hint;
    };

    expect(await hintOf([scenario, unattached], 'en')).toBe('1: the scenarios that can be tied to a declared use case. 1 scenario plays no use case through a semantic step.');
    expect(await hintOf([scenario, unattached], 'fr')).toBe("1 : les scénarios que l'on peut rattacher à un use case déclaré. 1 scénario ne joue aucun use case par un step sémantique.");
    expect(await hintOf([scenario], 'fr')).toBe("1 : les scénarios que l'on peut rattacher à un use case déclaré.");
  });

  it('recounts by scenario the nominal share of a model frozen when it counted the cases of each trigger (d22)', async () => {
    const model = buildReportModel(result, { http: http as never, runs: [run] });
    const frozen = { ...model, synthesis: { ...model.synthesis, nominal: { ...model.synthesis.nominal, percent: 78, nominalScenarios: 7, totalScenarios: 9 } } };
    const window = new Window({ url: 'http://localhost/' });
    window.document.write(renderFromModel(frozen as never, { locale: 'en' }));
    await window.happyDOM.waitUntilComplete();
    const said = Array.from(window.document.querySelectorAll('#hhMore .hh-m .hh-m-n')).map((element) => element.firstChild?.textContent);
    await window.happyDOM.close();

    expect(said).toContain('1/1');
    expect(said).not.toContain('7/9');
  });

  it('still counts the use cases that test only the nominal case in a model frozen before that count was kept', async () => {
    const model = buildReportModel(result, { http: http as never, runs: [run] });
    const { onlyNominal: _kept, ...older } = model.synthesis;
    const window = new Window({ url: 'http://localhost/' });
    window.document.write(renderFromModel({ ...model, synthesis: { ...older, levels: [] } } as never, { locale: 'en' }));
    await window.happyDOM.waitUntilComplete();
    const card = Array.from(window.document.querySelectorAll('#homeCta .home-cta-card')).find((element) => element.querySelector('.home-cta-verb')?.textContent === SHALLOW_EN);
    const said = card?.querySelector('.home-cta-n')?.textContent;
    await window.happyDOM.close();

    expect(said).toBe('1 use case'); // readOrder, tested on its 200 only
  });

  it('names the closing of an action sheet in the reader language, not in English', async () => {
    const window = new Window({ url: 'http://localhost/' });
    window.document.write(renderFromModel(buildReportModel(result), { locale: 'fr' }));
    await window.happyDOM.waitUntilComplete();
    const label = window.document.getElementById('closeDetail')?.getAttribute('aria-label');
    await window.happyDOM.close();

    expect(label).toBe('Fermer');
  });

  it('heads the domain table with its columns, a fully covered domain told by its fraction', async () => {
    const { document, close } = await homeDocument(result, [run]);
    const head = Array.from(document.querySelectorAll('#homeDomains .home-dom-head span')).map((element) => element.textContent);
    const route = document.querySelector('#homeDomains .home-dom-route .home-dom-full')?.textContent;
    await close();

    expect(head).toEqual(['Business domain', 'Cases', 'Routes covered', '']);
    expect(route).toBe('1 / 1');
  });

  it('draws a dash for the routes of a domain without inventory, saying they are not measured', async () => {
    const window = new Window({ url: 'http://localhost/' });
    window.document.write(renderFromModel(buildReportModel(result, { runs: [run] })));
    await window.happyDOM.waitUntilComplete();
    const route = window.document.querySelector('#homeDomains .home-dom[data-domain="order"] .home-dom-route');
    const shown = { text: route?.textContent, title: route?.querySelector('[title]')?.getAttribute('title') };
    await window.happyDOM.close();

    expect(shown).toEqual({ text: '—', title: 'Routes not measured: no inventory' });
  });

  it('draws a dash, not a full fraction, for a domain whose declared tag has no route, naming the tag', async () => {
    const misspelt = { ...http, domainTags: { order: ['orders'] } };
    const { document, close } = await homeDocument(result, [run], 'en', misspelt as typeof http);
    const route = document.querySelector('#homeDomains .home-dom[data-domain="order"] .home-dom-route');
    const shown = { text: route?.textContent, title: route?.querySelector('[title]')?.getAttribute('title'), full: route?.querySelector('.home-dom-full') !== null };
    await close();

    expect(shown).toEqual({ text: '—', title: 'The tag orders has no route in the inventory.', full: false });
  });

  it('answers first that no route is left unattached, then notes apart a key of domainTags that names no domain', async () => {
    const attached = { routes: [http.routes[0]], domainTags: { ordr: ['order'] } };
    const { document, close } = await homeDocument(result, [run], 'fr', attached as typeof http);
    const blocks = Array.from(document.querySelectorAll('#homeUncovered > *')).map((element) => element.className);
    const note = document.querySelector('#homeUncovered .home-routes-misnamed');
    const shown = { label: note?.querySelector('b')?.textContent, text: note?.textContent };
    await close();

    expect(blocks).toEqual(['uc-empty', 'home-routes-note home-routes-misnamed']);
    expect(shown.label).toBe('Note :');
    expect(shown.text?.startsWith('Note : La clé « ordr » de domainTags')).toBe(true);
  });

  it('notes a key of domainTags that names no domain after the routes left to attach, before why they matter', async () => {
    const misnamed = { ...http, domainTags: { ordr: ['order'] } };
    const { document, close } = await homeDocument(result, [run], 'en', misnamed as typeof http);
    const order = Array.from(document.querySelectorAll('#homeUncovered .home-routes > *')).map((element) => element.className.split(' ').pop());
    const label = document.querySelector('#homeUncovered .home-routes-misnamed b')?.textContent;
    await close();

    expect(order.indexOf('home-routes-misnamed')).toBeGreaterThan(order.lastIndexOf('home-routes-list'));
    expect(order.indexOf('home-routes-misnamed')).toBe(order.indexOf('home-routes-why') - 1);
    expect(label).toBe('Note:');
  });

  it('names the breadth covered routes, and tells under it an attached route whose scenario failed rather than listing it unattached', async () => {
    const { document, close } = await homeDocument(result, [{ ...run, status: 'failed' }]);
    const gauge = document.querySelector('#homeHeader .hh-stat[data-exp="routes"]');
    const shown = { label: gauge?.querySelector('.hh-label')?.textContent?.trim(), gap: gauge?.querySelector('.hh-note')?.textContent };
    const unattached = Array.from(document.querySelectorAll('#homeUncovered .home-uncov-route')).map((element) => element.textContent);
    await close();

    expect(shown).toEqual({ label: 'Covered routes', gap: '1 attached · 1 of them not covered (failed)' });
    expect(unattached.some((text) => text?.includes('/v1/order/:id'))).toBe(false);
  });

  it('says in French an attached route that was not played under the covered routes', async () => {
    const { document, close } = await homeDocument(result, [{ ...run, status: 'skipped' }], 'fr');
    const gauge = document.querySelector('#homeHeader .hh-stat[data-exp="routes"]');
    const shown = { label: gauge?.querySelector('.hh-label')?.textContent?.trim(), gap: gauge?.querySelector('.hh-note')?.textContent };
    await close();

    expect(shown).toEqual({ label: 'Routes couvertes', gap: '1 rattachée · dont 1 non couverte' });
  });

  it('sets the unattached routes beside the domains, their meaning folded', async () => {
    const { document, close } = await homeDocument(result, [run]);
    const columns = Array.from(document.querySelectorAll('#p-home .home-data > .home-sec')).map((element) => element.id);
    const why = document.querySelector('#homeUncovered details.home-routes-why');
    await close();

    expect(columns).toEqual(['homeUncoveredSec', 'homeBetterSec']);
    expect(why?.hasAttribute('open')).toBe(false);
  });
});

describe('a domain no use case serves yet', () => {
  it('has its row, without use case, with the routes of its tag', async () => {
    const feature = 'test/integration/features/reviews/close.feature';
    const withReviews = { ...result, models: [...result.models, { ...scenario, feature, actions: [], key: scenarioKey(feature, 3, scenario.scenario) }] } as unknown as CheckResult;
    const { document, close } = await homeDocument(withReviews);
    const row = document.querySelector('.home-dom[data-domain="reviews"]');
    const cells = { cases: row?.querySelector('.home-dom-depth')?.textContent, routes: row?.querySelector('.home-dom-route')?.textContent };
    await close();

    expect(cells).toEqual({ cases: 'No use case', routes: '0 / 1' });
  });
});

describe('a domain that declares no use case (d16)', () => {
  it('says where its scenarios are counted, how many play a raw request, then how to fill it', async () => {
    const feature = 'test/integration/features/orderHistory/history.feature';
    const playsOrder = { ...scenario, feature, scenario: 'A customer reads an order from the history', key: scenarioKey(feature, 3, 'A customer reads an order from the history') };
    const playsRaw = { ...scenario, feature, line: 9, scenario: 'A customer calls the checkout', key: scenarioKey(feature, 9, 'A customer calls the checkout'), actions: ['GET /v1/checkout'] };
    const { document, close } = await homeDocument({ ...result, models: [...result.models, playsOrder, playsRaw] } as unknown as CheckResult);

    (document.querySelector('.home-dom[data-domain="orderHistory"]') as HTMLElement | null)?.click();
    const box = document.querySelector('.home-dom[data-domain="orderHistory"]')?.nextElementSibling;
    const said = { text: box?.textContent, remedies: box?.querySelectorAll('br').length };
    await close();

    expect(said).toEqual({
      text:
        'No use case is declared in this domain. 1 of its scenarios (features/orderHistory/) plays use cases declared in semantics/domains/order/. 1 of its scenarios plays a request without a use case.'
        + '→ Move these use cases to semantics/domains/orderHistory/, or these scenarios to features/order/ if they belong to that domain. Learn more'
        + "→ Declare a use case with UseCases.create for each feature these requests test, then play it in the scenario's When. See an example",
      remedies: 2,
    });
  });
});

describe('the scenarios a domain without use case plays from elsewhere', () => {
  it('counts a scenario once, however many use cases of another domain it plays', async () => {
    const feature = 'test/integration/features/orderHistory/history.feature';
    const playsTwo = { ...scenario, feature, scenario: 'A customer reads then cancels', key: scenarioKey(feature, 3, 'A customer reads then cancels'), actions: ['Read an order', 'Cancel an order'] };
    const actions = [...result.actions, { name: 'cancelOrder', description: 'Cancel an order', routes: [{ method: 'DELETE', path: '/v1/order/:id' }], domain: 'order' }];
    const { document, close } = await homeDocument({ ...result, actions, models: [...result.models, playsTwo] } as unknown as CheckResult);

    (document.querySelector('.home-dom[data-domain="orderHistory"]') as HTMLElement | null)?.click();
    const text = document.querySelector('.home-dom[data-domain="orderHistory"]')?.nextElementSibling?.textContent ?? '';
    await close();

    expect(text).toContain('1 of its scenarios (features/orderHistory/) plays use cases declared in semantics/domains/order/.');
  });
});

describe('the example of a raw request, from a domain without use case (d16)', () => {
  it('opens the example of a scenario without use case, the generic phrase of a raw request among the code to fix', async () => {
    const feature = 'test/integration/features/orderHistory/history.feature';
    const playsRaw = { ...scenario, feature, line: 9, scenario: 'A customer calls the checkout', key: scenarioKey(feature, 9, 'A customer calls the checkout'), actions: ['GET /v1/checkout'] };
    const { document, close } = await homeDocument({ ...result, models: [...result.models, playsRaw] } as unknown as CheckResult);

    (document.querySelector('.home-dom[data-domain="orderHistory"]') as HTMLElement | null)?.click();
    (document.querySelector('.home-dom[data-domain="orderHistory"]')?.nextElementSibling?.querySelector('.dom-example') as HTMLElement | null)?.click();
    const dialog = document.querySelector('#incExampleDlg') as HTMLDialogElement | null;
    const opened = {
      open: dialog?.open,
      title: dialog?.querySelector('#incExampleTitle')?.textContent,
      filterHidden: (dialog?.querySelector('#incExampleFilter') as HTMLElement | null)?.hidden,
      genericPhrase: dialog?.querySelector('.tuto-code.bad')?.textContent?.includes("When.ActorPerforms('{actor} calls {verb} {action}'"),
    };
    await close();

    expect(opened).toEqual({ open: true, title: 'Without use case', filterHidden: true, genericPhrase: true });
  });
});

describe('how a domain is recognised, from a domain whose use cases are declared elsewhere (d16)', () => {
  it('explains the rule of the folders in the side panel, with a tree before and after', async () => {
    const feature = 'test/integration/features/orderHistory/history.feature';
    const playsOrder = { ...scenario, feature, scenario: 'A customer reads an order from the history', key: scenarioKey(feature, 3, 'A customer reads an order from the history') };
    const { document, close } = await homeDocument({ ...result, models: [...result.models, playsOrder] } as unknown as CheckResult);

    (document.querySelector('.home-dom[data-domain="orderHistory"]') as HTMLElement | null)?.click();
    const link = document.querySelector('.home-dom[data-domain="orderHistory"]')?.nextElementSibling?.querySelector('.dom-rule') as HTMLElement | null;
    const linkText = link?.textContent;
    const linkStyle = (() => { const style = (document.defaultView as unknown as Window).getComputedStyle(link as never); return { fontStyle: style.fontStyle, fontWeight: style.fontWeight, underline: style.textDecorationLine || style.textDecoration }; })();
    link?.click();
    const dialog = document.querySelector('#incExampleDlg') as HTMLDialogElement | null;
    const opened = {
      open: dialog?.open,
      title: dialog?.querySelector('#incExampleTitle')?.textContent,
      rule: dialog?.querySelector('#incExampleExplain')?.textContent?.includes('Give these two folders the same name'),
      after: dialog?.querySelector('.tuto-code.ok')?.textContent?.includes('tracking/use-cases.ts'),
      filterHidden: (dialog?.querySelector('#incExampleFilter') as HTMLElement | null)?.hidden,
    };
    await close();

    expect(linkText).toBe('Learn more');
    expect(linkStyle.fontStyle).toBe('normal');
    expect(linkStyle.fontWeight).toBe('600');
    expect(linkStyle.underline).toContain('underline');
    expect(opened).toEqual({ open: true, title: 'How a domain is recognised', rule: true, after: true, filterHidden: true });
  });
});

describe('the case matrix of a domain', () => {
  it('gives each trigger of a use case several endpoints serve its own row', async () => {
    const listing = {
      ...scenario,
      feature: 'test/integration/features/orders/list-orders.feature',
      scenario: 'A customer lists the orders',
      key: scenarioKey('test/integration/features/orders/list-orders.feature', 3, 'A customer lists the orders'),
      actions: ['List the orders'],
      triggerChoices: [{ action: 'List the orders', trigger: 'v2' }],
    };
    const checked = {
      models: [listing],
      actions: [
        {
          name: 'listOrders',
          description: 'List the orders',
          domain: 'orders',
          routes: [],
          triggers: [
            { name: 'v1', routes: [{ method: 'GET', path: '/v1/orders' }] },
            { name: 'v2', routes: [{ method: 'GET', path: '/v2/orders' }] },
          ],
        },
      ],
      featureFiles: 1,
      stepFiles: 1,
    } as unknown as CheckResult;
    const { document, close } = await homeDocument(checked);

    (document.querySelector('.home-dom[data-domain="orders"]') as HTMLElement | null)?.click();
    const rows = Array.from(document.querySelectorAll('.home-dom-matrix .hm-uc'), (cell) => cell.textContent);
    const nominal = Array.from(document.querySelectorAll('.home-dom-matrix tr'), (row) => row.querySelectorAll('td')[1]?.textContent).slice(1);
    await close();

    expect(rows).toEqual(['List the orders · v1', 'List the orders · v2']);
    expect(nominal).toEqual(['—', '✓']);
  });
});

describe('associating an API tag from a served page', () => {
  it('offers on a domain without a tag the tags no domain claims, those its use cases call first', async () => {
    const feature = 'test/integration/features/billing/read.feature';
    const billing = {
      ...result,
      models: [{ ...scenario, feature, key: scenarioKey(feature, 3, scenario.scenario) }],
      actions: [{ name: 'readOrder', description: 'Read an order', routes: [{ method: 'GET', path: '/v1/order/:id' }], domain: 'billing' }],
    } as unknown as CheckResult;
    const window = new Window({ url: 'http://localhost/' });
    const page = renderFromModel(buildReportModel(billing, { http: http as never }), { domainTagsAddress: '/__semantic-cucumber/domain-tags/back' });
    window.document.write(page.replace('<head>', '<head><meta name="semantic-cucumber" content="served">'));
    await window.happyDOM.waitUntilComplete();
    const options = Array.from(window.document.querySelectorAll('#homeDomains .home-dom-tag option')).map((option) => option.textContent);
    await window.happyDOM.close();

    expect(options).toEqual(['Associate a tag…', 'order', 'checkout', 'reviews']);
  });

  it('offers the choice in place of the dash, its title telling why the domain has none', async () => {
    const route = await servedRouteCell(billingResult());

    expect(route.text).toBe('Associate a tag…ordercheckoutreviews');
    expect(route.titles).toEqual([expect.stringMatching(/^No API tag is associated with this domain\./u)]);
  });

  it('leaves the routes of the transverse use cases blank: they are no domain to associate a tag with', async () => {
    const transverse = { ...result, actions: [{ name: 'readOrder', description: 'Read an order', routes: [{ method: 'GET', path: '/v1/order/:id' }] }] } as unknown as CheckResult;

    expect(await servedRouteCell(transverse)).toEqual({ text: '', titles: [] });
  });

  it('names the row of the transverse use cases, rather than a dash', async () => {
    const transverse = { ...result, actions: [{ name: 'readOrder', description: 'Read an order', routes: [{ method: 'GET', path: '/v1/order/:id' }] }] } as unknown as CheckResult;
    const { document, close } = await homeDocument(transverse);
    const name = document.querySelector('#homeDomains .home-dom-name')?.textContent;
    await close();

    expect(name).toBe('Outside a domain');
  });
});

function billingResult(): CheckResult {
  const feature = 'test/integration/features/billing/read.feature';
  return {
    ...result,
    models: [{ ...scenario, feature, key: scenarioKey(feature, 3, scenario.scenario) }],
    actions: [{ name: 'readOrder', description: 'Read an order', routes: [{ method: 'GET', path: '/v1/order/:id' }], domain: 'billing' }],
  } as unknown as CheckResult;
}

async function servedRouteCell(checked: CheckResult): Promise<{ text: string; titles: string[] }> {
  const window = new Window({ url: 'http://localhost/' });
  const page = renderFromModel(buildReportModel(checked, { http: http as never }), { domainTagsAddress: '/__semantic-cucumber/domain-tags/back' });
  window.document.write(page.replace('<head>', '<head><meta name="semantic-cucumber" content="served">'));
  await window.happyDOM.waitUntilComplete();
  const cell = window.document.querySelector('#homeDomains .home-dom-route');
  const found = { text: cell?.textContent?.trim() ?? '', titles: Array.from(cell?.querySelectorAll('[title]') ?? [], (element) => element.getAttribute('title') ?? '') };
  await window.happyDOM.close();
  return found;
}


describe('the tag associated from a served page, against the report it is on', () => {
  async function associated(runs?: readonly ScenarioRun[]): Promise<{ message: string; reloads: number }> {
    const window = new Window({ url: 'http://localhost/' });
    let reloads = 0;
    (window as unknown as { fetch: unknown }).fetch = () => Promise.resolve({ ok: true, json: () => Promise.resolve({ file: '/shop/semantic-cucumber.json' }) });
    const page = renderFromModel(buildReportModel(billingResult(), { http: http as never, runs }), { domainTagsAddress: '/__semantic-cucumber/domain-tags/back' });
    window.document.write(page.replace('<head>', '<head><meta name="semantic-cucumber" content="served">'));
    await window.happyDOM.waitUntilComplete();
    Object.defineProperty(window.location, 'reload', { value: () => { reloads += 1; } });
    const select = window.document.querySelector('#homeDomains .home-dom-tag') as unknown as HTMLSelectElement;
    select.value = 'order';
    select.dispatchEvent(new window.Event('change') as unknown as Event);
    await window.happyDOM.waitUntilComplete();
    const message = window.document.querySelector('#homeDomains .home-dom-written')?.textContent ?? '';
    await window.happyDOM.close();
    return { message, reloads };
  }

  it('says, on the report of a run, that the association shows at the next run, without reloading a report frozen before it', async () => {
    const feature = 'test/integration/features/billing/read.feature';
    const run = { feature, scenario: scenario.scenario, line: 3, status: 'passed', durationMs: 1 } as ScenarioRun;

    expect(await associated([run])).toEqual({ message: 'Written in /shop/semantic-cucumber.json: commit it; it shows at the next run.', reloads: 0 });
  });

  it('reloads the analysis, which reads the configuration again', async () => {
    expect(await associated()).toEqual({ message: 'Written in /shop/semantic-cucumber.json: commit it.', reloads: 1 });
  });
});

describe('the incomplete scenarios in the report', () => {
  const feature = 'test/integration/features/order/read.feature';
  const classic = {
    ...scenario,
    gherkin: [
      { text: 'the order "o1" exists', role: 'context', semantic: false, line: 4 },
      { text: 'a customer reads the order', role: 'action', semantic: true, operation: 'ActorPerforms', line: 5 },
      { text: 'the order response is:', role: 'outcome', semantic: false, line: 6 },
    ],
  };
  const checked = { ...result, models: [classic] } as unknown as CheckResult;

  async function page(runs?: readonly ScenarioRun[]) {
    const window = new Window({ url: 'http://localhost/' });
    window.document.write(renderFromModel(buildReportModel(checked, { http: http as never, runs })));
    await window.happyDOM.waitUntilComplete();
    return { document: window.document as unknown as Document, close: () => closeOnceSettled(window) };
  }

  it('leads from the sheet of a way forward of the home to the view listing each problem at its line', async () => {
    const { document, close } = await page([run]);
    const card = Array.from(document.querySelectorAll('#homeCta .home-cta-card')).find((element) => element.textContent?.includes('Complete the scenarios')) as HTMLElement | undefined;
    card?.click();
    (document.querySelector('#guidanceDlg .guide-go') as HTMLElement | null)?.click();
    const view = document.querySelector('#exploreIncomplete') as HTMLElement | null;
    const rows = Array.from(document.querySelectorAll('#incRows .inc-row'), (row) => ({
      where: row.querySelector('.inc-where')?.textContent,
      problems: Array.from(row.querySelectorAll('.inc-problem'), (problem) => problem.textContent?.replace(/\s+/gu, ' ').trim()),
    }));
    const counted = card?.querySelector('.home-cta-n')?.textContent;
    await close();

    expect(counted).toBe('1 scenario');
    expect(view?.hidden).toBe(false);
    expect(rows).toEqual([{ where: `${feature}:3`, problems: ['Classic Given :4 the order "o1" exists', 'Classic Then :6 the order response is:'] }]);
  });

  it('opens, from the sheet of the card and from the semantic scenarios stat, only the scenarios that are not fully semantic, the count they announce', async () => {
    const opened = async (open: (document: Document) => void) => {
      const { document, close } = await page([run]);
      open(document);
      const pressed = document.querySelector('#incFilters .inc-filter[data-family="outOfCoverage"]')?.getAttribute('aria-pressed');
      await close();
      return pressed;
    };

    expect(
      await opened((document) => {
        (Array.from(document.querySelectorAll('#homeCta .home-cta-card')).find((element) => element.textContent?.includes('Complete the scenarios')) as HTMLElement | undefined)?.click();
        (document.querySelector('#guidanceDlg .guide-go') as HTMLElement | null)?.click();
      }),
    ).toBe('true');
    expect(
      await opened((document) => {
        (document.querySelectorAll('#homeHeader .hh-stat')[2] as HTMLElement | undefined)?.click();
        (document.querySelector('#hhExp .hh-exp-go') as HTMLElement | null)?.click();
      }),
    ).toBe('true');
  });

  it('isolates the scenarios of one kind of problem when its filter is chosen', async () => {
    const { document, close } = await page([run]);
    (document.querySelector('#incFilters [data-kind="classicThen"]') as HTMLElement | null)?.click();
    const shown = Array.from(document.querySelectorAll('#incRows .inc-row')).length;
    const kinds = Array.from(document.querySelectorAll('#incFilters [data-kind]'), (button) => button.getAttribute('data-kind'));
    await close();

    expect(shown).toBe(1);
    expect(kinds).toEqual(['classicGiven', 'classicThen']);
  });

  it('groups the filters by the consequence of their problems, a family filtered whole in one click', async () => {
    const { document, close } = await page([run]);
    const families = Array.from(document.querySelectorAll('#incFilters .inc-filter[data-family]'), (button) => button.textContent?.replace(/\s+/gu, ' ').trim());
    (document.querySelector('#incFilters .inc-filter[data-family="outOfCoverage"]') as HTMLElement | null)?.click();
    const pressed = document.querySelector('#incFilters .inc-filter[data-family="outOfCoverage"]')?.getAttribute('aria-pressed');
    const shown = document.querySelectorAll('#incRows .inc-row').length;
    await close();

    expect(families).toEqual(['All 1', 'Not fully semantic 1']);
    expect(pressed).toBe('true');
    expect(shown).toBe(1);
  });

  it('lists the kinds of a family in a menu its arrow opens, each with its count', async () => {
    const { document, close } = await page([run]);
    const menu = () => document.querySelector('#incFilters .inc-family-menu[data-family="outOfCoverage"]') as HTMLElement | null;
    const hiddenBefore = menu()?.hidden;
    (document.querySelector('#incFilters .inc-family-open[data-family="outOfCoverage"]') as HTMLElement | null)?.click();
    const hiddenAfter = menu()?.hidden;
    const items = Array.from(menu()?.querySelectorAll('.inc-filter') ?? [], (item) => item.textContent?.replace(/\s+/gu, ' ').trim());
    (menu()?.querySelector('[data-kind="classicThen"]') as HTMLElement | null)?.click();
    const closedOnChoice = menu()?.hidden;
    await close();

    expect(hiddenBefore).toBe(true);
    expect(hiddenAfter).toBe(false);
    expect(items).toEqual(['Classic Given 1', 'Classic Then 1']);
    expect(closedOnChoice).toBe(true);
  });

  it('names on its family the kind chosen in the menu, with its count, until the family is chosen whole again', async () => {
    const { document, close } = await page([run]);
    const family = () => document.querySelector('#incFilters .inc-filter[data-family="outOfCoverage"]') as HTMLElement | null;
    const label = () => family()?.textContent?.replace(/\s+/gu, ' ').trim();
    (document.querySelector('#incFilters [data-kind="classicThen"]') as HTMLElement | null)?.click();
    const narrowed = { label: label(), pressed: family()?.getAttribute('aria-pressed') };
    family()?.click();
    const whole = label();
    await close();

    expect(narrowed).toEqual({ label: 'Not fully semantic › Classic Then 1', pressed: 'true' });
    expect(whole).toBe('Not fully semantic 1');
  });

  it('tells what a family costs and lists its kinds, the example of each in a dialog that filters on it', async () => {
    const { document, close } = await page([run]);
    (document.querySelector('#incFilters .inc-filter[data-family="outOfCoverage"]') as HTMLElement | null)?.click();
    const explain = document.querySelector('#incExplain')?.textContent ?? '';
    const kinds = Array.from(document.querySelectorAll('#incFamilyKinds .inc-family-kind'), (item) => item.querySelector('.inc-family-kind-name')?.textContent?.replace(/\s+/gu, ' ').trim());
    (Array.from(document.querySelectorAll('#incFamilyKinds .inc-family-example'))[1] as HTMLElement | undefined)?.click();
    const dialog = document.querySelector('#incExampleDlg') as HTMLDialogElement | null;
    const opened = { open: dialog?.open, title: dialog?.querySelector('#incExampleTitle')?.textContent, explain: dialog?.querySelector('#incExampleExplain')?.textContent ?? '', codes: dialog?.querySelectorAll('.tuto-code').length, inline: document.querySelectorAll('#incFamilyKinds .tuto-code').length };
    (dialog?.querySelector('#incExampleFilter') as HTMLElement | null)?.click();
    const after = { open: dialog?.open, pressed: document.querySelector('#incFilters [data-kind="classicThen"]')?.getAttribute('aria-pressed') };
    await close();

    expect(explain).toContain('These scenarios still have classic or unrecognized steps, or show writing problems that limit what can be drawn from them.');
    expect(kinds).toEqual(['Classic Given 1', 'Classic Then 1']);
    expect(opened.open).toBe(true);
    expect(opened.title).toBe('Classic Then');
    expect(opened.explain).toContain('The library cannot identify what these classic Cucumber Thens check');
    expect(opened.codes).toBe(2);
    expect(opened.inline).toBe(0);
    expect(after).toEqual({ open: false, pressed: 'true' });
  });

  it('names the problem filtered in the address, so that a link leads to it', async () => {
    const window = new Window({ url: 'http://localhost/' });
    window.document.write(renderFromModel(buildReportModel(checked, { http: http as never, runs: [run] })));
    await window.happyDOM.waitUntilComplete();
    const document = window.document as unknown as Document;
    (document.querySelector('.tab[data-panel="p-search"]') as HTMLElement | null)?.click();
    (document.querySelector('#exploreSwitch [data-view="incomplete"]') as HTMLElement | null)?.click();
    (document.querySelector('#incFilters .inc-filter[data-family="outOfCoverage"]') as HTMLElement | null)?.click();
    await new Promise((settled) => setTimeout(settled));
    const family = window.location.hash;
    (document.querySelector('#incFilters [data-kind="classicThen"]') as HTMLElement | null)?.click();
    await new Promise((settled) => setTimeout(settled));
    const kind = window.location.hash;
    (document.querySelector('#incFilters .inc-filter[data-family=""]') as HTMLElement | null)?.click();
    await new Promise((settled) => setTimeout(settled));
    const all = window.location.hash;
    await closeOnceSettled(window);

    expect(family).toBe('#tab=explorer&explore=incomplete&problem=outOfCoverage');
    expect(kind).toBe('#tab=explorer&explore=incomplete&problem=classicThen');
    expect(all).toBe('#tab=explorer&explore=incomplete');
  });

  it('opens on the problem its address names', async () => {
    const window = new Window({ url: 'http://localhost/#tab=explorer&explore=incomplete&problem=classicThen' });
    window.document.write(renderFromModel(buildReportModel(checked, { http: http as never, runs: [run] })));
    await window.happyDOM.waitUntilComplete();
    const document = window.document as unknown as Document;
    const shown = {
      view: !(document.querySelector('#exploreIncomplete') as HTMLElement | null)?.hidden,
      family: document.querySelector('#incFilters .inc-filter[data-family="outOfCoverage"]')?.textContent?.replace(/\s+/gu, ' ').trim(),
      explain: document.querySelector('#incExplain')?.textContent ?? '',
    };
    await closeOnceSettled(window);

    expect(shown.view).toBe(true);
    expect(shown.family).toBe('Not fully semantic › Classic Then 1');
    expect(shown.explain).toContain('The library cannot identify what these classic Cucumber Thens check');
  });

  it('shows how to fix the problem whose badge is clicked on a step, the filter on its kind one click away', async () => {
    const { document, close } = await page([run]);
    (document.querySelector('#incRows .inc-gherkin-toggle') as HTMLElement | null)?.click();
    const chip = Array.from(document.querySelectorAll('#incRows .inc-kind')).find((element) => element.textContent === 'Classic Then') as HTMLElement | undefined;
    chip?.click();
    const dialog = document.querySelector('#incExampleDlg') as HTMLDialogElement | null;
    const opened = { open: dialog?.open, title: dialog?.querySelector('#incExampleTitle')?.textContent, codes: dialog?.querySelectorAll('.tuto-code').length, remedyOnItsLine: (document.defaultView as unknown as Window).getComputedStyle(dialog?.querySelector('#incExampleExplain') as never).whiteSpace };
    (dialog?.querySelector('#incExampleFilter') as HTMLElement | null)?.click();
    const pressed = document.querySelector('#incFilters [data-kind="classicThen"]')?.getAttribute('aria-pressed');
    await close();

    expect(chip?.tagName).toBe('BUTTON');
    expect(opened).toEqual({ open: true, title: 'Classic Then', codes: 2, remedyOnItsLine: 'pre-line' });
    expect(pressed).toBe('true');
  });

  it('says what the gaps revealed by the run share, then gives typical examples (d14)', async () => {
    const { document, close } = await page([{ ...run, uncalledStubs: ['accounts GET /orders'] }]);
    (document.querySelector('#incFilters .inc-filter[data-family="testGaps"]') as HTMLElement | null)?.click();
    const explain = document.querySelector('#incExplain')?.textContent;
    const breaksLines = (document.defaultView as unknown as Window).getComputedStyle(document.querySelector('#incExplain') as never).whiteSpace;
    await close();

    expect(breaksLines).toBe('pre-line');
    expect(explain).toBe('Scenarios where what the steps set up or check does not match what the run observed.\nTypical examples: an effect that no effect phrase checks, a stub set and never called, an outage posed and never met, or a query called without a stub.');
  });

  it('lines up the examples of the kinds of a family in one column, after their names', async () => {
    const { document, close } = await page([{ ...run, uncalledStubs: ['accounts GET /orders'] }]);
    (document.querySelector('#incFilters .inc-filter[data-family="testGaps"]') as HTMLElement | null)?.click();
    const style = (selector: string) => (document.defaultView as unknown as Window).getComputedStyle(document.querySelector(selector) as never);
    const layout = { columns: style('#incFamilyKinds').gridTemplateColumns, row: style('#incFamilyKinds .inc-family-kind').display };
    await close();

    expect(layout).toEqual({ columns: 'max-content max-content', row: 'contents' });
  });

  it('names the semantic rating in the details, with its definition in reach (d10, d12)', async () => {
    const { document, close } = await page([run]);
    const quality = document.querySelector('#hhMore .hh-more-quality');
    const style = (selector: string) => (document.defaultView as unknown as Window).getComputedStyle(quality?.querySelector(selector) as never);
    const shown = {
      label: quality?.querySelector('.hh-m-l')?.textContent,
      definition: quality?.querySelector('.hh-more-def')?.textContent,
      breaks: quality?.querySelectorAll('.hh-more-def br').length,
      definitionWidth: style('.hh-more-def').maxWidth,
      percentWidth: style('.hh-qdom-p').minWidth,
    };
    await close();

    expect(shown.label).toBe('Semantic rating');
    expect(shown.breaks).toBe(1);
    expect(['', 'none']).toContain(shown.definitionWidth);
    expect(shown.percentWidth).toBe('5ch');
    expect(shown.definition).toContain("Semantic rating. This rating measures the share of the scenario's information the library can analyse. The scale is 10 points: 3 for a named use case, 2 for a recognised actor, 2 for a checked result, up to 2 by the share of semantic steps, and 1 for measured inputs or effects.For a scenario a message triggers, with neither actor nor result, the rating is computed on the 6 points left. For a scenario of a front, where no status is captured, it is computed on 8 points. A scenario of a front that plays no use case therefore cannot go above 5 points out of 8. The ratings are turned into percentages, and their average gives the project's rating.");
  });

  it('says, without a run, that the gaps a run reveals are not measured', async () => {
    const { document, close } = await page();
    const scope = document.querySelector('#incScope')?.textContent;
    await close();

    expect(scope).toBe('Run the tests to also look for unchecked effects, stubs never called, failures never met and queries called without a stub.');
  });

  it('names the gaps a run measures by the run that revealed them, in the scope and on their filter (d14)', async () => {
    const { document, close } = await page([{ ...run, uncalledStubs: ['accounts GET /orders'] }]);
    const scope = document.querySelector('#incScope')?.textContent;
    const filter = document.querySelector('#incFilters .inc-filter[data-family="testGaps"]')?.textContent?.replace(/\s+/gu, ' ').trim();
    await close();

    expect(scope).toBe('Also includes the gaps revealed by the last run.');
    expect(filter).toBe('Gaps revealed by the run 1');
  });

  it('tells how to see the fix of a problem, then what the kind filtered costs and how to fix it', async () => {
    const { document, close } = await page([run]);
    const explain = () => document.querySelector('#incExplain')?.textContent ?? '';
    const all = explain();
    (document.querySelector('#incFilters [data-kind="classicThen"]') as HTMLElement | null)?.click();
    const classicThen = explain();
    await close();

    expect(all).toBe('Click the badge naming the problem to see how to fix it.');
    expect(classicThen).toContain('The library cannot identify what these classic Cucumber Thens check');
    expect(classicThen).toContain('nor show the effects concerned as checked.\n→ Rewrite these steps as semantic Thens.');
  });

  it('shows, for the kind filtered, the code that makes the problem and the code that fixes it, in a dialog', async () => {
    const { document, close } = await page([run]);
    const toggle = () => document.querySelector('#incExampleToggle') as HTMLElement | null;
    const hiddenForAll = toggle()?.hidden;
    (document.querySelector('#incFilters [data-kind="classicThen"]') as HTMLElement | null)?.click();
    toggle()?.click();
    const dialog = document.querySelector('#incExampleDlg') as HTMLDialogElement | null;
    const shown = {
      open: dialog?.open,
      title: dialog?.querySelector('#incExampleTitle')?.textContent,
      codes: Array.from(dialog?.querySelectorAll('.tuto-code') ?? [], (code) => code.textContent ?? ''),
      filterOffered: !(dialog?.querySelector('#incExampleFilter') as HTMLElement | null)?.hidden,
    };
    await close();

    expect(hiddenForAll).toBe(true);
    expect(shown.open).toBe(true);
    expect(shown.title).toBe('Classic Then');
    expect(shown.codes).toHaveLength(2);
    expect(shown.codes[0]).toContain("Then('an order is recorded'");
    expect(shown.codes[1]).toContain('Then.Fact(');
    expect(shown.filterOffered).toBe(false);
  });

  it('groups the scenarios under their domain, with its problems weighed against its steps', async () => {
    const { document, close } = await page([run]);
    const stats = document.querySelector('#incRows .inc-group .inc-group-stats')?.textContent;
    await close();

    expect(stats).toBe('1 scenario · 2 problems · 66.7% of the steps');
  });

  it('unfolds a scenario into its Gherkin, each problem a chip on its step', async () => {
    const { document, close } = await page([run]);
    (document.querySelector('#incRows .inc-gherkin-toggle') as HTMLElement | null)?.click();
    const steps = Array.from(document.querySelectorAll('#incRows .inc-step'), (step) => ({
      text: step.querySelector('.inc-text')?.textContent,
      chips: Array.from(step.querySelectorAll('.inc-kind'), (chip) => chip.textContent),
    }));
    await close();

    expect(steps).toEqual([
      { text: 'the order "o1" exists', chips: ['Classic Given'] },
      { text: 'a customer reads the order', chips: [] },
      { text: 'the order response is:', chips: ['Classic Then'] },
    ]);
  });

  it('shows the Box of a scenario in a dialog the address names, and gives it back to the explorer once closed', async () => {
    const window = new Window({ url: 'http://localhost/' });
    window.document.write(renderFromModel(buildReportModel(checked, { http: http as never, runs: [run] })));
    await window.happyDOM.waitUntilComplete();
    const document = window.document as unknown as Document;
    (document.querySelector('.tab[data-panel="p-search"]') as HTMLElement | null)?.click();
    (document.querySelector('#exploreSwitch [data-view="incomplete"]') as HTMLElement | null)?.click();
    (document.querySelector('#incRows .inc-box') as HTMLElement | null)?.click();
    await new Promise((settled) => setTimeout(settled));
    const dialog = document.querySelector('#incBoxDlg') as HTMLDialogElement | null;
    const opened = { open: dialog?.open, boxInside: Boolean(dialog?.querySelector('#usecaseBox .uc-stage')), hash: window.location.hash };
    dialog?.close();
    const boxBack = Boolean(document.querySelector('#exploreScenario #usecaseBox'));
    await closeOnceSettled(window);

    expect(opened).toEqual({ open: true, boxInside: true, hash: '#tab=explorer&explore=incomplete&scenario=order%2Fread.feature%3A3' });
    expect(boxBack).toBe(true);
  });
});

describe('the sequence of a scenario', () => {
  const answeredWith = (status: number): ScenarioRun => ({
    ...run,
    sequence: {
      traceId: 't',
      lifelines: [],
      steps: [{
        spanId: 'a', category: 'http.in', name: 'GET', startUnixNano: '0', endUnixNano: '1', status: 'unset', depth: 0,
        attributes: { 'http.request.method': 'GET', 'url.path': '/v1/order/o1', 'http.response.status_code': status },
      }],
    },
  } as never);

  async function drawnReturn(status: number) {
    const window = new Window({ url: 'http://localhost/#tab=explorer&explore=scenario&scenario=read.feature%3A3&view=sequence' });
    window.document.write(renderFromModel(buildReportModel(result, { http: http as never, runs: [answeredWith(status)] })));
    await window.happyDOM.waitUntilComplete();
    const label = window.document.querySelector('#usecaseBox svg.seq-svg .seq-lbl-ret');
    const drawn = { text: label?.textContent ?? '', classes: Array.from(label?.classList ?? []), fill: label === null ? '' : window.getComputedStyle(label).fill };
    await closeOnceSettled(window);
    return drawn;
  }

  it('says on the arrow back the status the application answered, coloured by its meaning and never as a failure', async () => {
    const refused = await drawnReturn(404);
    const served = await drawnReturn(200);

    expect(refused.text).toContain('404');
    expect(refused.classes).toContain('http-caution');
    expect(served.text).toContain('200');
    expect(served.classes).toContain('http-ok');
    expect([refused.fill, served.fill]).toEqual(['#9a7a1f', '#4b6337']);
  });
});

describe('the stats band of the home', () => {
  const classic = { ...scenario, gherkin: [{ text: 'the order "o1" exists', role: 'context', semantic: false, line: 4 }] };
  const checked = { ...result, models: [classic] } as unknown as CheckResult;
  const ended = Date.UTC(2026, 9, 15, 17, 20);

  async function band(runs?: readonly ScenarioRun[], model = buildReportModel(checked, { http: http as never, runs })) {
    const window = new Window({ url: 'http://localhost/' });
    window.document.write(renderFromModel(model));
    await window.happyDOM.waitUntilComplete();
    const document = window.document as unknown as Document;
    const stats = Array.from(document.querySelectorAll('#homeHeader .hh-stats .hh-stat'));
    return { document, stats, label: (index: number) => stats[index]?.querySelector('.hh-label')?.textContent, close: () => closeOnceSettled(window) };
  }

  it('heads the band with the cases, the routes, the semantic scenarios and the last run', async () => {
    const { stats, label, close } = await band([{ ...run, endedAt: ended }]);
    const complete = [stats[2]?.querySelector('.hh-pct')?.textContent, stats[2]?.querySelector('.hh-frac')?.textContent];
    const lastRun = stats[3]?.textContent?.replace(/\s+/gu, ' ');
    const labels = stats.map((_, index) => label(index));
    await close();

    expect(labels).toEqual(['Case coverage', 'Covered routes', 'Semantic scenarios', 'Last run']);
    expect(complete).toEqual(['0/1', '1 to migrate']);
    expect(lastRun).toContain('1 passed');
    expect(lastRun).not.toContain('undefined');
    expect(lastRun).toContain('0 failed');
  });

  it('defines the semantic scenarios on a click, as every stat does, then leads to the incomplete ones by a link', async () => {
    const { document, stats, close } = await band([run]);
    (stats[2] as HTMLElement | undefined)?.click();
    const definition = document.querySelector('#hhExp') as HTMLElement | null;
    const shownBefore = !(document.querySelector('#exploreIncomplete') as HTMLElement | null)?.hidden;
    const link = definition?.querySelector('.hh-exp-go') as HTMLElement | null;
    const linkText = link?.textContent;
    link?.click();
    const shownAfter = !(document.querySelector('#exploreIncomplete') as HTMLElement | null)?.hidden;
    const defined = { hidden: definition?.hidden, text: definition?.textContent };
    await close();

    expect(defined.hidden).toBe(false);
    expect(defined.text).toContain('The library can analyse these scenarios in full');
    expect(defined.text).toContain('The gaps in their tests, such as a stub never called or an outage never met, are counted in the way forward Fill the holes.');
    expect(shownBefore).toBe(false);
    expect(linkText).toBe('See the 1 scenario to migrate');
    expect(shownAfter).toBe(true);
  });

  it('counts the gaps of the tests in the way forward that fills them, the gravest first, and none under the semantic scenarios', async () => {
    const model = buildReportModel(checked, { http: http as never, runs: [run] });
    const incompleteness = {
      ...model.incompleteness,
      total: 3,
      complete: 1,
      semantic: 3,
      counts: { ...model.incompleteness.counts, unassertedEffect: 1, uncalledMock: 2, missedOutage: 1 },
      scenarios: [
        { key: 'a', problems: [{ kind: 'unassertedEffect' as const, line: 5, detail: 'bus:orders' }, { kind: 'unassertedEffect' as const, line: 5, detail: 'db:orders' }] },
        { key: 'b', problems: [{ kind: 'uncalledMock' as const, line: 3, detail: 'accounts GET /orders' }, { kind: 'uncalledMock' as const, line: 4, detail: 'accounts GET /customers' }] },
        { key: 'c', problems: [{ kind: 'uncalledMock' as const, line: 3, detail: 'accounts GET /orders' }, { kind: 'missedOutage' as const, line: 2, detail: 'payments' }] },
      ],
    };
    const { stats, document, close } = await band(undefined, { ...model, incompleteness });
    const value = stats[2]?.querySelector('.hh-pct')?.textContent;
    const note = stats[2]?.querySelector('.hh-note');
    const card = Array.from(document.querySelectorAll('.home-cta-card')).find((each) => each.querySelector('.home-cta-verb')?.textContent === 'Fill the holes');
    (card as HTMLElement | undefined)?.click();
    const opened = Array.from(document.querySelectorAll('#guidanceBody h2, #guidanceBody h3')).map((each) => each.textContent);
    const other = Array.from(document.querySelectorAll('#guidanceBody .guide-item-opens')).find((each) => each.textContent === '2 scenarios with a stub never called');
    (other as HTMLElement | undefined)?.click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    const switched = document.querySelector('#guidanceBody h2')?.textContent;
    const said = ['.home-cta-n', '.home-cta-u', '.home-cta-note'].map((part) => card?.querySelector(part)?.textContent);
    await close();

    expect(value).toBe('3/3');
    expect(note).toBeNull();
    expect(opened).toEqual(['Failure never met', 'Explanation', 'Resolution', 'Other test gaps']);
    expect(switched).toBe('Stub never called');
    expect(said).toEqual(['1 scenario', 'puts down an operation its When never meets', '2 scenarios with a stub never called']);
  });

  it('no longer lists the points to improve: the incomplete scenarios say them', async () => {
    const { document, close } = await band([run]);
    const health = document.querySelector('#health');
    await close();

    expect(health).toBeNull();
  });

  it('says, without a run, that there is none and how to make one', async () => {
    const { stats, close } = await band();
    const lastRun = stats[3]?.textContent;
    await close();

    expect(lastRun).toContain('No run yet');
    expect(lastRun).toContain('semantic-cucumber run');
  });

  it('folds the details away once a stat is clicked, so that only its definition shows', async () => {
    const { document, stats, close } = await band([run]);
    const toggle = document.querySelector('#hhToggle') as HTMLElement | null;
    toggle?.click();
    const openedFirst = !(document.querySelector('#hhMore') as HTMLElement | null)?.hidden;
    (stats[0] as HTMLElement | undefined)?.click();
    const shown = {
      details: !(document.querySelector('#hhMore') as HTMLElement | null)?.hidden,
      definition: !(document.querySelector('#hhExp') as HTMLElement | null)?.hidden,
      toggle: toggle?.textContent,
    };
    await close();

    expect(openedFirst).toBe(true);
    expect(shown).toEqual({ details: false, definition: true, toggle: 'Details ▾' });
  });

  it('folds the definition of the stat clicked away once the details open, the stat no longer picked', async () => {
    const { document, stats, close } = await band([run]);
    (stats[0] as HTMLElement | undefined)?.click();
    const definitionFirst = !(document.querySelector('#hhExp') as HTMLElement | null)?.hidden;
    (document.querySelector('#hhToggle') as HTMLElement | null)?.click();
    const shown = {
      details: !(document.querySelector('#hhMore') as HTMLElement | null)?.hidden,
      definition: !(document.querySelector('#hhExp') as HTMLElement | null)?.hidden,
      picked: document.querySelectorAll('#homeHeader .hh-stat.active').length,
    };
    await close();

    expect(definitionFirst).toBe(true);
    expect(shown).toEqual({ details: true, definition: false, picked: 0 });
  });

  it('keeps the semantic rating in the details', async () => {
    const { document, close } = await band([run]);
    const details = document.querySelector('#hhMore')?.textContent;
    await close();

    expect(details).toContain('Semantic rating');
  });

  it('keeps the semantic rating in the band of an older model', async () => {
    const { incompleteness: _dropped, ...frozen } = buildReportModel(checked, { http: http as never, runs: [run] });
    const { label, close } = await band(undefined, frozen as never);
    const third = label(2);
    await close();

    expect(third).toBe('Semantic rating');
  });

  it('crosses the depth with the breadth on a plane, under the case coverage clicked', async () => {
    const { document, stats, close } = await band([run]);
    (stats[0] as HTMLElement | undefined)?.click();
    const definition = document.querySelector('#hhExp');
    const plane = definition?.querySelector('svg.plane');
    const shown = {
      opening: definition?.querySelector('.hh-exp-text')?.textContent?.startsWith('Case coverage. It is the depth of your tests.'),
      points: plane?.querySelectorAll('.plane-point').length,
      project: Boolean(plane?.querySelector('.plane-project')),
      axisOn: plane?.querySelector('.plane-axis-on')?.getAttribute('data-axis'),
    };
    await close();

    expect(shown).toEqual({ opening: true, points: 1, project: true, axisOn: 'depth' });
  });

  it('names the ends of its axes by what is counted, and its quadrants by the work left', async () => {
    const { document, stats, close } = await band([run]);
    (stats[0] as HTMLElement | undefined)?.click();
    const drawn = document.querySelector('#hhExp svg.plane')?.textContent ?? '';
    await close();

    for (const text of ['Every applicable expected case is covered', 'Every route is covered', 'Extend and deepen', 'Cover more routes', 'Deepen the cases tested', 'Keep it up']) {
      expect(drawn).toContain(text);
    }
  });

  it('opens the fractions of a domain clicked on the plane, then leads to its missing cases', async () => {
    const { document, stats, close } = await band([run]);
    (stats[0] as HTMLElement | undefined)?.click();
    const detail = () => document.querySelector('#hhExp .plane-detail') as HTMLElement | null;
    const hiddenFirst = detail()?.hidden;
    document.querySelector('#hhExp .plane-point[data-domain="order"]')?.dispatchEvent(new (document.defaultView as unknown as typeof globalThis).MouseEvent('click', { bubbles: true }));
    const opened = { hidden: detail()?.hidden, text: detail()?.textContent ?? '' };
    (detail()?.querySelector('.plane-detail-go') as HTMLElement | null)?.click();
    const domainOpen = document.querySelector('.home-dom[data-domain="order"]')?.classList.contains('open');
    await close();

    expect(hiddenFirst).toBe(true);
    expect(opened.hidden).toBe(false);
    expect(opened.text).toMatch(/^Order · 1\/1 routes · \d+\/\d+ cases/u);
    expect(opened.text).toContain('See the missing cases');
    expect(domainOpen).toBe(true);
  });

  it('keeps the rules of the point whose detail is open, and of that one only', async () => {
    const { document, stats, close } = await band([run]);
    (stats[0] as HTMLElement | undefined)?.click();
    const click = (selector: string) => document.querySelector(selector)?.dispatchEvent(new (document.defaultView as unknown as typeof globalThis).MouseEvent('click', { bubbles: true }));
    const picked = () => Array.from(document.querySelectorAll('#hhExp .plane-mark-on'), (mark) => (mark.querySelector('[data-domain]') ? 'order' : 'project'));
    click('#hhExp .plane-point[data-domain="order"]');
    const afterPoint = picked();
    click('#hhExp .plane-project');
    const afterProject = picked();
    await close();

    expect(afterPoint).toEqual(['order']);
    expect(afterProject).toEqual(['project']);
  });

  it('closes the detail of a point, and its rules, when it is clicked again', async () => {
    const { document, stats, close } = await band([run]);
    (stats[0] as HTMLElement | undefined)?.click();
    const point = document.querySelector('#hhExp .plane-point[data-domain="order"]');
    const click = () => point?.dispatchEvent(new (document.defaultView as unknown as typeof globalThis).MouseEvent('click', { bubbles: true }));
    click();
    click();
    const shown = {
      detail: (document.querySelector('#hhExp .plane-detail') as HTMLElement | null)?.hidden,
      picked: document.querySelectorAll('#hhExp .plane-mark-on').length,
    };
    click();
    const reopened = (document.querySelector('#hhExp .plane-detail') as HTMLElement | null)?.hidden;
    await close();

    expect(shown).toEqual({ detail: true, picked: 0 });
    expect(reopened).toBe(false);
  });

  it('opens the detail of a point by the keyboard too', async () => {
    const { document, stats, close } = await band([run]);
    (stats[0] as HTMLElement | undefined)?.click();
    const point = document.querySelector('#hhExp .plane-point[data-domain="order"]') as HTMLElement | null;
    point?.dispatchEvent(new (document.defaultView as unknown as typeof globalThis).KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    const hidden = (document.querySelector('#hhExp .plane-detail') as HTMLElement | null)?.hidden;
    await close();

    expect(hidden).toBe(false);
  });

  it('brings the breadth forward under the covered routes clicked', async () => {
    const { document, stats, close } = await band([run]);
    (stats[1] as HTMLElement | undefined)?.click();
    const definition = document.querySelector('#hhExp');
    const shown = {
      opening: definition?.querySelector('.hh-exp-text')?.textContent?.startsWith('Covered routes. It is the breadth of your semantic tests,'),
      axisOn: definition?.querySelector('svg.plane .plane-axis-on')?.getAttribute('data-axis'),
    };
    await close();

    expect(shown).toEqual({ opening: true, axisOn: 'breadth' });
  });

  it('draws no plane without the routes of the API', async () => {
    const { document, stats, close } = await band(undefined, buildReportModel(checked, { runs: [run] }));
    (stats[0] as HTMLElement | undefined)?.click();
    const definition = document.querySelector('#hhExp');
    const shown = { text: definition?.textContent?.includes('It is the depth of your tests.'), plane: definition?.querySelector('svg.plane') ?? null };
    await close();

    expect(shown).toEqual({ text: true, plane: null });
  });
});

describe('what this report cannot see', () => {
  async function blind(model: unknown) {
    const window = new Window({ url: 'http://localhost/' });
    window.document.write(renderFromModel(model as never));
    await window.happyDOM.waitUntilComplete();
    const section = window.document.querySelector('#homeBlind');
    const shown = Array.from(window.document.querySelectorAll('#homeBlind > ul .blind-what'), (element) => element.textContent);
    const folded = Array.from(section?.querySelectorAll('details .blind-what') ?? [], (element) => element.textContent);
    const summary = section?.querySelector('details summary')?.textContent;
    const head = section?.querySelector('.blind-head')?.textContent;
    const hidden = section === null || window.getComputedStyle(section as never).display === 'none';
    await window.happyDOM.close();
    return { shown, folded, summary, head, hidden };
  }

  it('heads the home with the three gravest sources missing, the others folded', async () => {
    const { shown, folded, summary, head } = await blind(buildReportModel(result));

    expect(head).toBe('5 sources are missing from this report.');
    expect(shown).toEqual(['No route inventory found', 'No run', 'No actor declared']);
    expect(summary).toBe('See the full list (2 more)');
    expect(folded).toEqual(['No system declared', 'No external API declared']);
  });

  it('draws no empty band once no source is missing', async () => {
    const model = buildReportModel(result, { http: http as never, runs: [run] });
    const whole = {
      ...model,
      actorKinds: { customer: 'human', visitor: 'anonymous' },
      systems: [{ name: 'shop', family: 'db' }],
      apis: [{ name: 'customers', endpoints: [] }],
      domainCoverage: { ...model.domainCoverage, perDomain: [{ domain: 'order', covered: 1, total: 1, percent: 100 }] },
    };

    expect((await blind(whole)).hidden).toBe(true);
  });
});

describe('a part of the report without its source says why, rather than hiding', () => {
  async function page() {
    const window = new Window({ url: 'http://localhost/' });
    window.document.write(renderFromModel(buildReportModel(result)));
    await window.happyDOM.waitUntilComplete();
    const document = window.document;
    const routes = { hidden: (document.querySelector('#homeUncoveredSec') as unknown as HTMLElement | null)?.hidden, text: document.querySelector('#homeUncovered')?.textContent };
    const rights = { hidden: (document.querySelector('#rightsBlind') as unknown as HTMLElement | null)?.hidden, text: document.querySelector('#rightsBlind')?.textContent };
    await window.happyDOM.close();
    return { routes, rights };
  }

  it('tells, where the unattached routes go, that no route inventory was found', async () => {
    const { routes } = await page();

    expect(routes.hidden).toBe(false);
    expect(routes.text).toContain('No route inventory found');
    expect(routes.text).toContain('Cannot show the covered routes');
  });

  it('tells, on the rights, that no actor is declared', async () => {
    const { rights } = await page();

    expect(rights.hidden).toBe(false);
    expect(rights.text).toContain('No actor declared');
  });

});

describe('the last run on the home', () => {
  it('names on the last run each status a scenario ended on, as the console’s verdict does', async () => {
    const window = new Window({ url: 'http://localhost/' });
    window.document.write(renderFromModel(buildReportModel(result, { http: http as never, runs: [{ ...run, status: 'pending' }] })));
    await window.happyDOM.waitUntilComplete();
    const line = window.document.querySelector('.hh-run-line')?.textContent ?? '';
    await window.happyDOM.close();

    expect(line).toBe('0 passed · 0 failed · 1 to do');
  });
});

describe('the matrix of a domain, a table for each nature of use case', () => {
  it('sets the use cases a message triggers in a table of their own, with their own cases', async () => {
    const model = buildReportModel(result, { http: http as never, runs: [run] });
    const eventCase = (kind: EventCaseKind, covered: boolean) => ({ kind, expected: true, covered, scenarios: covered ? 1 : 0 });
    const welcome = { ...model.actions[0]!, name: 'Welcome a new customer', constant: 'welcomeCustomer', cases: [], eventCases: [eventCase('nominal', true), eventCase('inputDown', false)] };
    const window = new Window({ url: 'http://localhost/' });
    window.document.write(renderFromModel({ ...model, actions: [...model.actions, welcome] }));
    await window.happyDOM.waitUntilComplete();
    (window.document.querySelector('.home-dom[data-domain="order"]') as unknown as HTMLElement | null)?.click();
    const tables = Array.from(window.document.querySelectorAll('.home-dom[data-domain="order"] + .home-dom-matrix table')).map((table) =>
      Array.from(table.querySelectorAll('tr')).map((row) => Array.from(row.children).map((cell) => cell.textContent)),
    );
    await window.happyDOM.close();

    expect(tables).toEqual([
      [
        ['Use case', 'nominal', 'unauthenticated', 'forbidden', 'resource not found'],
        ['Read an order', '✓', '—', '—', '—'],
      ],
      [
        ['Use case triggered by a message', 'nominal', 'dependency down'],
        ['Welcome a new customer', '✓', '—'],
      ],
    ]);
  });
});
