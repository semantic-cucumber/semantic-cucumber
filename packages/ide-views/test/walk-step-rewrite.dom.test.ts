// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest';

import type { WizardPageMessage } from '../src/messages/wizard-messages';
import { press, typeInto, walkPage } from './walk-page.dom';
import { textStep } from './wizard.fixture';

const REWRITE = textStep({ id: 'actorStep', label: 'Step', question: 'Rewrite the step so that it names who acts', value: 'I am signed in as "alice@shop.test"', checkedOnAnswer: true });

const next = () => document.getElementById('next') as HTMLButtonElement;
const field = () => document.querySelector<HTMLInputElement>('input.field')!;
const status = () => document.querySelector('[role="status"].check')!;
const answers = (posted: WizardPageMessage[]) => posted.filter((message) => message.type === 'answer');
const checks = (posted: WizardPageMessage[]) => posted.filter((message) => message.type === 'check');

describe('a step the author rewrites to name who acts', () => {
  beforeEach(() => document.body.replaceChildren());

  it('lets the author go on whatever is typed, saying nothing while it is typed', () => {
    const { posted } = walkPage(REWRITE);

    typeInto(field(), 'the cust');

    expect(next().disabled).toBe(false);
    expect(checks(posted)).toEqual([]);
    expect(status().textContent).toBe('');
  });

  it('goes on with the step rewritten once the assistant finds who acts in it', () => {
    const { walk, posted } = walkPage(REWRITE);
    typeInto(field(), 'the customer is signed in as "alice@shop.test"');

    next().click();
    walk.checked({ step: 'actorStep', ok: true, message: 'customer is not declared yet: you will declare it' });

    expect(checks(posted)).toEqual([{ type: 'check', step: 'actorStep', value: 'the customer is signed in as "alice@shop.test"' }]);
    expect(answers(posted)).toEqual([{ type: 'answer', step: 'actorStep', value: 'the customer is signed in as "alice@shop.test"' }]);
  });

  it('stays on the step when it names no one, saying why under the field, the focus kept there', () => {
    const { walk, posted } = walkPage(REWRITE);

    press(field(), 'Enter');
    walk.checked({ step: 'actorStep', ok: false, message: 'The step names no actor' });

    expect(answers(posted)).toEqual([]);
    expect(status().textContent).toBe('The step names no actor');
    expect(document.activeElement).toBe(field());
    expect(field().value).toBe('I am signed in as "alice@shop.test"');
  });

  it('takes back what it said as soon as the author types again', () => {
    const { walk } = walkPage(REWRITE);
    next().click();
    walk.checked({ step: 'actorStep', ok: false, message: 'The step names no actor' });

    typeInto(field(), 'the customer is signed in');

    expect(status().textContent).toBe('');
  });

  it('never answers on a check it did not ask for, nor on one older than the last typing', () => {
    const { walk, posted } = walkPage(REWRITE);
    next().click();
    typeInto(field(), 'I am still signed in');

    walk.checked({ step: 'actorStep', ok: true });

    expect(answers(posted)).toEqual([]);
  });

  it('never answers a step the author left while its check was on the way, by Back or by cancelling', () => {
    const { walk, posted } = walkPage(REWRITE, 1);
    next().click();
    (document.getElementById('back') as HTMLButtonElement).click();

    walk.checked({ step: 'actorStep', ok: true });

    expect(answers(posted)).toEqual([]);
  });

  it('never answers a step whose cancelling the author is asked to confirm, its check coming back meanwhile', () => {
    const { walk, posted } = walkPage(REWRITE, 1);
    next().click();
    walk.cancel();

    walk.checked({ step: 'actorStep', ok: true });

    expect(answers(posted)).toEqual([]);
    expect(document.querySelector('[role="alertdialog"]')).not.toBeNull();
  });

  it('answers only on the check of its last submission, never on an older one', () => {
    const { walk, posted } = walkPage(REWRITE);
    next().click();
    typeInto(field(), 'the customer is signed in');
    next().click();

    walk.checked({ step: 'actorStep', ok: true });
    expect(answers(posted)).toEqual([]);
    walk.checked({ step: 'actorStep', ok: true });

    expect(answers(posted)).toEqual([{ type: 'answer', step: 'actorStep', value: 'the customer is signed in' }]);
  });

  it('ties the reason to the field, as invalid, until the author types again', () => {
    const { walk } = walkPage(REWRITE);
    next().click();
    walk.checked({ step: 'actorStep', ok: false, message: 'The step names no actor' });

    expect(field().getAttribute('aria-invalid')).toBe('true');
    expect(document.getElementById(field().getAttribute('aria-describedby') ?? '')).toBe(status());

    typeInto(field(), 'the customer is signed in');
    expect(field().hasAttribute('aria-invalid')).toBe(false);
  });

  it('takes back its reason when a chip changes the step, asking no check', () => {
    const { walk, posted } = walkPage({ ...REWRITE, chips: [{ label: 'Roles', chips: [{ label: 'customer', title: 'The role customer' }] }] });
    next().click();
    walk.checked({ step: 'actorStep', ok: false, message: 'The step names no actor' });

    document.querySelector<HTMLButtonElement>('button.chip')!.click();

    expect(status().textContent).toBe('');
    expect(checks(posted)).toHaveLength(1);
  });

  it('ignores the check of another step', () => {
    const { walk, posted } = walkPage(REWRITE);
    next().click();

    walk.checked({ step: 'fileName', ok: true });

    expect(answers(posted)).toEqual([]);
  });
});

describe('a field the library checks as it is typed', () => {
  beforeEach(() => document.body.replaceChildren());

  it('keeps Continue disabled until the check accepts what is typed', () => {
    const { walk, posted } = walkPage(textStep({ id: 'systemName' }));

    typeInto(field(), 'orders');
    expect(next().disabled).toBe(true);
    expect(checks(posted).at(-1)).toEqual({ type: 'check', step: 'systemName', value: 'orders' });

    walk.checked({ step: 'systemName', ok: true, message: 'A new system' });
    expect(next().disabled).toBe(false);
    next().click();

    expect(answers(posted)).toEqual([{ type: 'answer', step: 'systemName', value: 'orders' }]);
  });
});
