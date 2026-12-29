import type { ScenarioSearchView } from '@semantic-cucumber/cucumber/lsp-protocol';

import SEARCH_SCRIPT from 'virtual:ide-views-script/search';
import { systemIcon } from './icons';
import type { PresentedFacet, PresentedResult, PresentedSearch, ScenarioSearchTexts } from './messages/search-messages';
import { pageDocument } from './page-document';
import type { PageHost } from './page-host';
import BASE_SHEET from './styles/base.css';
import SEARCH_SHEET from './styles/search.css';
import type { ViewLinks } from './view-links';

export function presentSearch(view: ScenarioSearchView, links: ViewLinks): PresentedSearch {
  const { run, ...rest } = view;
  return {
    ...rest,
    facets: view.facets.map(presentFacet),
    results: view.results.map((result) => presentResult(result, links)),
    ...(run === undefined ? {} : { run: { title: run.title, link: links.register(run) } }),
  };
}

function presentFacet(facet: ScenarioSearchView['facets'][number]): PresentedFacet {
  return facet.group === 'effect' ? { ...facet, values: facet.values.map((value) => ({ ...value, icon: systemIcon(value.value) })) } : facet;
}

function presentResult(result: ScenarioSearchView['results'][number], links: ViewLinks): PresentedResult {
  const { link, text } = result.scenario;
  return {
    ...result,
    scenario: { text, ...(link === undefined ? {} : { link: links.register(link) }) },
    systems: result.systems.map((system) => ({ icon: systemIcon(system.kind), title: `${system.name} — ${system.kindLabel}` })),
  };
}

export function scenarioSearchPage(host: PageHost, texts: ScenarioSearchTexts): string {
  return pageDocument(host, { sheets: [BASE_SHEET, SEARCH_SHEET], icons: true, texts, script: SEARCH_SCRIPT, body: SEARCH_BODY });
}

const SEARCH_BODY = `<div class="unserved" id="unserved" hidden></div>
<div class="searchline"><input class="search" id="text" type="search"><div class="effects" id="effects" role="group"></div></div>
<div class="views" id="views" role="tablist"></div>
<p class="hint" id="viewHint"></p>
<div class="picked" id="picked"></div>
<div id="facets"></div>
<div class="bar"><span class="total" id="total"></span><button type="button" class="action" id="run" hidden></button></div>
<div id="results" role="list"></div>`;
