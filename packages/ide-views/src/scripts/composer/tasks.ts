import type { ComposedTask } from '@semantic-cucumber/cucumber/lsp-protocol';

import type { ComposerPageMessage, ComposerTexts } from '../../messages/composer-messages';
import { byId, element } from '../dom-element';

type LeftToWrite = Pick<ComposedTask, 'text' | 'step'>;

export function drawTasks(tasks: readonly LeftToWrite[], texts: ComposerTexts, post: (message: ComposerPageMessage) => void): void {
  byId('tasks').hidden = tasks.length === 0;
  byId('task-list').replaceChildren(
    ...tasks.map((task, index) => element('button', { type: 'button', title: texts.writeNow, onclick: () => post({ type: 'task', index }) }, task.text, element('span', { class: 'task-step' }, String(task.step)))),
  );
}
