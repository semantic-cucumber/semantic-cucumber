// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';

import { ASKING, byId, click, composed, drag, editor, field, OFFERED, opened, press, SCENARIO, sent, shownUseCases } from './composer-page.fixture';

const describeUseCase = (text: string) => {
  field().value = text;
  field().dispatchEvent(new Event('input', { bubbles: true }));
};

describe('an item of what a run observed, dragged', () => {
  it('goes on the Then it is dropped on, the Then marked while it is dragged over', () => {
    opened();
    const item = document.querySelector('[data-item]')!;
    const { dataTransfer } = drag('dragstart', item);
    const over = drag('dragover', document.querySelector('[data-step="2"]')!);

    expect(dataTransfer.setData).toHaveBeenCalledWith('text/plain', 'row-1');
    expect(over.event.defaultPrevented).toBe(true);
    expect(document.querySelector('[data-step="2"]')!.classList.contains('drop-over')).toBe(true);
    drag('drop', document.querySelector('[data-step="2"]')!);
    expect(sent('assign')).toEqual([{ type: 'assign', item: 'row-1', line: 3 }]);
  });

  it('leaves its Then when dropped back on the band', () => {
    opened();
    drag('dragstart', document.querySelector('[data-item]')!);

    drag('drop', document.querySelector('.observed-heading')!);

    expect(sent('unassign')).toEqual([{ type: 'unassign', item: 'row-1' }]);
  });

  it('takes no drop on a step that refuses one, though its column takes them', () => {
    opened();
    drag('dragstart', document.querySelector('[data-item]')!);

    const over = drag('dragover', document.querySelector('[data-no-drop]')!);
    drag('drop', document.querySelector('[data-no-drop]')!);

    expect(over.event.defaultPrevented).toBe(false);
    expect(sent('newStep')).toEqual([]);
  });

  it('asks a new step of the column it is dropped on, its phrase for a Given apart, what is typed sent first', () => {
    vi.useFakeTimers();
    opened();
    const scenario = byId<HTMLTextAreaElement>('scenario');
    scenario.value = SCENARIO + '\n  And';
    scenario.dispatchEvent(new Event('input'));
    drag('dragstart', document.querySelector('[data-item]')!);
    drag('drop', document.querySelector('[data-drop-new="Then"]')!);
    drag('dragstart', document.querySelector('[data-item]')!);
    drag('drop', document.querySelector('[data-drop-new="Given"]')!);

    expect(editor.posted.slice(-3)).toEqual([
      { type: 'edit', text: SCENARIO + '\n  And' },
      { type: 'newStep', item: 'row-1', keyword: 'Then', phrase: 'a row is created' },
      { type: 'newStep', item: 'row-1', keyword: 'Given', phrase: 'a row exists' },
    ]);
  });
});

describe('the use case the scenario tests, asked before it is observed', () => {
  it('asks to run the scenario observed straight away when the server asks nothing first', () => {
    opened({ observed: OFFERED });

    click('[data-observe]');

    expect(sent('observe')).toEqual([{ type: 'observe' }]);
  });

  it('opens its dialog by itself the first time the scenario is offered to be observed, the field taking no focus', () => {
    opened({ useCaseModal: ASKING });

    expect(byId('use-case-modal').hidden).toBe(false);
    expect(document.activeElement).not.toBe(field());
    click('#not-now');
    composed({ useCaseModal: ASKING });
    expect(byId('use-case-modal').hidden).toBe(true);
  });

  it('opens it again from the button of the band', () => {
    opened({ useCaseModal: ASKING, observed: OFFERED });
    click('#not-now');

    click('[data-observe]');

    expect(byId('use-case-modal').hidden).toBe(false);
    expect(sent('observe')).toEqual([]);
  });

  it('offers a few use cases of the domain while nothing is typed, then those the words typed find', () => {
    opened({ useCaseModal: ASKING });

    field().focus();
    expect(byId('use-cases').hidden).toBe(false);
    expect(shownUseCases()).toEqual(['cancelOrder', 'placeOrder', 'hideOrder', 'payOrder', 'shipOrder', 'refundOrder']);
    expect(byId('use-case-more').textContent).toBe('1 more: type to filter');

    field().value = 'stock';
    field().dispatchEvent(new Event('input', { bubbles: true }));
    expect(shownUseCases()).toEqual(['reserveStock']);
    expect(byId('use-case-new').hidden).toBe(false);
  });

  it('walks the use cases with the arrows and takes the one lit by Enter, closing the list', () => {
    opened({ useCaseModal: ASKING });
    field().focus();

    press(field(), 'ArrowDown');
    press(field(), 'ArrowDown');
    press(field(), 'Enter');

    expect(field().value).toBe('place an order');
    expect(byId('use-cases').hidden).toBe(true);
    expect(byId<HTMLButtonElement>('start-observation').disabled).toBe(false);
  });

  it('closes the list before the dialog on Escape', () => {
    opened({ useCaseModal: ASKING });
    field().focus();

    press(field(), 'Escape');
    expect(byId('use-cases').hidden).toBe(true);
    expect(byId('use-case-modal').hidden).toBe(false);

    press(field(), 'Escape');
    expect(byId('use-case-modal').hidden).toBe(true);
  });

  it('starts the observation with the use case described', () => {
    opened({ useCaseModal: ASKING });
    describeUseCase('archive an order');
    click('#start-observation');

    expect(sent('observe')).toEqual([{ type: 'observe', useCase: { described: 'archive an order' } }]);
  });

  it('starts the observation on Enter in the field, once a use case is described', () => {
    opened({ useCaseModal: ASKING });
    press(field(), 'Enter');
    expect(sent('observe')).toEqual([]);

    describeUseCase('archive an order');
    press(field(), 'Enter');

    expect(sent('observe')).toEqual([{ type: 'observe', useCase: { described: 'archive an order' } }]);
  });

  it('starts nothing on Enter on the button that puts the observation off', () => {
    opened({ useCaseModal: ASKING });
    describeUseCase('archive an order');

    press(byId('not-now'), 'Enter');

    expect(sent('observe')).toEqual([]);
  });

  it('takes the use case clicked', () => {
    opened({ useCaseModal: ASKING });
    field().focus();

    const payOrder = document.querySelector<HTMLElement>('[data-use-case="payOrder"]')!;
    payOrder.focus();
    payOrder.click();
    expect(byId('use-cases').hidden).toBe(true);
    click('#start-observation');

    expect(sent('observe')).toEqual([{ type: 'observe', useCase: { existing: 'payOrder' } }]);
  });
});

describe('the run of the observation', () => {
  const started = () => {
    opened({ useCaseModal: ASKING });
    describeUseCase('archive an order');
    click('#start-observation');
  };

  it('keeps the dialog open once started, showing the run instead of the question', () => {
    started();

    expect(byId('use-case-modal').hidden).toBe(false);
    expect(byId('ask-view').hidden).toBe(true);
    expect(byId('run-view').hidden).toBe(false);
  });

  it('follows what the run does with its environment, each step as it begins and ends', () => {
    started();

    editor.send({ type: 'runEvent', event: { kind: 'environment', message: 'Starting docker compose' } });
    editor.send({ type: 'runEvent', event: { kind: 'step', index: 0, status: 'running', text: 'Given a customer' } });
    editor.send({ type: 'runEvent', event: { kind: 'step', index: 0, status: 'passed', text: 'Given a customer', durationMs: 1200 } });

    expect(byId('run-environment').textContent).toBe('Starting docker compose');
    const rows = [...byId('run-steps').children];
    expect(rows).toHaveLength(1);
    expect(rows[0]!.className).toBe('passed');
    expect(rows[0]!.querySelector('.run-step-time')!.textContent).toBe('1.2 s');
  });

  it('keeps why it failed until closed', () => {
    started();

    editor.send({ type: 'runEnded', ok: false, cause: 'The database did not start', action: 'Start Docker', details: ['line 1'] });

    expect(byId('run-cause').textContent).toBe('The database did not start');
    expect(byId('run-failure').hidden).toBe(false);
    click('#run-close');
    expect(byId('use-case-modal').hidden).toBe(true);
  });

  it('is not started again by Enter on the button that closes why it failed', () => {
    started();
    editor.send({ type: 'runEnded', ok: false, cause: 'The database did not start' });

    press(byId('run-close'), 'Enter');

    expect(sent('observe')).toHaveLength(1);
  });

  it('melts into the band of what the act touched once the run went well', () => {
    vi.useFakeTimers();
    started();

    editor.send({ type: 'runEnded', ok: true });
    expect(byId('use-case-modal').hidden).toBe(false);
    vi.advanceTimersByTime(700);

    expect(byId('use-case-modal').hidden).toBe(true);
    expect(byId('observed').classList.contains('arrived')).toBe(true);
  });

  it('shows the run started by the editor', () => {
    opened({ useCaseModal: ASKING });
    click('#not-now');

    editor.send({ type: 'runStarted' });

    expect(byId('use-case-modal').hidden).toBe(false);
    expect(byId('run-view').hidden).toBe(false);
  });
});
