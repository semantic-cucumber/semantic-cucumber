import type { ComposerObservation, ComposerView, ObservedFamily, ObservedItem } from '@semantic-cucumber/cucumber/lsp-protocol';

import { escapeHtml } from './escape-html';
import { draftGivenPhrase, draftThenPhrase } from './step-draft';

export interface ObservedTexts {
  readonly heading: string;
  readonly systemToName: string;
  readonly allPlaced: string;
  readonly running: string;
  readonly blocking: string;
  readonly proposed: string;
  // `{count}` stands for the calls of the act a Given's mock answered.
  readonly served: string;
  readonly newThen: string;
  readonly newGiven: string;
  readonly detach: string;
}

export function withPart(name: string, part: string | undefined): string {
  return part === undefined ? name : `${name} · ${part}`;
}

const FAMILY_ICONS: Readonly<Record<ObservedFamily, string>> = { db: 'database', api: 'globe', messages: 'broadcast' };

export function renderObservedBand(view: Pick<ComposerView, 'observe' | 'observation'>, texts: ObservedTexts, running: boolean): string {
  if (running) return `<div class="observed-running"><i class="codicon codicon-loading codicon-modifier-spin"></i> ${escapeHtml(texts.running)}</div>`;
  if (view.observation !== undefined) return renderUnplaced(view.observation, texts);
  if (view.observe !== undefined) return `<div class="observed-offer"><button type="button" class="action primary" data-observe>${escapeHtml(view.observe.label)}</button></div>`;
  return '';
}

function renderUnplaced(observation: ComposerObservation, texts: ObservedTexts): string {
  const groups = observation.unplaced.map(
    (group) => `<div class="observed-group"><div class="observed-family">${escapeHtml(group.label)}</div><div class="observed-items">${renderBandItems(group.items, texts).join('')}</div></div>`,
  );
  const body = groups.length === 0 ? `<div class="observed-empty">${escapeHtml(texts.allPlaced)}</div>` : `<div class="observed-groups">${groups.join('')}</div>`;
  const reads =
    observation.reads === undefined
      ? ''
      : `<details class="observed-reads"><summary>${escapeHtml(observation.reads.label)} (${observation.reads.items.length})</summary><div class="observed-items">${renderBandItems(observation.reads.items, texts).join('')}</div></details>`;
  return `<div class="observed-drop" data-unassign><div class="observed-heading"><i class="codicon codicon-chevron-down"></i> ${escapeHtml(texts.heading)}</div>${body}${reads}</div>`;
}

export function renderBandItems(items: readonly ObservedItem[], texts: ObservedTexts): string[] {
  return items.map((item) => {
    const system = item.system === undefined ? `<span class="observed-system missing">${escapeHtml(texts.systemToName)}</span>` : `<span class="observed-system">${escapeHtml(withPart(item.system.key, item.system.part))}</span>`;
    const route = item.route === undefined ? '' : `<div class="observed-route">${escapeHtml(item.route.proposed)}</div>`;
    const operation = item.operation === undefined ? '' : `<div class="observed-operation">${escapeHtml(item.operation)}</div>`;
    const served = item.served === undefined ? '' : `<div class="observed-served">${escapeHtml(texts.served.replace('{count}', String(item.served)))}</div>`;
    return (
      draggableItem(item, 'observed-item', item.title) +
      `<div class="observed-head"><i class="codicon codicon-${FAMILY_ICONS[item.family]}"></i><span class="observed-title">${escapeHtml(item.title)}</span><span class="observed-verb">${escapeHtml(item.verb)}</span></div>` +
      `${system}${renderFields(item)}${route}${operation}${served}</div>`
    );
  });
}

export function renderAttachedItems(items: readonly ObservedItem[], texts: ObservedTexts): string[] {
  return items.map(
    (item) =>
      draggableItem(item, 'observed-item attached', tooltipOf(item)) +
      `<i class="codicon codicon-${FAMILY_ICONS[item.family]}"></i><span class="observed-title">${escapeHtml(item.title)}</span>` +
      `<button type="button" class="observed-detach" data-detach="${escapeHtml(item.id)}" title="${escapeHtml(texts.detach)}"><i class="codicon codicon-link"></i></button></div>`,
  );
}

function draggableItem(item: ObservedItem, classes: string, title: string): string {
  return `<div class="${classes}" draggable="true" data-item="${escapeHtml(item.id)}" data-phrase="${escapeHtml(draftThenPhrase(item))}" data-given-phrase="${escapeHtml(draftGivenPhrase(item))}" title="${escapeHtml(title)}">`;
}

function tooltipOf(item: ObservedItem): string {
  const system = item.system === undefined ? [] : [withPart(item.system.key, item.system.part)];
  const tied = item.fields.filter((field) => field.word !== undefined).map((field) => `${field.name} ← ${field.word}`);
  return [item.title, item.verb, ...system, ...tied].join(' · ');
}

function renderFields(item: ObservedItem): string {
  const tied = item.fields.filter((field) => field.word !== undefined);
  const others = item.fields.length - tied.length;
  if (item.fields.length === 0) return '';
  const rows = tied.map((field) => `<li class="tied">${escapeHtml(field.name)} ← ${escapeHtml(field.word ?? '')}</li>`);
  return `<ul class="observed-fields">${rows.join('')}${others === 0 ? '' : `<li class="more">+${others}</li>`}</ul>`;
}

export function renderBadge(badge: { readonly blocking: number; readonly proposed: number } | undefined, texts: ObservedTexts): string {
  if (badge === undefined || (badge.blocking === 0 && badge.proposed === 0)) return '';
  const blocking = badge.blocking === 0 ? '' : `<span class="badge blocking" title="${escapeHtml(texts.blocking)}">${badge.blocking}</span>`;
  const proposed = badge.proposed === 0 ? '' : `<span class="badge proposed" title="${escapeHtml(texts.proposed)}"></span>`;
  return `<span class="badges">${blocking}${proposed}</span>`;
}

