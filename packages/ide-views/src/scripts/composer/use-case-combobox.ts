import type { ChosenUseCase } from '@semantic-cucumber/cucumber/lsp-protocol';

import { byId } from '../dom-element';

const USE_CASES_SHOWN = 6;

export interface UseCaseListener {
  readonly changed: (answered: boolean) => void;
  readonly submitted: () => void;
}

// The list waits for the field to be clicked, so the dialog opens small over the Box it is about.
export class UseCaseCombobox {
  private readonly field = byId<HTMLInputElement>('new-use-case');
  private readonly list = byId('use-cases');
  private readonly options = [...this.list.querySelectorAll<HTMLElement>('[data-use-case]')];
  private chosen: string | undefined;

  constructor(private readonly listener: UseCaseListener) {
    this.field.addEventListener('input', () => this.typed());
    this.field.addEventListener('focus', () => this.showMatching());
    // An option takes the focus on its way to be clicked: leaving the field for it keeps the list open.
    this.field.addEventListener('blur', (event) => {
      if (!(event.relatedTarget instanceof Node && this.list.contains(event.relatedTarget))) this.list.hidden = true;
    });
    this.field.addEventListener('keydown', (event) => this.followKey(event));
    for (const option of this.options) option.addEventListener('click', () => this.choose(option));
  }

  reset(): void {
    this.chosen = undefined;
    this.field.value = '';
    this.list.hidden = true;
    this.refresh();
  }

  answer(): ChosenUseCase {
    return this.chosen === undefined ? { described: this.field.value.trim() } : { existing: this.chosen };
  }

  private typed(): void {
    const text = this.searched();
    this.chosen = this.options.find((option) => descriptionOf(option).toLowerCase() === text)?.dataset.useCase;
    this.showMatching();
  }

  private followKey(event: KeyboardEvent): void {
    const active = this.activeOption();
    if (event.key === 'ArrowDown') this.moveActive(1);
    else if (event.key === 'ArrowUp') this.moveActive(-1);
    else if (event.key === 'Enter' && active !== undefined) this.choose(active);
    else if (event.key === 'Enter') this.listener.submitted();
    else if (event.key === 'Escape' && !this.list.hidden) this.list.hidden = true;
    else return;
    event.preventDefault();
    event.stopPropagation();
  }

  private choose(option: HTMLElement): void {
    this.chosen = option.dataset.useCase;
    this.field.value = descriptionOf(option);
    this.refresh();
    this.field.focus();
    this.list.hidden = true;
  }

  private moveActive(step: 1 | -1): void {
    if (this.list.hidden) this.showMatching();
    const options = this.options.filter((option) => !option.hidden);
    if (options.length === 0) return;
    const active = this.activeOption();
    const from = active === undefined && step < 0 ? 0 : options.indexOf(active!);
    const next = options[(from + step + options.length) % options.length]!;
    options.forEach((option) => option.classList.toggle('active', option === next));
    next.scrollIntoView({ block: 'nearest' });
  }

  private activeOption(): HTMLElement | undefined {
    return this.options.find((option) => !option.hidden && option.classList.contains('active'));
  }

  private showMatching(): void {
    this.refresh();
    this.list.hidden = this.options.every((option) => option.hidden);
  }

  private searched(): string {
    return this.field.value.trim().toLowerCase();
  }

  private refresh(): void {
    const text = this.searched();
    const matching = this.options.filter((option) => isOffered(option, text));
    const shown = matching.slice(0, USE_CASES_SHOWN);
    for (const option of this.options) {
      option.hidden = !shown.includes(option);
      option.classList.remove('active');
      option.classList.toggle('chosen', option.dataset.useCase === this.chosen);
    }
    const more = byId('use-case-more');
    more.textContent = (more.dataset.text ?? '').replace('{count}', String(matching.length - shown.length));
    more.hidden = matching.length <= shown.length;
    byId('use-case-new').hidden = text === '' || this.chosen !== undefined;
    this.listener.changed(text !== '' || this.chosen !== undefined);
  }
}

function descriptionOf(option: HTMLElement): string {
  return option.querySelector('span')?.textContent ?? '';
}

function isOffered(option: HTMLElement, text: string): boolean {
  if (text === '') return option.dataset.inDomain === 'true';
  const searched = (option.textContent ?? '').toLowerCase();
  return text.split(/\s+/).every((word) => searched.includes(word));
}
