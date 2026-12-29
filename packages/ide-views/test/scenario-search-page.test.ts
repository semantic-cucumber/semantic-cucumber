// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ScenarioSearchView } from '@semantic-cucumber/cucumber/lsp-protocol';

import type { MessageToSearchPage, PresentedSearch, SearchPageMessage } from '../src/messages/search-messages';
import { presentSearch, scenarioSearchPage } from '../src/scenario-search-page';
import { ViewLinks } from '../src/view-links';
import { openInEditor } from './page-in-editor';
import { TEST_HOST } from './test-host';

const texts = { needsRun: 'Needs a run: no run model found.', none: 'None here.', removeFilter: 'Remove this filter', restart: "Restart the project's server", valueWithNone: '{0}, no scenario', valueWithOne: '{0}, 1 scenario', valueWithMany: '{0}, {1} scenarios' };
const page = scenarioSearchPage(TEST_HOST, texts);
const SEARCH: PresentedSearch = { placeholder: 'Search names and steps', count: '0 of 3 scenarios', rankings: [], facets: [{ group: 'case', label: 'Case', enabled: false, values: [] }, { group: 'actor', label: 'Actor', enabled: true, values: [] }], results: [], empty: 'Nothing found.' };

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the page of the scenario search', () => {
  it('asks the editor for a search once loaded, and keeps its query across reloads', () => {
    const kept = { query: { text: 'refund', ranking: 'all', filters: {} }, open: {} };
    const editor = openInEditor<MessageToSearchPage, SearchPageMessage>(page, kept);

    expect(document.querySelector<HTMLInputElement>('#text')!.value).toBe('refund');
    expect(editor.posted).toEqual([{ type: 'query', query: kept.query }]);
    expect(editor.kept()).toEqual(kept);
  });

  it('says why no project is served, with a button that restarts the server', () => {
    const editor = openInEditor<MessageToSearchPage, SearchPageMessage>(page);
    editor.send({ type: 'unserved', notices: ['No project of semantic-cucumber here.'] });

    const unserved = document.getElementById('unserved')!;
    expect(unserved.hidden).toBe(false);
    expect(unserved.querySelector('p')!.textContent).toBe('No project of semantic-cucumber here.');
    unserved.querySelector('button')!.click();
    expect(editor.posted.at(-1)).toEqual({ type: 'restart' });
  });

  it('keeps a decorative icon out of what a screen reader announces', () => {
    const editor = openInEditor<MessageToSearchPage, SearchPageMessage>(page);
    editor.send({ type: 'unserved', notices: [] });

    expect(document.querySelector('#unserved .codicon-refresh')!.getAttribute('aria-hidden')).toBe('true');
  });

  it('says in the words given what a facet off or empty means', () => {
    const editor = openInEditor<MessageToSearchPage, SearchPageMessage>(page);
    editor.send({ type: 'search', search: SEARCH });

    expect([...document.querySelectorAll('.disabled-note')].map((note) => note.textContent)).toEqual(['Needs a run: no run model found.', 'None here.']);
    expect(document.querySelector('#results .empty')!.textContent).toBe('Nothing found.');
  });
});

describe('a search as the page draws it', () => {
  const view: ScenarioSearchView = {
    placeholder: 'Search names and steps',
    count: '1 of 3 scenarios',
    rankings: [],
    facets: [],
    results: [
      {
        scenario: { text: 'A customer lists their orders' },
        file: 'features/orders/orders.feature',
        reason: '3 steps',
        badge: { text: '✓ nominal', intention: 'passed' },
        systems: [{ name: 'ordersDb', kind: 'SqlDatabase', kindLabel: 'SQL database' }, { name: 'liveOrders', kind: 'Unknown', kindLabel: 'Unknown' }],
      },
    ],
  };

  it('gives each system of a result the icon of its family, named on hover', () => {
    expect(presentSearch(view, new ViewLinks()).results[0]!.systems).toEqual([
      { icon: 'database', title: 'ordersDb — SQL database' },
      { icon: 'symbol-misc', title: 'liveOrders — Unknown' },
    ]);
  });

  it('keeps the rest of the view as the server gave it', () => {
    expect(presentSearch(view, new ViewLinks())).toMatchObject({ count: '1 of 3 scenarios', results: [{ scenario: { text: 'A customer lists their orders' }, badge: { text: '✓ nominal', intention: 'passed' } }] });
  });
});
