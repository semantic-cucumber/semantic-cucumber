import { element } from './dom-element';

export function icon(name: string, title?: string): HTMLElement {
  return element('i', title ? { class: 'codicon codicon-' + name, title, role: 'img', 'aria-label': title } : { class: 'codicon codicon-' + name, 'aria-hidden': 'true' });
}
