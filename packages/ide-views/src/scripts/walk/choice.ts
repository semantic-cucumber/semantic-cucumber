import type { ChoiceStep, WizardOption } from '@semantic-cucumber/cucumber/lsp-protocol';

import { element } from '../dom-element';
import { inlineField } from './choice-inline-field';
import { optionElement } from './choice-option';
import { filtersOf, isMarked, isSearchable, matches, pinnedOf } from './choice-rules';
import { answer, answersGiven, depart, leave, type WalkSession } from './walk-session';

type Section = ChoiceStep['sections'][number];

export function drawChoice(session: WalkSession, step: ChoiceStep): void {
  new ChoiceList(session, step).draw();
}

class ChoiceList {
  private readonly marked: boolean;
  private readonly searchable: boolean;
  private readonly filter: HTMLInputElement;
  private readonly list: HTMLElement;
  private readonly nothing = element('div', { class: 'empty', role: 'status' });
  private readonly pinned: HTMLElement;
  private readonly chips: HTMLElement;
  private chip: string | undefined;
  private opened: string | undefined;
  private typed = '';
  private active = 0;
  private visible: WizardOption[] = [];

  constructor(
    private readonly session: WalkSession,
    private readonly step: ChoiceStep,
  ) {
    this.marked = isMarked(step);
    this.searchable = isSearchable(step);
    const rows = 'rows' + (this.marked ? '' : ' bare');
    const filter = session.state.labels.filter;
    // A server up to 0.1.2 gives no such label: without it, a screen reader would not say what the group is.
    this.chips = element('div', { class: 'filters', role: 'group', 'aria-label': 'Filters' });
    this.filter = element('input', { class: 'field', type: 'text', placeholder: filter, 'aria-label': filter, role: 'combobox', 'aria-autocomplete': 'list', 'aria-expanded': 'true', 'aria-controls': 'options' });
    this.list = element('div', { class: 'list ' + rows, id: 'options', role: 'listbox', 'aria-label': step.label, 'aria-owns': 'pinned-options', tabindex: this.searchable ? undefined : '0' });
    this.pinned = element('div', { class: 'pinned ' + rows, id: 'pinned-options', role: 'group' });
  }

  draw(): void {
    const { card } = this.session.elements;
    for (const label of filtersOf(this.step)) this.chips.append(element('button', { type: 'button', class: 'filter', 'aria-pressed': 'false', onclick: () => this.toggleChip(label) }, label));
    this.filter.addEventListener('input', () => {
      this.active = 0;
      this.drawList();
    });
    this.keys().addEventListener('keydown', (event) => this.followKey(event));
    if (filtersOf(this.step).length > 0) card.append(this.chips);
    if (this.searchable) card.append(this.filter);
    card.append(this.list, this.nothing, this.pinned);
    this.drawList();
    // A step that cannot tell which suggestion is right starts on none: Enter would follow its guess unread.
    this.active = this.step.startsUnchosen ? -1 : Math.max(0, this.visible.findIndex((option) => option.suggested));
    this.highlight();
    this.keys().focus();
  }

  private keys(): HTMLElement {
    return this.searchable ? this.filter : this.list;
  }

  private followKey(event: KeyboardEvent): void {
    const chosen = this.visible[this.active];
    if (event.key === 'ArrowDown') this.moveTo(Math.min(this.active + 1, this.visible.length - 1), event);
    else if (event.key === 'ArrowUp') this.moveTo(Math.max(this.active - 1, 0), event);
    else if (event.key === 'Enter' && chosen) this.choose(chosen, this.nodes()[this.active]!);
    else if (event.key === 'Backspace' && this.filter.value === '' && answersGiven(this.session.state) > 0) leave(this.session, { type: 'back' });
  }

  private moveTo(index: number, event: KeyboardEvent): void {
    this.active = index;
    this.highlight();
    event.preventDefault();
  }

  private toggleChip(label: string): void {
    this.chip = this.chip === label ? undefined : label;
    for (const button of this.chips.children) {
      button.classList.toggle('on', button.textContent === this.chip);
      button.setAttribute('aria-pressed', String(button.textContent === this.chip));
    }
    this.active = 0;
    this.drawList();
    this.filter.focus();
  }

  private choose(option: WizardOption, node: HTMLElement): void {
    if (option.input) this.open(option, node);
    else answer(this.session, option.id, node, option.label);
  }

  // Choosing the way already writes it: the ghost leaves as the first preview of it comes back.
  private open(option: WizardOption, node: HTMLElement): void {
    depart(this.session, node, option.input?.value || option.label);
    this.opened = option.id;
    this.typed = option.input?.value ?? '';
    this.active = this.visible.indexOf(option);
    this.drawList();
    this.highlight();
  }

  private optionNode(option: WizardOption): HTMLElement {
    const index = this.visible.length;
    this.visible.push(option);
    const hover = () => {
      if (this.active === index) return;
      this.active = index;
      this.highlight({ scroll: false });
    };
    return optionElement(option, { index, active: index === this.active, marked: this.marked }, this.session.state.labels, { choose: (node) => this.choose(option, node), hover });
  }

  private answersOf(option: WizardOption): HTMLElement[] {
    const node = this.optionNode(option);
    if (this.opened !== option.id || !option.input) return [node];
    return [node, inlineField(this.session, this.step, { ...option, input: option.input }, this.typed, (value) => (this.typed = value))];
  }

  private drawSection(section: Section, sectionIndex: number): void {
    const options = section.options.filter((option) => matches(option, this.filter.value, this.chip));
    if (options.length === 0) return;
    const heading = section.label ? element('div', { class: 'section', id: 'section-' + sectionIndex }, section.label) : undefined;
    const answers = options.flatMap((option) => this.answersOf(option));
    this.list.append(element('div', { class: 'group', role: 'group', 'aria-labelledby': heading?.id }, heading, ...answers));
  }

  // A status rewritten as it stands is announced again at each keystroke.
  private sayWhyEmpty(): void {
    const { labels } = this.session.state;
    const said = this.visible.length > 0 ? '' : this.step.sections.some((section) => section.options.length > 0) ? labels.nothingMatches : labels.nothingDeclared;
    if (this.nothing.textContent !== said) this.nothing.textContent = said;
  }

  private drawList(): void {
    this.list.replaceChildren();
    this.pinned.replaceChildren();
    this.visible = [];
    this.step.sections.forEach((section, index) => this.drawSection(section, index));
    this.sayWhyEmpty();
    for (const option of pinnedOf(this.step)) this.pinned.append(this.optionNode(option));
    this.pinned.hidden = pinnedOf(this.step).length === 0;
    this.highlight({ scroll: false });
  }

  private nodes(): HTMLElement[] {
    return [...this.list.querySelectorAll<HTMLElement>('.option'), ...this.pinned.querySelectorAll<HTMLElement>('.option')];
  }

  private highlight({ scroll } = { scroll: true }): void {
    const nodes = this.nodes();
    nodes.forEach((node, index) => {
      node.classList.toggle('active', index === this.active);
      node.setAttribute('aria-selected', String(index === this.active));
    });
    const current = nodes[this.active];
    if (current) this.keys().setAttribute('aria-activedescendant', current.id);
    else this.keys().removeAttribute('aria-activedescendant');
    if (scroll) current?.scrollIntoView({ block: 'nearest' });
  }
}
