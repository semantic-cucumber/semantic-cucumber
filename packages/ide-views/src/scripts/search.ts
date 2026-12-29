import type { ScenarioQuery } from '@semantic-cucumber/cucumber/lsp-protocol';

import { hostBridge } from '../host-bridge';
import type { MessageToSearchPage, PresentedSearch, ScenarioSearchTexts, SearchPageMessage } from '../messages/search-messages';
import { byId } from './dom-element';
import { dispatchTo } from './message-dispatch';
import { pageTexts } from './page-texts';
import { drawFacets, drawRankings, drawResults, drawUnserved, type SearchActions } from './search-view';

interface KeptSearch {
  query?: ScenarioQuery;
  open?: Record<string, boolean>;
}

const TYPING_PAUSE_MILLISECONDS = 150;
const texts = pageTexts<ScenarioSearchTexts>();
const bridge = hostBridge<MessageToSearchPage, SearchPageMessage, KeptSearch>();
const kept = bridge.restore() ?? {};
let query: ScenarioQuery = kept.query ?? { text: '', ranking: 'all', filters: {} };
let open: Record<string, boolean> = kept.open ?? {};
const text = byId<HTMLInputElement>('text');
text.value = query.text;

const remember = () => bridge.remember({ query, open });
const ask = () => {
  remember();
  bridge.post({ type: 'query', query });
};

const actions: SearchActions = {
  pickRanking: (ranking) => {
    query = { ...query, ranking };
    ask();
  },
  toggle: (group, value) => {
    const picked = query.filters[group] ?? [];
    query = { ...query, filters: { ...query.filters, [group]: picked.includes(value) ? picked.filter((candidate) => candidate !== value) : [...picked, value] } };
    ask();
  },
  follow: (index) => bridge.post({ type: 'command', index }),
  restart: () => bridge.post({ type: 'restart' }),
  fold: (group, isOpen) => {
    open = { ...open, [group]: isOpen };
    remember();
  },
};

let typing: ReturnType<typeof setTimeout> | undefined;
text.addEventListener('input', () => {
  clearTimeout(typing);
  typing = setTimeout(() => {
    query = { ...query, text: text.value };
    ask();
  }, TYPING_PAUSE_MILLISECONDS);
});

function showSearch(search: PresentedSearch): void {
  byId('unserved').hidden = true;
  drawRankings(search, query, texts, actions);
  drawFacets(search, open, texts, actions);
  drawResults(search, actions);
}

bridge.onMessage(dispatchTo<MessageToSearchPage>({ unserved: ({ notices }) => drawUnserved(notices, texts, actions), search: ({ search }) => showSearch(search) }));
ask();
