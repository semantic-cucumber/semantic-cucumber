import type { WizardLabels, WizardOption } from '@semantic-cucumber/cucumber/lsp-protocol';

import { icon } from '../codicon';
import { element } from '../dom-element';
import { optionCodicon } from './choice-rules';

export interface OptionPlace {
  readonly index: number;
  readonly active: boolean;
  readonly marked: boolean;
}

export interface OptionHandlers {
  readonly choose: (node: HTMLElement) => void;
  readonly hover: () => void;
}

function describedBy(option: WizardOption, optionId: string, labels: WizardLabels): string {
  return [option.suggested && labels.suggested ? optionId + '-suggested' : '', option.description ? optionId + '-description' : '', option.detail ? optionId + '-detail' : ''].filter(Boolean).join(' ');
}

function parts(option: WizardOption, optionId: string, marked: boolean, labels: WizardLabels): (HTMLElement | undefined)[] {
  return [
    marked ? icon(optionCodicon(option)) : undefined,
    element('span', { class: 'label' }, option.label),
    option.suggested && labels.suggested ? element('span', { class: 'said-apart', id: optionId + '-suggested' }, labels.suggested) : undefined,
    option.description ? element('span', { class: 'description', id: optionId + '-description' }, option.description) : undefined,
    option.detail ? element('div', { class: 'detail', id: optionId + '-detail' }, option.detail) : undefined,
  ];
}

// Named by its label alone, its description and its detail said apart, as a screen reader announces it.
export function optionElement(option: WizardOption, place: OptionPlace, labels: WizardLabels, handlers: OptionHandlers): HTMLElement {
  const optionId = 'option-' + place.index;
  const description = describedBy(option, optionId, labels);
  return element(
    'div',
    {
      class: 'option' + (place.active ? ' active' : ''),
      role: 'option',
      id: optionId,
      'aria-selected': String(place.active),
      'aria-label': option.label,
      'aria-describedby': description || undefined,
      onclick: (event) => handlers.choose(event.currentTarget as HTMLElement),
      onmousemove: handlers.hover,
    },
    ...parts(option, optionId, place.marked, labels),
  );
}
