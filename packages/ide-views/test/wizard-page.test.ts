// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ChecksStep, WizardLabels, WizardState } from '@semantic-cucumber/cucumber/lsp-protocol';

import type { MessageToWizardPage, WizardPageMessage } from '../src/messages/wizard-messages';
import { wizardPage } from '../src/wizard-page';
import { openInEditor, type PageInEditor } from './page-in-editor';
import { TEST_HOST } from './test-host';
import { choice, fileOf, LABELS, option, stateOf, textStep } from './wizard.fixture';

const page = wizardPage(TEST_HOST);

const FEW = choice([option('row', 'A row is created'), option('call', 'An API is called')]);
const MANY = choice(['a', 'b', 'c', 'd', 'e', 'f'].map((id) => option(id, 'Answer ' + id)));
const TEXT = textStep();

let editor: PageInEditor<MessageToWizardPage, WizardPageMessage>;
const opened = (more: Partial<WizardState>, kept?: unknown) => {
  editor = openInEditor(page, kept);
  editor.send({ type: 'state', state: stateOf(more) });
  return editor;
};
const sent = (type: WizardPageMessage['type']) => editor.posted.filter((message) => message.type === type);
const byId = <Element extends HTMLElement>(id: string) => document.getElementById(id) as Element;
const press = (target: Element, key: string, more: KeyboardEventInit = {}) => target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, ...more }));
const type = (field: Element, text: string) => {
  (field as HTMLInputElement).value = text;
  field.dispatchEvent(new Event('input', { bubbles: true }));
};
const settle = () => new Promise((resolve) => setTimeout(resolve, 30));
const options = () => [...document.querySelectorAll<HTMLElement>('[role="option"]')];
const active = () => document.querySelector<HTMLElement>('.option.active');
const preview = (code: string, file = 'steps/ordering.steps.ts') => ({ title: 'The code to be written', file, code });

beforeEach(() => {
  vi.stubGlobal('requestAnimationFrame', (callback: () => void) => setTimeout(callback, 0));
  HTMLElement.prototype.animate = vi.fn(() => ({ finished: Promise.resolve() })) as unknown as HTMLElement['animate'];
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('the page of an assistant', () => {
  it('asks the editor for the state once loaded', () => {
    opened({});

    expect(editor.posted[0]).toEqual({ type: 'ready' });
  });

  it('cancels straight away while the editor has sent no state yet', () => {
    editor = openInEditor(page);

    byId('cancel').click();

    expect(sent('cancel')).toEqual([{ type: 'cancel' }]);
  });

  it('names what it creates and from what, as the server says', () => {
    opened({ step: FEW });

    expect(byId('title').textContent).toBe('New check');
    expect(byId('subject').textContent).toBe('Then the order is placed');
  });
});

describe('a list of answers', () => {
  it('lets the keyboard choose, Enter answering the option the arrows reached', () => {
    opened({ step: FEW });

    press(document.activeElement!, 'ArrowDown');
    press(document.activeElement!, 'Enter');

    expect(sent('answer')).toEqual([{ type: 'answer', step: 'what', value: 'call' }]);
  });

  it('goes back on Backspace once an answer was given', () => {
    opened({ step: MANY, answered: 1 });

    press(document.activeElement!, 'Backspace');

    expect(sent('back')).toHaveLength(1);
  });

  it('goes back on Backspace for a server that counts no answer, once the recap holds one', () => {
    const { answered, ...uncounted } = stateOf({ step: MANY, recap: { lines: [{ text: 'An answer', index: 0 }] } });
    editor = openInEditor(page);
    editor.send({ type: 'state', state: uncounted as WizardState });

    press(document.activeElement!, 'Backspace');

    expect(sent('back')).toHaveLength(1);
  });

  it('stays on the question on Backspace before any answer', () => {
    opened({ step: MANY });

    press(document.activeElement!, 'Backspace');

    expect(sent('back')).toEqual([]);
  });

  it('stays on the question on Backspace while a filter is typed', () => {
    opened({ step: MANY, answered: 1 });

    type(document.activeElement!, 'b');
    press(document.activeElement!, 'Backspace');

    expect(sent('back')).toEqual([]);
  });

  it('offers the filter only for a list long enough to search, the keyboard choosing from the list otherwise', () => {
    opened({ step: FEW });
    expect(document.querySelector('input.field')).toBeNull();
    expect(document.activeElement?.getAttribute('role')).toBe('listbox');

    opened({ step: MANY });
    expect(document.activeElement).toBe(document.querySelector('input.field'));
  });

  it('offers the filter for a short list that has chips', () => {
    opened({ step: { ...FEW, filters: ['database'] } });

    expect(document.activeElement).toBe(document.querySelector('input.field'));
  });

  it('filters by the chip of its step, beside the text typed', () => {
    opened({ step: choice([option('row', 'A row is created', { tags: ['database'] }), option('call', 'An API is called')], { filters: ['database'] }) });

    document.querySelector<HTMLButtonElement>('button.filter')!.click();

    expect(options().map((node) => node.getAttribute('aria-label'))).toEqual(['A row is created']);
    expect(document.querySelector('button.filter')!.getAttribute('aria-pressed')).toBe('true');
  });

  it('starts on the option the step suggests, the first one when none is', () => {
    opened({ step: choice([option('row', 'A row'), option('call', 'A call', { suggested: true })]) });
    expect(active()?.getAttribute('aria-label')).toBe('A call');

    opened({ step: FEW });
    expect(active()?.getAttribute('aria-label')).toBe('A row is created');
  });

  it('draws no icon beside options when none of the list is suggested or marked', () => {
    opened({ step: FEW });

    expect(document.querySelector('.option .codicon')).toBeNull();
    expect(document.querySelector('[role="listbox"]')!.classList.contains('bare')).toBe(true);
  });

  it('draws the icon of each option once one is marked: a bulb for the suggested one, its intention, else a dot', () => {
    opened({ step: choice([option('who', 'A customer', { intention: 'actorHuman' }), option('row', 'A row', { suggested: true }), option('call', 'A call')]) });

    expect(options().map((node) => node.querySelector('.codicon')!.className)).toEqual(['codicon codicon-person', 'codicon codicon-lightbulb', 'codicon codicon-circle-small']);
    expect(document.querySelector('[role="listbox"]')!.classList.contains('bare')).toBe(false);
  });

  it('keeps its icons out of what a screen reader announces', () => {
    opened({ step: choice([option('row', 'A row', { suggested: true })]) });

    expect(document.querySelector('.codicon')!.getAttribute('aria-hidden')).toBe('true');
  });

  it('names each answer by its label alone, its description and its detail said apart', () => {
    opened({ step: choice([option('row', 'A row', { description: 'Then.Created', detail: 'in orders' })]) });

    const answer = options()[0]!;
    expect(answer.getAttribute('aria-label')).toBe('A row');
    expect(answer.getAttribute('aria-describedby')!.split(' ').map((id) => byId(id).textContent)).toEqual(['Then.Created', 'in orders']);
    expect(answer.querySelector('.description')!.textContent).toBe('Then.Created');
  });

  it('says of the suggested option that it is only once the library names it', () => {
    const { suggested, ...older } = LABELS;
    opened({ step: choice([option('row', 'A row', { suggested: true })]), labels: older as WizardLabels });

    expect(document.querySelector('.said-apart')).toBeNull();
  });

  it('says in the words of the state why a list is empty', () => {
    opened({ step: choice([]) });
    expect(document.querySelector('.empty')!.textContent).toBe('Nothing declared yet');

    opened({ step: MANY });
    type(document.activeElement!, 'nowhere');
    expect(document.querySelector('.empty')!.textContent).toBe('Nothing matches');
  });
});

describe('an option that needs a value', () => {
  const NAMED = choice([option('byName', 'By its name', { input: { value: '', placeholder: 'a name', chips: [{ label: 'orders', title: 'The table orders' }] } }), option('call', 'A call')]);
  const field = () => document.querySelector<HTMLInputElement>('input.field.inline')!;

  it('opens its field under the option chosen, checked as typed for the preview', async () => {
    opened({ step: NAMED });
    options()[0]!.click();
    await settle();

    expect(field().placeholder).toBe('a name');
    expect(field().getAttribute('aria-label')).toBe('By its name');
    type(field(), 'orders');
    expect(sent('check').at(-1)).toEqual({ type: 'check', step: 'what', value: 'byName:orders', preview: true });
  });

  it('opens it as well when Enter chooses the option', async () => {
    opened({ step: NAMED });
    press(document.activeElement!, 'Enter');
    await settle();

    expect(field()).not.toBeNull();
    expect(sent('answer')).toEqual([]);
  });

  it('answers with the value once the check accepts it, by Enter or by Continue', async () => {
    opened({ step: NAMED });
    options()[0]!.click();
    await settle();
    type(field(), 'orders');
    press(field(), 'Enter');
    expect(sent('answer')).toEqual([]);

    editor.send({ type: 'check', step: 'what', ok: true });
    press(field(), 'Enter');
    byId<HTMLButtonElement>('next').click();

    expect(sent('answer')).toEqual([
      { type: 'answer', step: 'what', value: 'byName:orders' },
      { type: 'answer', step: 'what', value: 'byName:orders' },
    ]);
  });

  it('writes an example in place of what was typed, checking it', async () => {
    opened({ step: NAMED });
    options()[0]!.click();
    await settle();
    type(field(), 'ord');

    document.querySelector<HTMLButtonElement>('.inline .chip')!.click();

    expect(field().value).toBe('orders');
    expect(sent('check').at(-1)).toEqual({ type: 'check', step: 'what', value: 'byName:orders', preview: true });
  });
});

describe('a text to type', () => {
  it('sends each text typed to be checked, Continue answering once the check accepts it', () => {
    opened({ step: TEXT });
    const input = document.querySelector<HTMLInputElement>('input.field')!;
    type(input, 'payments');

    expect(sent('check').at(-1)).toEqual({ type: 'check', step: 'name', value: 'payments' });
    expect(byId<HTMLButtonElement>('next').disabled).toBe(true);
    editor.send({ type: 'check', step: 'name', ok: true });
    byId<HTMLButtonElement>('next').click();
    expect(sent('answer')).toEqual([{ type: 'answer', step: 'name', value: 'payments' }]);
  });

  it('takes code in a box of several lines, Enter going to the next line, Cmd/Ctrl+Enter answering', () => {
    opened({ step: { ...TEXT, multiline: true } });
    const box = document.querySelector('textarea.field.code')!;
    editor.send({ type: 'check', step: 'name', ok: true });

    press(box, 'Enter');
    expect(sent('answer')).toEqual([]);
    press(box, 'Enter', { metaKey: true });
    press(box, 'Enter', { ctrlKey: true });
    expect(sent('answer')).toHaveLength(2);
  });

  it('offers a way to leave the code for later', () => {
    opened({ step: { ...TEXT, multiline: true, later: 'Later' } });

    document.querySelector<HTMLButtonElement>('button.later')!.click();

    expect(sent('answer')).toEqual([{ type: 'answer', step: 'name', value: '' }]);
  });
});

describe('boxes to tick', () => {
  const CHECKS: ChecksStep = {
    kind: 'checks',
    id: 'fields',
    label: 'Fields',
    question: 'Which fields?',
    items: [
      { id: 'total', label: 'total', checked: true, detail: '42' },
      { id: 'status', label: 'status', checked: false, note: 'Not proposed: it changes on each run' },
    ],
  };

  it('ticks as the server proposes, each with its value and why it is not proposed', () => {
    opened({ step: CHECKS });

    expect([...document.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')].map((box) => box.checked)).toEqual([true, false]);
    expect(document.querySelector('.check-detail')!.textContent).toBe('42');
    expect(document.querySelector('.check-note')!.textContent).toBe('Not proposed: it changes on each run');
  });

  it('answers by Continue with the ids ticked', () => {
    opened({ step: CHECKS });
    document.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')[1]!.checked = true;

    byId<HTMLButtonElement>('next').click();

    expect(sent('answer')).toEqual([{ type: 'answer', step: 'fields', value: '["total","status"]' }]);
  });
});

describe('the recap of the answers', () => {
  it('draws a line per answer, each going back to its question, then the part being walked', () => {
    opened({ step: FEW, answered: 2, recap: { heading: 'The check', lines: [{ text: 'A customer', index: 0 }, { text: 'Its name', index: 1, depth: 1 }] } });

    const lines = [...byId('trail').querySelectorAll('button')];
    expect(lines.map((line) => line.textContent)).toEqual(['A customer', 'Its name']);
    expect(lines.map((line) => line.className)).toEqual(['', 'nested']);
    expect(byId('trail').querySelector('.part')!.textContent).toBe('The check');
    lines[1]!.click();
    expect(sent('goto')).toEqual([{ type: 'goto', index: 1 }]);
  });

  it('allows Back once an answer was given', () => {
    opened({ step: FEW });
    expect(byId<HTMLButtonElement>('back').disabled).toBe(true);

    opened({ step: FEW, answered: 1 });
    byId<HTMLButtonElement>('back').click();
    expect(sent('back')).toEqual([{ type: 'back' }]);
  });
});

describe('cancelling', () => {
  it('leaves at once while no answer was given', () => {
    opened({ step: FEW });

    press(document.activeElement!, 'Escape');

    expect(sent('cancel')).toEqual([{ type: 'cancel' }]);
  });

  it('asks first in the page once answers were given, Discard leaving', () => {
    opened({ step: FEW, answered: 1 });

    byId<HTMLButtonElement>('cancel').click();
    expect(document.querySelector('[role="alertdialog"] span')!.textContent).toBe('Discard the answers given?');
    expect(byId('cancel').hidden).toBe(true);
    expect(sent('cancel')).toEqual([]);

    [...document.querySelectorAll<HTMLButtonElement>('[role="alertdialog"] button')].find((button) => button.textContent === 'Discard')!.click();
    expect(sent('cancel')).toEqual([{ type: 'cancel' }]);
  });

  it('goes back to the question on Escape or Keep going', () => {
    opened({ step: FEW, answered: 1 });
    press(document.activeElement!, 'Escape');
    press(document.activeElement!, 'Escape');
    expect(document.querySelector('[role="alertdialog"]')).toBeNull();

    byId<HTMLButtonElement>('cancel').click();
    [...document.querySelectorAll<HTMLButtonElement>('[role="alertdialog"] button')].find((button) => button.textContent === 'Keep going')!.click();
    expect(document.querySelector('[role="alertdialog"]')).toBeNull();
    expect(byId('cancel').hidden).toBe(false);
    expect(sent('cancel')).toEqual([]);
  });
});

describe('the end of the walk', () => {
  const FILES = [
    fileOf('semantics/systems/payments.ts', true, 'Declares the system payments.'),
    fileOf('steps/ordering.steps.ts', false, 'The definition of the step.'),
  ];

  it('lists each file finishing writes, created or modified, with what it brings', () => {
    opened({ answered: 3, finished: true, files: FILES });

    expect(document.querySelector('#card h3')!.textContent).toBe('Files');
    expect([...document.querySelectorAll('.file .codicon')].map((icon) => icon.className)).toEqual(['codicon codicon-diff-added', 'codicon codicon-diff-modified']);
    expect([...document.querySelectorAll('.file .why')].map((why) => why.textContent)).toEqual(FILES.map((file) => file.why));
  });

  it('writes them on Write', () => {
    opened({ answered: 3, finished: true, files: FILES });

    byId<HTMLButtonElement>('next').click();

    expect(byId('next').textContent).toBe('Write');
    expect(sent('finish')).toEqual([{ type: 'finish' }]);
  });
});

describe('the preview of the code', () => {
  const previewLines = () => [...byId('code').querySelectorAll<HTMLElement>('.line')];

  it('is headed by what it shows, as the server names it', () => {
    opened({ step: FEW, preview: preview('const a = 1;') });

    expect(byId('previewTitle').textContent).toBe('The code to be written');
    expect(byId('file').textContent).toBe('steps/ordering.steps.ts');
  });

  it('lights up the lines an answer brings, in the same file only', () => {
    opened({ step: FEW, preview: preview('one\ntwo') });
    editor.send({ type: 'state', state: stateOf({ step: FEW, preview: preview('one\nthree\ntwo') }) });
    expect(previewLines().map((line) => line.classList.contains('added'))).toEqual([false, true, false]);

    editor.send({ type: 'state', state: stateOf({ step: FEW, preview: preview('one\nfour', 'other.ts') }) });
    expect(previewLines().some((line) => line.classList.contains('added'))).toBe(false);
  });

  it('warns above the code of a value the check does not use', () => {
    opened({ step: FEW, preview: preview('one'), warnings: ['The value 42 is not used'] });

    expect(byId('preview').firstElementChild!.className).toBe('warnings');
    expect(byId('preview').querySelector('.warnings p')!.textContent).toBe('The value 42 is not used');
  });

  it('sends a ghost of the answer to the word it wrote, which then pulses', async () => {
    opened({ step: choice([option('orders', 'orders')]), preview: preview("import x from 'y';") });
    options()[0]!.click();
    editor.send({ type: 'state', state: stateOf({ step: FEW, preview: preview("import x from 'y';\nimport z from 'w';\nThen.Created('orders');") }) });
    await settle();

    const flight = vi.mocked(HTMLElement.prototype.animate).mock.calls[0]!;
    expect((flight[1] as KeyframeAnimationOptions).duration).toBeGreaterThanOrEqual(300);
    expect((flight[1] as KeyframeAnimationOptions).duration).toBeLessThanOrEqual(700);
    expect(document.querySelector('.ghost')).toBeNull();
    expect(document.querySelector('mark.landed')!.textContent).toBe('orders');
    expect(document.querySelector('mark.landed')!.closest('.line')!.textContent).toBe("Then.Created('orders');");
  });

  it('pulses the whole line when the word is not in it, the line not an import', async () => {
    opened({ step: choice([option('row', 'A row')]), preview: preview('one') });
    options()[0]!.click();
    editor.send({ type: 'state', state: stateOf({ step: FEW, preview: preview("one\nimport z from 'w';\nThen.Created();") }) });
    await settle();

    expect(previewLines().map((line) => line.classList.contains('pulse'))).toEqual([false, false, true]);
  });

  it('lands without flying under reduced motion', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    opened({ step: choice([option('orders', 'orders')]), preview: preview('one') });
    options()[0]!.click();
    editor.send({ type: 'state', state: stateOf({ step: FEW, preview: preview("one\nThen.Created('orders');") }) });
    await settle();

    expect(HTMLElement.prototype.animate).not.toHaveBeenCalled();
    expect(document.querySelector('mark.landed')!.textContent).toBe('orders');
  });

  it('sends the ghost as soon as a way to find is chosen, then follows the typing without lighting it', async () => {
    const NAMED = choice([option('byName', 'By its name', { input: { value: 'orders' } })]);
    opened({ step: NAMED, preview: preview('one') });
    options()[0]!.click();
    await settle();
    editor.send({ type: 'check', step: 'what', ok: true, preview: preview("one\nThen.Created('orders');") });
    await settle();
    expect(document.querySelector('mark.landed')!.textContent).toBe('orders');

    editor.send({ type: 'check', step: 'what', ok: true, preview: preview("one\nThen.Created('orders');\nmore") });
    await settle();
    expect(previewLines().some((line) => line.classList.contains('added'))).toBe(false);
    expect(HTMLElement.prototype.animate).toHaveBeenCalledTimes(1);
  });
});
