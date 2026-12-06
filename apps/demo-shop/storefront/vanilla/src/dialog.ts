import { h } from './core';

/** A modal dialog named by its title; Escape closes it, as the Angular one. Returns the function that closes it. */
export function openDialog(title: string, id: string, content: Node[], onClose: () => void): () => void {
  const backdrop = h('div', { class: 'backdrop' },
    h('div', { role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': id, class: 'dialog' }, h('h3', { id }, title), ...content),
  );
  const onKey = (event: KeyboardEvent): void => {
    if (event.key === 'Escape') close();
  };
  const close = (): void => {
    document.removeEventListener('keydown', onKey);
    backdrop.remove();
    onClose();
  };
  document.addEventListener('keydown', onKey);
  document.body.append(backdrop);
  return close;
}
