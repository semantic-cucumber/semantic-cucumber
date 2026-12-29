import type { ComposerPageMessage } from '../../messages/composer-messages';

interface DraggedItem {
  readonly id: string;
  readonly phrase: string;
  readonly givenPhrase: string;
}

function clearOver(): void {
  document.querySelectorAll('.drop-over').forEach((node) => node.classList.remove('drop-over'));
}

// A step that refuses a drop keeps it from its column: the closest that says anything is the one heard.
function dropTargetOf(event: Event): HTMLElement | null {
  const found = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-no-drop], [data-drop], [data-drop-new], [data-unassign]') : null;
  return found === null || found.dataset.noDrop !== undefined ? null : found;
}

function dropMessage(target: HTMLElement, item: DraggedItem): ComposerPageMessage {
  if (target.dataset.drop !== undefined) return { type: 'assign', item: item.id, line: Number(target.dataset.drop) };
  const keyword = target.dataset.dropNew as 'Given' | 'Then' | undefined;
  if (keyword !== undefined) return { type: 'newStep', item: item.id, keyword, phrase: keyword === 'Given' ? item.givenPhrase : item.phrase };
  return { type: 'unassign', item: item.id };
}

// An item goes on a Then of the scenario, or back on the band: what it touched is the server's to place again.
export function dragItemsOnSteps(post: (message: ComposerPageMessage) => void, flushEdit: () => void): void {
  let dragged: DraggedItem | undefined;
  document.addEventListener('dragstart', (event) => {
    const item = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-item]') : null;
    if (!item) return;
    dragged = { id: item.dataset.item!, phrase: item.dataset.phrase ?? '', givenPhrase: item.dataset.givenPhrase ?? '' };
    item.classList.add('dragging');
    event.dataTransfer?.setData('text/plain', dragged.id);
    if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move';
  });
  document.addEventListener('dragend', () => {
    document.querySelectorAll('.dragging').forEach((node) => node.classList.remove('dragging'));
    dragged = undefined;
    clearOver();
  });
  document.addEventListener('dragover', (event) => {
    const target = dropTargetOf(event);
    clearOver();
    if (!target || dragged === undefined) return;
    event.preventDefault();
    target.classList.add('drop-over');
  });
  document.addEventListener('drop', (event) => {
    const target = dropTargetOf(event);
    clearOver();
    if (!target || dragged === undefined) return;
    event.preventDefault();
    if (target.dataset.dropNew !== undefined) flushEdit();
    post(dropMessage(target, dragged));
    dragged = undefined;
  });
}
