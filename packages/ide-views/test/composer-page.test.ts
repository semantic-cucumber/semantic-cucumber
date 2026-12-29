// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';

import { loadingIndicator } from '../src/loading-html';
import { byId, click, editor, openComposer, opened, page, press, SCENARIO, sent, taskOf } from './composer-page.fixture';
import { stateOf, textStep } from './wizard.fixture';

describe('the page of the composer', () => {
  it('stacks the Box, what a run observed, the band of an assistant, hidden until a box is filled, and the scenario with its button to write it', () => {
    expect(page.indexOf('id="box"')).toBeLessThan(page.indexOf('id="observed"'));
    expect(page.indexOf('id="observed"')).toBeLessThan(page.indexOf('id="band"'));
    expect(page.indexOf('id="band"')).toBeLessThan(page.indexOf('id="scenario"'));
    expect(page).toContain('<section class="band" id="band" hidden>');
    expect(page).toContain('<button type="button" class="action primary" id="write"></button>');
  });

  it('shows a spinner where the Box goes until the server drew it, and says its own words', () => {
    expect(page).toContain(`<main class="box" id="box">${loadingIndicator('Drawing the Box…')}</main>`);
    expect(page).toContain('<p>Each step becomes a box as you type.</p>');
  });

  it('tells the editor it is ready, with the width of the screen', () => {
    openComposer();

    expect(editor.posted).toEqual([{ type: 'ready', screenWidth: window.screen.availWidth }]);
  });
});

describe('the scenario composed', () => {
  it('draws the Box, the band of what was observed and the button the server sends', () => {
    opened();

    expect(byId('title').textContent).toBe('Place an order');
    expect(byId('box').querySelector('.stage')).not.toBeNull();
    expect(byId('observed').hidden).toBe(false);
    expect(byId('observed').querySelector('.observed-heading')).not.toBeNull();
    expect(byId('write').textContent).toBe('Write into the feature');
  });

  it('names a scenario without a title a new scenario', () => {
    opened({ title: '' });

    expect(byId('title').textContent).toBe('New scenario');
  });

  it('marks each line of the scenario beside it, never a line of the background', () => {
    opened();

    const rows = [...byId('gutter').children] as HTMLElement[];
    expect(rows).toHaveLength(4);
    expect(rows.map((row) => row.className)).toEqual(['', 'done', 'fill', 'partial']);
    expect(rows.map((row) => row.title)).toEqual(['', 'Done', 'To fill', 'Left to write']);
    expect(rows[1]!.querySelector('.codicon-pass-filled')).not.toBeNull();
  });

  it('lists what is left to write, each written on a click', () => {
    opened({ tasks: [taskOf('Its definition', 1), taskOf('Its use case', 2)] });

    expect(byId('tasks').hidden).toBe(false);
    const tasks = [...byId('task-list').querySelectorAll('button')];
    expect(tasks.map((task) => task.querySelector('.task-step')!.textContent)).toEqual(['1', '2']);
    tasks[1]!.click();
    expect(sent('task')).toEqual([{ type: 'task', index: 1 }]);
  });

  it('hides the list of what is left to write when nothing is', () => {
    opened();

    expect(byId('tasks').hidden).toBe(true);
  });

  it('writes the scenario into its feature on the button', () => {
    opened();

    click('#write');

    expect(sent('write')).toEqual([{ type: 'write' }]);
  });
});

describe('the Box of the composer', () => {
  it('sends each box to fill, each name to present, each link to code and each item to detach', () => {
    opened();

    click('[data-fill]');
    click('[data-present]');
    click('[data-command]');
    click('[data-detach]');

    expect(editor.posted.slice(-4)).toEqual([
      { type: 'fill', step: 0 },
      { type: 'present', step: 0 },
      { type: 'command', index: 0 },
      { type: 'unassign', item: 'row-1' },
    ]);
  });

  it('selects in the scenario the line of the box clicked, and marks the box as current', () => {
    opened();

    click('[data-step="2"]');

    const scenario = byId<HTMLTextAreaElement>('scenario');
    expect(scenario.value.slice(scenario.selectionStart, scenario.selectionEnd)).toBe('  Then a row is created');
    expect(document.querySelector('[data-step="2"]')!.classList.contains('current')).toBe(true);
    expect(document.querySelector('[data-step="1"]')!.classList.contains('current')).toBe(false);
  });

  it('selects nothing for a step of the background', () => {
    opened();
    const scenario = byId<HTMLTextAreaElement>('scenario');
    scenario.setSelectionRange(0, 0);

    click('[data-step="3"]');

    expect(scenario.selectionEnd).toBe(0);
  });
});

describe('the scenario typed', () => {
  it('sends each edit once the typing pauses', () => {
    vi.useFakeTimers();
    opened();
    const scenario = byId<HTMLTextAreaElement>('scenario');

    scenario.value = SCENARIO + '\n  And';
    scenario.dispatchEvent(new Event('input'));
    scenario.value = SCENARIO + '\n  And it';
    scenario.dispatchEvent(new Event('input'));
    expect(sent('edit')).toEqual([]);
    vi.advanceTimersByTime(200);

    expect(sent('edit')).toEqual([{ type: 'edit', text: SCENARIO + '\n  And it' }]);
  });

  it('keeps what the author types over an echo of it', () => {
    vi.useFakeTimers();
    opened();
    const scenario = byId<HTMLTextAreaElement>('scenario');
    scenario.value = SCENARIO + '\n  And';
    scenario.dispatchEvent(new Event('input'));

    editor.send({ type: 'scenario', text: SCENARIO });

    expect(scenario.value).toBe(SCENARIO + '\n  And');
  });

  it('keeps the gutter of marks as tall as the scenario it stands beside', () => {
    opened();
    const scenario = byId<HTMLTextAreaElement>('scenario');

    scenario.dispatchEvent(new Event('input'));

    expect(byId('gutter').style.height).toBe(scenario.offsetHeight + 'px');
  });

  it('selects the phrase the extension wrote, unfolding the scenario', () => {
    opened();
    click('#fold-scenario');

    editor.send({ type: 'select', start: 10, end: 24 });

    expect(document.body.classList.contains('scenario-folded')).toBe(false);
    const scenario = byId<HTMLTextAreaElement>('scenario');
    expect(scenario.value.slice(scenario.selectionStart, scenario.selectionEnd)).toBe('Place an order');
  });

  it('folds the scenario from its heading, its button to write it still in sight', () => {
    opened();

    click('#fold-scenario');
    expect(document.body.classList.contains('scenario-folded')).toBe(true);
    expect(byId('fold-scenario').getAttribute('aria-expanded')).toBe('false');
  });

  it('folds the band of what the run observed from its heading', () => {
    opened();

    click('.observed-heading');

    expect(byId('observed').classList.contains('folded')).toBe(true);
  });
});

describe('the band of an assistant', () => {
  const STATE = stateOf({ step: textStep() });

  it('opens on the box filled, walked as the page of an assistant walks it', () => {
    opened();

    editor.send({ type: 'state', line: 2, state: STATE });

    expect(byId('band').hidden).toBe(false);
    expect(document.body.classList.contains('editing')).toBe(true);
    expect(byId('card').querySelector('h2')!.textContent).toBe('Its name?');
    expect(document.querySelector('[data-step="1"]')!.classList.contains('current')).toBe(true);
  });

  it('follows the checks of what is typed in it', () => {
    opened();
    editor.send({ type: 'state', line: 2, state: STATE });

    editor.send({ type: 'check', step: 'name', ok: true });

    expect(byId<HTMLButtonElement>('next').disabled).toBe(false);
  });

  it('is cancelled by Escape while it is open, and only then', () => {
    opened();
    press(document.body, 'Escape');
    expect(sent('cancel')).toEqual([]);

    editor.send({ type: 'state', line: 2, state: STATE });
    press(document.body, 'Escape');
    expect(sent('cancel')).toEqual([{ type: 'cancel' }]);
  });

  it('closes when the extension says so', () => {
    opened();
    editor.send({ type: 'state', line: 2, state: STATE });

    editor.send({ type: 'closeBand' });

    expect(byId('band').hidden).toBe(true);
    expect(document.body.classList.contains('editing')).toBe(false);
  });
});
