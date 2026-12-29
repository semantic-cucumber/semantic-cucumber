import type { ComposerPageMessage, ComposerTexts } from '../../messages/composer-messages';
import { icon } from '../codicon';
import { byId } from '../dom-element';

export type Mark = keyof ComposerTexts['marks'];

export interface MarkedLine {
  readonly line: number;
  readonly mark: Mark;
}

const MARK_CODICONS: Readonly<Record<Mark, string>> = { done: 'pass-filled', partial: 'edit', fill: 'circle-large-outline', migrate: 'sync' };
const EDIT_PAUSE_MILLISECONDS = 150;

export class ScenarioEditor {
  private readonly scenario = byId<HTMLTextAreaElement>('scenario');
  private readonly gutter = byId('gutter');
  private marks: readonly MarkedLine[] = [];
  private pendingEdit: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private readonly texts: ComposerTexts,
    private readonly post: (message: ComposerPageMessage) => void,
  ) {
    this.scenario.addEventListener('scroll', () => (this.gutter.scrollTop = this.scenario.scrollTop));
    this.scenario.addEventListener('input', () => this.edited());
    window.addEventListener('resize', () => this.fit());
  }

  onCaretMoved(listener: () => void): void {
    for (const event of ['keyup', 'click', 'select']) this.scenario.addEventListener(event, listener);
  }

  // What the author is typing wins over an echo of it.
  showEcho(text: string): void {
    if (this.pendingEdit !== undefined || this.scenario.value === text) return;
    const caret = this.scenario.selectionStart;
    this.scenario.value = text;
    this.scenario.setSelectionRange(caret, caret);
    this.fit();
  }

  showMarks(marks: readonly MarkedLine[]): void {
    this.marks = marks;
    this.drawGutter();
  }

  // What is being typed reaches the IDE first: what follows goes among it.
  flushEdit(): void {
    if (this.pendingEdit === undefined) return;
    clearTimeout(this.pendingEdit);
    this.pendingEdit = undefined;
    this.post({ type: 'edit', text: this.scenario.value });
  }

  caretLine(): number {
    return this.scenario.value.slice(0, this.scenario.selectionStart).split('\n').length - 1;
  }

  selectLine(line: number): void {
    const lines = this.scenario.value.split('\n');
    if (line < 0 || line >= lines.length) return;
    const start = lines.slice(0, line).reduce((length, text) => length + text.length + 1, 0);
    this.select(start, start + lines[line]!.length);
  }

  select(start: number, end: number): void {
    this.scenario.focus();
    this.scenario.setSelectionRange(start, end);
  }

  private edited(): void {
    this.fit();
    this.drawGutter();
    clearTimeout(this.pendingEdit);
    this.pendingEdit = setTimeout(() => {
      this.pendingEdit = undefined;
      this.post({ type: 'edit', text: this.scenario.value });
    }, EDIT_PAUSE_MILLISECONDS);
  }

  // The scenario shows whole, up to its share of the page: a cut-off scenario hides the steps the boxes stand for.
  private fit(): void {
    this.scenario.style.height = 'auto';
    this.scenario.style.height = this.scenario.scrollHeight + 2 + 'px';
    this.gutter.style.height = this.scenario.offsetHeight + 'px';
  }

  // One row per line of the scenario, kept level with it as it scrolls: a mark beside another line would lie.
  private drawGutter(): void {
    const byLine = new Map(this.marks.map((entry) => [entry.line, entry.mark]));
    this.gutter.replaceChildren(...this.scenario.value.split('\n').map((_line, index) => this.gutterRow(byLine.get(index))));
    this.gutter.scrollTop = this.scenario.scrollTop;
  }

  private gutterRow(mark: Mark | undefined): HTMLElement {
    const row = document.createElement('div');
    if (mark === undefined) return row;
    row.className = mark;
    row.title = this.texts.marks[mark];
    row.append(icon(MARK_CODICONS[mark]));
    return row;
  }
}
