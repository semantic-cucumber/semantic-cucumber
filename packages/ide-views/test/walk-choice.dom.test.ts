// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { WizardStep } from '@semantic-cucumber/cucumber/lsp-protocol';

import { press, typeInto, walkPage } from './walk-page.dom';
import { choice, option } from './wizard.fixture';

const CHOICE = choice([], {
  question: 'What do you want to check?',
  filters: ['database'],
  sections: [
    { label: 'Suggested by the step', options: [option('row', 'A row is created', { suggested: true, description: 'Then.Created', tags: ['database'] })] },
    {
      label: 'Something happened',
      options: [option('call', 'An API is called'), option('message', 'A message is sent'), option('mail', 'A mail is sent'), option('push', 'A push is sent'), option('state', 'Data is in a state', { tags: ['database'] })],
    },
  ],
  pinned: [option('known', 'I know the check I want')],
});

const page = (step: WizardStep = CHOICE) => {
  walkPage(step);
  return document.querySelector<HTMLElement>('input.field') ?? document.querySelector<HTMLElement>('[role="listbox"]')!;
};

const announced = (focused: Element) => document.getElementById(focused.getAttribute('aria-activedescendant') ?? '');
const selected = () => [...document.querySelectorAll('[role="option"][aria-selected="true"]')];
describe('the answers of the assistant, as a screen reader follows them', () => {
  beforeEach(() => document.body.replaceChildren());
  afterEach(() => vi.restoreAllMocks());

  it('start on the answer the step suggests, announced with its suggestion before its description', () => {
    const field = page();

    const answer = announced(field)!;
    expect(answer.getAttribute('aria-label')).toBe('A row is created');
    expect(answer.getAttribute('aria-describedby')!.split(' ').map((id) => document.getElementById(id)?.textContent)).toEqual(['suggested by the step', 'Then.Created']);
  });

  it('start on none when the step says it cannot choose, Enter answering nothing until the arrows reach one', () => {
    const posted = walkPage({ ...CHOICE, startsUnchosen: true }).posted;
    const field = document.querySelector<HTMLElement>('input.field')!;

    expect(field.hasAttribute('aria-activedescendant')).toBe(false);
    expect(selected()).toEqual([]);
    press(field, 'Enter');
    expect(posted).toEqual([]);

    press(field, 'ArrowDown');
    expect(announced(field)?.getAttribute('aria-label')).toBe('A row is created');
  });

  it('announce the answer the arrows reach, the only one selected, a pinned answer included', () => {
    const field = page();

    press(field, 'ArrowDown');
    expect(announced(field)?.getAttribute('aria-label')).toBe('An API is called');
    for (let step = 0; step < 6; step += 1) press(field, 'ArrowDown');

    expect(announced(field)?.getAttribute('aria-label')).toBe('I know the check I want');
    expect(selected()).toEqual([announced(field)]);
  });

  it('announce the answer typing leaves first, never one the filter took away', () => {
    const field = page();
    press(field, 'ArrowDown');
    press(field, 'ArrowDown');
    press(field, 'ArrowDown');

    typeInto(field, 'mail');

    expect(announced(field)?.getAttribute('aria-label')).toBe('A mail is sent');
    expect(selected()).toEqual([announced(field)]);
  });

  it('name the group of chips', () => {
    page();

    expect(document.querySelector('.filters')!.getAttribute('aria-label')).toBe('Filters');
  });

  it('announce the first answer a chip leaves', () => {
    const field = page();
    press(field, 'ArrowDown');
    press(field, 'ArrowDown');

    document.querySelector<HTMLButtonElement>('button.filter')!.click();

    expect(announced(field)?.getAttribute('aria-label')).toBe('A row is created');
    expect(selected()).toEqual([announced(field)]);
  });

  it('hold every answer in one list named by the question, each section a group named by its heading', () => {
    page();

    const lists = [...document.querySelectorAll('[role="listbox"]')];
    expect(lists.map((list) => list.getAttribute('aria-label'))).toEqual(['What']);
    const owned = (lists[0]!.getAttribute('aria-owns') ?? '').split(' ').filter(Boolean).map((id: string) => document.getElementById(id)!);
    const children = [...lists[0]!.children, ...owned];
    expect(children.every((child) => child.getAttribute('role') === 'group')).toBe(true);
    expect(children.map((group) => document.getElementById(group.getAttribute('aria-labelledby') ?? '')?.textContent ?? group.getAttribute('aria-label'))).toEqual(['Suggested by the step', 'Something happened', null]);
  });

  it('say outside the list, as a status, that nothing matches what was typed, announcing no answer', () => {
    const field = page({ ...CHOICE, pinned: [] });

    typeInto(field, 'nothing like this');

    expect(document.querySelector('[role="listbox"] [role="option"]')).toBeNull();
    const status = document.querySelector('[role="status"].empty')!;
    expect(status.textContent).toBe('Nothing matches');
    expect(status.closest('[role="listbox"]')).toBeNull();
    expect(field.hasAttribute('aria-activedescendant')).toBe(false);
  });

  it('say that nothing matches once, however long the typing that keeps matching nothing', async () => {
    const field = page({ ...CHOICE, pinned: [] });
    const status = document.querySelector('[role="status"].empty')!;
    const writes: MutationRecord[] = [];
    new MutationObserver((records) => writes.push(...records)).observe(status, { childList: true, characterData: true, subtree: true });

    typeInto(field, 'nothing like');
    typeInto(field, 'nothing like this');
    typeInto(field, 'nothing like this at all');

    await new Promise((resolve) => setTimeout(resolve));
    expect(writes).toHaveLength(1);
  });

  it('scroll to the answer the arrows reach, never as the typing redraws the list', () => {
    const field = page();
    const scrolled = vi.spyOn(HTMLElement.prototype, 'scrollIntoView');

    typeInto(field, 'sent');
    expect(scrolled).not.toHaveBeenCalled();

    press(field, 'ArrowDown');
    expect(scrolled).toHaveBeenCalledTimes(1);
  });

  it('are announced from the list itself when too few to be filtered', () => {
    const list = page({ ...CHOICE, filters: [], sections: [{ options: [option('call', 'An API is called'), option('message', 'A message is sent')] }], pinned: [] });

    expect(list.getAttribute('tabindex')).toBe('0');
    press(list, 'ArrowDown');

    expect(announced(list)?.getAttribute('aria-label')).toBe('A message is sent');
    expect(selected()).toEqual([announced(list)]);
  });

  it('keep announced the answer whose value is being typed beneath it, the focus in its field', async () => {
    const field = page({ ...CHOICE, sections: [...CHOICE.sections, { label: 'By its value', options: [option('named', 'A row named', { input: { placeholder: 'name', value: '' } })] }] });

    document.querySelector<HTMLElement>('#' + CSS.escape(document.querySelector('[aria-label="A row named"]')!.id))!.click();
    await new Promise((resolve) => setTimeout(resolve));

    expect(announced(field)?.getAttribute('aria-label')).toBe('A row named');
    expect(selected()).toEqual([announced(field)]);
    expect(document.activeElement).toBe(document.querySelector('input.field.inline'));
  });
});
