import type { ComposedArea, ComposedStep, ComposerView, ObservedItem } from '@semantic-cucumber/cucumber/lsp-protocol';

import { escapeHtml } from './escape-html';
import { httpStatusClass } from './http-status-class';
import { systemIcon } from './icons';
import { renderAttachedItems, renderBadge, type ObservedTexts, withPart } from './observed-html';
import type { ViewLinks } from './view-links';

interface Observed {
  readonly items: readonly ObservedItem[];
  readonly dropsOn: boolean;
  readonly texts: ObservedTexts;
}

const MARK_ICONS: Readonly<Record<string, string>> = {
  done: '<i class="codicon codicon-pass-filled card-done"></i>',
  partial: '<i class="codicon codicon-edit card-done partial"></i>',
};

export function renderComposerBox(view: ComposerView, links: ViewLinks, texts: ObservedTexts): string {
  const { box, steps } = view;
  const stepsAt = (indexes: readonly number[]) => indexes.flatMap((index) => (steps[index] === undefined ? [] : [{ step: steps[index], index }]));
  const observedOf = (step: ComposedStep): Observed | undefined =>
    view.observation === undefined
      ? undefined
      : {
          items: view.observation.placed.find((placed) => placed.line === step.line && placed.fromBackground === step.fromBackground)?.items ?? [],
          dropsOn: step.keyword !== 'When' && !step.fromBackground,
          texts,
        };
  const cards = (area: ComposedArea) =>
    area.steps.length === 0 ? `<div class="empty">${escapeHtml(area.empty)}</div>` : stepsAt(area.steps).map(({ step, index }) => renderCard('card', step, index, links, observedOf(step))).join('');
  const triggers = box.triggers.steps.length === 0 ? `<div class="empty">${escapeHtml(box.triggers.empty)}</div>` : stepsAt(box.triggers.steps).map(({ step, index }) => renderCard('trigger', step, index, links)).join('');
  const inputs = cards(box.inputs);
  const core = renderCore(box.core, stepsAt(box.core.steps), links);
  const outputs = cards(box.outputs);
  const newStep = (keyword: 'Given' | 'Then', label: string) =>
    view.observation === undefined ? '' : `<div class="new-step" data-drop-new="${keyword}"><i class="codicon codicon-add"></i> ${escapeHtml(label)}</div>`;
  const openSide = (side: 'in' | 'out', keyword: 'Given' | 'Then') => (view.observation === undefined ? `<div class="side ${side}">` : `<div class="side ${side} drop-column" data-drop-new="${keyword}">`);
  const statuses =
    box.statuses.length === 0
      ? ''
      : `<div class="http" id="http" data-step="${box.statuses[0]!.step}">${box.statuses.map((status) => `<div class="http-code ${httpStatusClass(status.code)}">${escapeHtml(status.code)}</div>`).join('')}</div>`;
  return (
    `<div class="box-hint">${escapeHtml(box.hint)}</div><div class="viewport"><div class="stage" id="stage"><svg class="wires" id="wires"></svg>` +
    `<div class="triggers">${triggers}</div>` +
    `${openSide('in', 'Given')}<div class="side-title">${escapeHtml(box.inputs.heading)}</div>${inputs}${newStep('Given', texts.newGiven)}</div>` +
    core +
    `${openSide('out', 'Then')}<div class="side-title">${escapeHtml(box.outputs.heading)}</div>${outputs}${newStep('Then', texts.newThen)}</div>` +
    `${statuses}</div></div>`
  );
}

function cardClasses(base: string, step: ComposedStep): string {
  const state = step.state === 'undefined' || step.state === 'ambiguous' || step.state === 'plain' ? step.state : step.absence ? 'absence' : '';
  return [base, state, step.fromBackground ? 'background' : ''].filter(Boolean).join(' ');
}

function fillAttribute(step: ComposedStep, index: number): string {
  return step.fill === undefined ? '' : ` data-fill="${index}"`;
}

function iconOf(step: ComposedStep): string {
  if (step.state === 'undefined') return 'circle-large-outline';
  if (step.state === 'ambiguous') return 'warning';
  if (step.absence) return 'circle-slash';
  return step.systems.length === 0 ? 'symbol-event' : systemIcon(step.systems[0]!.kind);
}

function renderCard(base: 'card' | 'trigger', step: ComposedStep, index: number, links: ViewLinks, observed?: Observed): string {
  const icon = base === 'trigger' ? 'person' : iconOf(step);
  const systems = base === 'trigger' ? '' : step.systems.map((system) => `<div class="card-label">${escapeHtml(withPart(system.name.text, system.part))}</div>`).join('');
  const drop = observed === undefined ? '' : observed.dropsOn ? ` data-drop="${step.line}"` : ' data-no-drop';
  const badge = observed === undefined ? '' : renderBadge(step.badge, observed.texts);
  const attached = observed === undefined ? [] : renderAttachedItems(observed.items, observed.texts);
  const items = attached.length === 0 ? '' : `<div class="card-effects">${attached.join('')}</div>`;
  return (
    `<div class="${cardClasses(base, step)}" data-step="${index}"${fillAttribute(step, index)}${drop}>${badge}${MARK_ICONS[step.mark ?? ''] ?? ''}<i class="codicon codicon-${icon} card-icon"></i>` +
    `<div class="card-name">${escapeHtml(step.text)}</div><div class="card-type">${escapeHtml(step.type)}</div>${systems}${stepLinks(step, index, links)}${items}</div>`
  );
}

function renderCore(area: ComposedArea, whens: readonly { step: ComposedStep; index: number }[], links: ViewLinks): string {
  const [first, ...others] = whens;
  if (first === undefined) return `<div class="core undefined" id="core"><div class="core-kind">${escapeHtml(area.heading)}</div><div class="core-name">${escapeHtml(area.empty)}</div></div>`;
  const { step, index } = first;
  const useCase = step.useCase;
  const name = useCase === undefined ? escapeHtml(step.text) : links.text(useCase.name);
  const sub = useCase === undefined ? '' : `<div class="core-sub">${escapeHtml(step.text)}</div>`;
  const routes = useCase === undefined || useCase.routes.length === 0 ? '' : `<div class="core-route">${escapeHtml(useCase.routes.join(' · '))}</div>`;
  const also = others.map((other) => `<div class="core-also" data-step="${other.index}">+ ${escapeHtml(other.step.text)}</div>`).join('');
  return (
    `<div class="${cardClasses('core', step)}" id="core" data-step="${index}"${fillAttribute(step, index)}>${MARK_ICONS[step.mark ?? ''] ?? ''}<div class="core-kind">${escapeHtml(area.heading)}</div>` +
    `<div class="core-name">${name}</div>${sub}${routes}${also}${stepLinks(step, index, links)}</div>`
  );
}

function stepLinks(step: ComposedStep, index: number, links: ViewLinks): string {
  const fill = step.fill === undefined ? '' : `<a href="#" data-fill="${index}">→ ${escapeHtml(step.fill.title)}</a>`;
  const present = step.present === undefined ? '' : `<a href="#" data-present="${index}">→ ${escapeHtml(step.present.title)}</a>`;
  const code = step.definition === undefined ? '' : links.text(step.definition);
  const shown = [fill, present, code].filter(Boolean);
  const notice = step.warning === undefined ? '' : `<div class="notice">${escapeHtml(step.warning)}</div>`;
  return `${notice}${shown.length === 0 ? '' : `<div class="card-links">${shown.join('')}</div>`}`;
}
