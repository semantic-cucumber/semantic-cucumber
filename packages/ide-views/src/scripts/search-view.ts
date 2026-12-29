import type { FacetGroup, ScenarioQuery, ScenarioRanking } from '@semantic-cucumber/cucumber/lsp-protocol';

import type { PresentedSearch, ScenarioSearchTexts } from '../messages/search-messages';
import { icon } from './codicon';
import { byId, element } from './dom-element';

export interface SearchActions {
  pickRanking(ranking: ScenarioRanking): void;
  toggle(group: FacetGroup, value: string): void;
  follow(link: number): void;
  restart(): void;
  fold(group: string, open: boolean): void;
}

type Facet = PresentedSearch['facets'][number];
type FacetValue = Facet['values'][number];
type Result = PresentedSearch['results'][number];

function countedLabel(template: string, value: FacetValue): string {
  return template.replace('{1}', () => String(value.count)).replace('{0}', () => value.label);
}

export function drawRankings(search: PresentedSearch, query: ScenarioQuery, texts: ScenarioSearchTexts, actions: SearchActions): void {
  const text = byId('text');
  text.setAttribute('placeholder', search.placeholder);
  text.setAttribute('aria-label', search.placeholder);
  byId('views').replaceChildren(
    ...search.rankings.map((ranking) =>
      element(
        'button',
        {
          type: 'button',
          role: 'tab',
          class: ranking.ranking === query.ranking ? 'chip on' : 'chip',
          disabled: !ranking.enabled,
          title: ranking.enabled ? ranking.description : texts.needsRun,
          onclick: () => actions.pickRanking(ranking.ranking),
        },
        ranking.label,
      ),
    ),
  );
  byId('viewHint').textContent = search.rankings.find((ranking) => ranking.ranking === query.ranking)?.description ?? '';
}

function pickedChips(search: PresentedSearch, texts: ScenarioSearchTexts, actions: SearchActions): HTMLElement[] {
  return search.facets.flatMap((facet) =>
    facet.values
      .filter((value) => value.picked)
      .map((value) => element('button', { type: 'button', class: 'chip on', title: texts.removeFilter, onclick: () => actions.toggle(facet.group, value.value) }, facet.label + ': ' + value.label + ' ', icon('close'))),
  );
}

function effectButtons(effects: Facet | undefined, texts: ScenarioSearchTexts, actions: SearchActions): HTMLElement[] {
  return (effects?.values ?? []).map((value) => {
    const label = countedLabel(value.count === 1 ? texts.valueWithOne : texts.valueWithMany, value);
    return element('button', { type: 'button', 'aria-label': label, title: label, 'aria-pressed': value.picked ? 'true' : 'false', onclick: () => actions.toggle('effect', value.value) }, icon(value.icon ?? ''));
  });
}

function facetValues(facet: Facet, texts: ScenarioSearchTexts, actions: SearchActions): HTMLElement {
  if (!facet.enabled) return element('p', { class: 'disabled-note' }, texts.needsRun);
  if (facet.values.length === 0) return element('p', { class: 'disabled-note' }, texts.none);
  const valueButton = (value: FacetValue) =>
    element(
      'button',
      {
        type: 'button',
        class: 'chip' + (value.picked ? ' on' : ''),
        disabled: value.count === 0 && !value.picked,
        'aria-label': countedLabel(value.count === 0 ? texts.valueWithNone : value.count === 1 ? texts.valueWithOne : texts.valueWithMany, value),
        onclick: () => actions.toggle(facet.group, value.value),
      },
      value.label,
      element('span', { class: 'count' }, String(value.count)),
    );
  return element('div', { class: 'values' }, ...facet.values.map(valueButton));
}

function foldedFacet(facet: Facet, open: Record<string, boolean>, texts: ScenarioSearchTexts, actions: SearchActions): HTMLElement {
  const summary = element('summary', {}, facet.label, element('span', { class: 'count' }, facet.enabled ? String(facet.values.length) : ''));
  const details = element('details', { open: open[facet.group] === true }, summary, facetValues(facet, texts, actions));
  details.addEventListener('toggle', () => actions.fold(facet.group, details.open));
  return details;
}

export function drawFacets(search: PresentedSearch, open: Record<string, boolean>, texts: ScenarioSearchTexts, actions: SearchActions): void {
  byId('picked').replaceChildren(...pickedChips(search, texts, actions));
  const effects = search.facets.find((facet) => facet.group === 'effect');
  const effectsGroup = byId('effects');
  effectsGroup.setAttribute('aria-label', effects?.label ?? '');
  effectsGroup.replaceChildren(...effectButtons(effects, texts, actions));
  byId('facets').replaceChildren(...search.facets.filter((facet) => facet.group !== 'effect').map((facet) => foldedFacet(facet, open, texts, actions)));
}

function defectList(defects: NonNullable<Result['defects']>): HTMLElement {
  // A button holds phrasing content only: the list is made of spans, said a list by its roles.
  return element(
    'span',
    { class: 'defects', role: 'list' },
    ...defects.items.map((item) => element('span', { class: item.intention, role: 'listitem' }, icon(item.intention === 'failed' ? 'error' : 'warning'), element('strong', {}, String(item.count)), ' ' + item.label)),
  );
}

function resultItem(result: Result, actions: SearchActions): HTMLElement {
  const openIt = () => {
    if (result.scenario.link !== undefined) actions.follow(result.scenario.link);
  };
  const meta = element(
    'span',
    { class: 'meta' },
    result.defects ? element('span', { class: 'defect-count ' + result.defects.intention }, String(result.defects.count)) : undefined,
    result.badge ? element('span', { class: 'case ' + (result.badge.intention ?? '') }, result.badge.text) : undefined,
    ...result.systems.map((system) => icon(system.icon, system.title)),
    result.defects ? undefined : element('span', {}, result.reason),
  );
  const button = element(
    'button',
    { type: 'button', class: 'result', title: result.reason, onclick: openIt },
    element('span', { class: 'name' }, result.scenario.text),
    meta,
    result.defects ? defectList(result.defects) : undefined,
    element('span', { class: 'where' }, result.file),
  );
  return element('div', { role: 'listitem' }, button);
}

export function drawResults(search: PresentedSearch, actions: SearchActions): void {
  byId('total').textContent = search.count;
  const runButton = byId<HTMLButtonElement>('run');
  runButton.hidden = search.run === undefined;
  if (search.run !== undefined) {
    const run = search.run;
    runButton.replaceChildren(icon('play'), ' ' + run.title);
    runButton.onclick = () => actions.follow(run.link);
  }
  const results = byId('results');
  if (search.results.length === 0) results.replaceChildren(element('p', { class: 'empty' }, search.empty ?? ''));
  else results.replaceChildren(...search.results.map((result) => resultItem(result, actions)));
}

export function drawUnserved(notices: readonly string[], texts: ScenarioSearchTexts, actions: SearchActions): void {
  const unserved = byId('unserved');
  unserved.hidden = false;
  const restart = element('button', { type: 'button', class: 'action', onclick: () => actions.restart() }, icon('refresh'), ' ' + texts.restart);
  unserved.replaceChildren(...notices.map((notice) => element('p', {}, notice)), restart);
}
