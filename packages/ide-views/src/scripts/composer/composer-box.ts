import type { ComposedStep } from '@semantic-cucumber/cucumber/lsp-protocol';

import type { ComposerPageMessage } from '../../messages/composer-messages';
import { startBox } from '../box-on-page';
import { drawBox } from '../box-wires';
import { byId } from '../dom-element';
import type { ScenarioEditor } from './scenario-editor';

// A link of a box asks the server something: the first match, from the most specific, is the one heard.
const BOX_LINKS: readonly { readonly attribute: string; readonly message: (value: string) => ComposerPageMessage }[] = [
  { attribute: 'data-present', message: (value) => ({ type: 'present', step: Number(value) }) },
  { attribute: 'data-command', message: (value) => ({ type: 'command', index: Number(value) }) },
  { attribute: 'data-fill', message: (value) => ({ type: 'fill', step: Number(value) }) },
];

export class ComposerBox {
  private readonly box = byId('box');
  private steps: readonly ComposedStep[] = [];
  private filling: number | undefined;

  constructor(
    private readonly editor: ScenarioEditor,
    private readonly post: (message: ComposerPageMessage) => void,
  ) {
    startBox();
    this.box.addEventListener('click', (event) => this.followClick(event));
  }

  show(html: string, steps: readonly ComposedStep[]): void {
    this.box.innerHTML = html;
    this.steps = steps;
    drawBox();
    this.markCurrent();
  }

  // The Box shrinks while a box is filled: the one filled must stay in sight.
  fill(line: number | undefined): void {
    this.filling = line;
    this.markCurrent();
    this.box.querySelector('.current')?.scrollIntoView({ block: 'nearest' });
  }

  stopFilling(): void {
    this.filling = undefined;
    this.markCurrent();
  }

  markCurrent(): void {
    const line = this.filling ?? this.editor.caretLine();
    for (const node of this.box.querySelectorAll<HTMLElement>('[data-step]')) {
      const step = this.steps[Number(node.dataset.step)];
      node.classList.toggle('current', step !== undefined && !step.fromBackground && step.line === line);
    }
  }

  private followClick(event: MouseEvent): void {
    const target = event.target as Element;
    const detach = target.closest<HTMLElement>('[data-detach]');
    if (detach) {
      this.post({ type: 'unassign', item: detach.dataset.detach! });
      return;
    }
    const link = BOX_LINKS.map((candidate) => ({ candidate, node: target.closest(`[${candidate.attribute}]`) })).find(({ node }) => node !== null);
    if (link) {
      event.preventDefault();
      this.post(link.candidate.message(link.node!.getAttribute(link.candidate.attribute)!));
      return;
    }
    this.selectStepOf(target.closest<HTMLElement>('[data-step]'));
  }

  private selectStepOf(card: HTMLElement | null): void {
    const step = card === null ? undefined : this.steps[Number(card.dataset.step)];
    if (step === undefined || step.fromBackground) return;
    this.editor.selectLine(step.line);
    this.markCurrent();
  }
}
