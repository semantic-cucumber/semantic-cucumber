import { describe, expect, it } from 'vitest';
import { immediately, throughout, within } from '@semantic-cucumber/system';
import { ScenarioObservation } from '../../../src/runtime/observation/observation';
import { EffectRegistry } from '../../../src/runtime/fact-checks/effects';
import { withOperations } from '../../../src/runtime/steps/semantic-operations';
import { stepHarness } from './play-step';
import { once } from '../../../src/runtime/front/once';
import { currentScreenReads } from '../../../src/runtime/fact-checks/screen-reads';
import { assertionEvidence } from '../../../src/runtime/fact-checks/assertion-evidence';
import { Dom, withElement } from '../../../src/runtime/front/elements/dom';
import { earlyEmptinessLog } from '../../../src/runtime/observation/closing/early-emptiness-log';
import { builtByLibrary } from '../../built-by-library';

/** An element read as it stands: what it shows changes when the test says so. */
function element(name: string, ...shown: unknown[]) {
  let now = shown;
  const reads: unknown[][] = [];
  const system = builtByLibrary({
    name,
    form: 'state' as const,
    semanticFamily: 'state' as const,
    readsPresent: true as const,
    screen: { projection: { subject: name } },
    mark: async () => null,
    since: async () => {
      const read = reads.shift() ?? now;
      return [...read];
    },
  });
  return { system, show: (...items: unknown[]) => (now = items), thenShow: (...items: unknown[]) => reads.push(items) };
}

/** A journal: what it noted since its mark. */
function journal(name: string, semanticFamily: 'shown' | 'message' | 'stored') {
  const entries: unknown[] = [];
  const system = builtByLibrary({ name, form: 'journal' as const, semanticFamily, mark: async () => entries.length, since: async (mark: number) => entries.slice(mark) });
  return { system, note: (entry: unknown) => entries.push(entry) };
}

type Check = (...args: any[]) => Chain; // eslint-disable-line @typescript-eslint/no-explicit-any
type Checked = { readonly should: Record<string, (...expected: unknown[]) => void> };
interface Chain {
  readonly appears: Check;
  readonly disappears: Check;
  readonly shown: Check;
  readonly holdsIn: Check;
  readonly sent: Check;
  readonly not: { readonly appears: Check; readonly disappears: Check; readonly shown: Check; readonly sent: Check };
}

/** The phrase registered, the scenario's When begun as the run begins it, the phrase played. */
function scenario() {
  const harness = stepHarness();
  const effects = new EffectRegistry();
  const observation = new ScenarioObservation();
  const ops = withOperations(harness.define, { phrases: harness.phrases, effects: { effects, observation: () => observation } }) as unknown as {
    Fact: (phrase: string) => Chain;
  };
  return {
    Fact: ops.Fact,
    recorded: () => ({ verified: observation.observed().map((movement) => movement.system.name), unchanged: observation.measuredUnchanged() }),
    async beginWhen(...phrases: string[]): Promise<void> {
      const named = effects.systemsFor(phrases, (text, pattern) => text === pattern);
      observation.watch(named);
      observation.openedPage.checkTheScreenOf(named);
      await observation.enterActionGroup();
    },
    play: (phrase: string) => harness.play(phrase),
    pageOpenedByTheAct: () => observation.openedPage.pageOpenedByTheAct(),
    gestureOnTheOpenedPage: () => observation.openedPage.gestureOnTheOpenedPage(),
  };
}

// A use case opens its page, then makes its gesture: the screen was not there when the When began.
describe('a use case that opens its page', () => {
  it('lets something shown on the page it opens disappear', async () => {
    const banner = element('dom:shelf::banner');
    const run = scenario();
    run.Fact('the welcome is gone').disappears(banner.system);
    await run.beginWhen('the welcome is gone');
    banner.show({ text: 'Welcome' });
    await run.pageOpenedByTheAct();
    await run.gestureOnTheOpenedPage();
    banner.show();

    await expect(run.play('the welcome is gone')).resolves.toBeUndefined();
  });

  it('takes for no appearance what the page showed once opened', async () => {
    const banner = element('dom:shelf::banner');
    const run = scenario();
    run.Fact('a welcome appears').appears(banner.system);
    await run.beginWhen('a welcome appears');
    banner.show({ text: 'Welcome' });
    await run.pageOpenedByTheAct();
    await run.gestureOnTheOpenedPage();

    await expect(run.play('a welcome appears')).rejects.toThrow();
  });

  it('takes for no appearance what a page renders after its opening, before the gesture', async () => {
    const banner = element('dom:shelf::banner');
    const run = scenario();
    run.Fact('a welcome appears').appears(banner.system);
    await run.beginWhen('a welcome appears');
    await run.pageOpenedByTheAct();
    banner.show({ text: 'Welcome' });
    await run.gestureOnTheOpenedPage();

    await expect(run.play('a welcome appears')).rejects.toThrow();
  });

  it('sees what the gesture shows after the opening', async () => {
    const banner = element('dom:shelf::banner');
    const run = scenario();
    run.Fact('a welcome appears').appears(banner.system);
    await run.beginWhen('a welcome appears');
    banner.show({ text: 'Welcome' });
    await run.pageOpenedByTheAct();
    await run.gestureOnTheOpenedPage();
    banner.show({ text: 'Welcome back' });

    await expect(run.play('a welcome appears')).resolves.toBeUndefined();
  });

  it('takes for no appearance a toast the page showed as it loaded', async () => {
    const toasts = journal('dom:layout::toasts', 'shown');
    const run = scenario();
    run.Fact('a toast says it is saved').appears(toasts.system);
    await run.beginWhen('a toast says it is saved');
    toasts.note({ text: 'Welcome' });
    await run.pageOpenedByTheAct();
    await run.gestureOnTheOpenedPage();

    await expect(run.play('a toast says it is saved')).rejects.toThrow();
  });

  // Played by its opening alone, the use case is its arrival: what the page shows as it loads is the act's.
  it('counts what a use case that only opens its page shows as it loads', async () => {
    const toasts = journal('dom:layout::toasts', 'shown');
    const run = scenario();
    run.Fact('a toast says the order failed to load').appears(toasts.system);
    await run.beginWhen('a toast says the order failed to load');
    toasts.note({ text: 'The order could not be loaded' });
    await run.pageOpenedByTheAct();

    await expect(run.play('a toast says the order failed to load')).resolves.toBeUndefined();
  });

  // A second use case of the same When opening its page would otherwise erase what the gesture of the first showed.
  it('keeps the screen as the first opening of the When found it', async () => {
    const dialog = element('dom:payment::confirm');
    const run = scenario();
    run.Fact('the confirmation opens').appears(dialog.system);
    await run.beginWhen('the confirmation opens');
    await run.pageOpenedByTheAct();
    await run.gestureOnTheOpenedPage();
    dialog.show({ title: 'Confirm' });
    await run.pageOpenedByTheAct();
    await run.gestureOnTheOpenedPage();

    await expect(run.play('the confirmation opens')).resolves.toBeUndefined();
  });

  it('leaves what is not on the screen measured from the start of the When: what the opening sent is seen', async () => {
    const messages = journal('bus:orders', 'message');
    const run = scenario();
    run.Fact('the order is announced').sent(messages.system);
    await run.beginWhen('the order is announced');
    messages.note({ id: 'o-1' });
    await run.pageOpenedByTheAct();
    await run.gestureOnTheOpenedPage();

    await expect(run.play('the order is announced')).resolves.toBeUndefined();
  });
});

describe('.appears on an element read as it stands', () => {
  it('passes when the element shows what it did not show when the When began', async () => {
    const dialog = element('dom:payment::confirm');
    const run = scenario();
    run.Fact('the confirmation opens').appears(dialog.system);
    await run.beginWhen('the confirmation opens');
    dialog.show({ title: 'Confirm' });

    await expect(run.play('the confirmation opens')).resolves.toBeUndefined();
  });

  it('fails on a dialog already open when the When began: nothing of it is new', async () => {
    const dialog = element('dom:payment::confirm', { title: 'Confirm' });
    const run = scenario();
    run.Fact('the confirmation opens').appears(dialog.system);
    await run.beginWhen('the confirmation opens');

    await expect(run.play('the confirmation opens')).rejects.toThrow();
  });

  it('gives its callback the new rows only, not every row shown', async () => {
    const lines = element('dom:cart::lines', { name: 'Mug' });
    const run = scenario();
    let received: unknown;
    run.Fact('a line joins the cart').appears(lines.system, (rows: Checked) => {
      received = rows;
      rows.should['haveCount']!(1);
    });
    await run.beginWhen('a line joins the cart');
    lines.show({ name: 'Mug' }, { name: 'Pen' });

    await run.play('a line joins the cart');

    expect(received).toEqual([{ name: 'Pen' }]);
  });

  it('waits within its budget for the new occurrence to show', async () => {
    const dialog = element('dom:payment::confirm');
    const run = scenario();
    run.Fact('the confirmation opens').appears(dialog.system, within('2s'));
    await run.beginWhen('the confirmation opens');
    dialog.thenShow();
    dialog.thenShow();
    dialog.show({ title: 'Confirm' });

    await expect(run.play('the confirmation opens')).resolves.toBeUndefined();
  });
});

describe('.appears on a journal', () => {
  it('passes when an entry was noted during the When, as the toasts shown are', async () => {
    const toasts = journal('dom:layout::toasts', 'shown');
    const run = scenario();
    run.Fact('a toast says it is saved').appears(toasts.system);
    await run.beginWhen('a toast says it is saved');
    toasts.note({ text: 'Saved' });

    await expect(run.play('a toast says it is saved')).resolves.toBeUndefined();
  });
});

describe('.not before a verb', () => {
  it('passes .not.appears when nothing new shows, and fails it when something does', async () => {
    const dialog = element('dom:payment::confirm');
    const run = scenario();
    run.Fact('no confirmation opens').not.appears(dialog.system, immediately());
    await run.beginWhen('no confirmation opens');
    await expect(run.play('no confirmation opens')).resolves.toBeUndefined();

    dialog.show({ title: 'Confirm' });
    await expect(run.play('no confirmation opens')).rejects.toThrow();
  });

  it('passes .not.appears on a dialog already open before the When: it is not new', async () => {
    const dialog = element('dom:payment::confirm', { title: 'Confirm' });
    const run = scenario();
    run.Fact('no confirmation opens').not.appears(dialog.system, immediately());
    await run.beginWhen('no confirmation opens');

    await expect(run.play('no confirmation opens')).resolves.toBeUndefined();
  });

  it('keeps for the absence only what its filter keeps', async () => {
    const toasts = journal('dom:layout::toasts', 'shown');
    const run = scenario();
    run.Fact('no error shows').not.appears(toasts.system, immediately(), (shown: { status: string }[]) => shown.filter((toast) => toast.status === 'error'));
    await run.beginWhen('no error shows');
    toasts.note({ status: 'info' });

    await expect(run.play('no error shows')).resolves.toBeUndefined();
  });

  it('refuses an absence written without saying when to read it', () => {
    const dialog = element('dom:payment::confirm');

    expect(() => scenario().Fact('no confirmation opens').not.appears(dialog.system)).toThrow(/immediately|throughout/);
  });

  it('negates the verb of any family: .not.sent reads as no message sent', async () => {
    const mails = journal('mail:outbox', 'message');
    const run = scenario();
    run.Fact('no mail is sent').not.sent(mails.system, throughout('10ms'));
    await run.beginWhen('no mail is sent');
    mails.note({ to: 'alice@example.com' });

    await expect(run.play('no mail is sent')).rejects.toThrow();
  });

  it('names, under .not, the verb of the family the target is of', () => {
    const calls = builtByLibrary({ name: 'payments:refund', form: 'journal' as const, semanticFamily: 'call' as const, mark: async () => 0, since: async () => [] });

    expect(() => scenario().Fact('no refund is announced').not.sent(calls, immediately())).toThrow(/\.not\.requested\(payments:refund/);
  });

  it('negates only the check that follows it', async () => {
    const mails = journal('mail:outbox', 'message');
    const toasts = journal('dom:layout::toasts', 'shown');
    const run = scenario();
    run.Fact('the mail is sent and no toast shows').sent(mails.system).not.appears(toasts.system, immediately());
    await run.beginWhen('the mail is sent and no toast shows');
    mails.note({ to: 'alice@example.com' });

    await expect(run.play('the mail is sent and no toast shows')).resolves.toBeUndefined();
  });
});

describe('.disappears', () => {
  it('passes when what the element showed when the When began is gone at the check', async () => {
    const dialog = element('dom:payment::confirm', { title: 'Confirm' });
    const run = scenario();
    run.Fact('the confirmation closes').disappears(dialog.system);
    await run.beginWhen('the confirmation closes');
    dialog.show();

    await expect(run.play('the confirmation closes')).resolves.toBeUndefined();
  });

  it('fails when everything shown at the start is still there', async () => {
    const dialog = element('dom:payment::confirm', { title: 'Confirm' });
    const run = scenario();
    run.Fact('the confirmation closes').disappears(dialog.system);
    await run.beginWhen('the confirmation closes');

    await expect(run.play('the confirmation closes')).rejects.toThrow();
  });

  it('fails on an element not shown when the When began, saying nothing could disappear', async () => {
    const dialog = element('dom:payment::confirm');
    const run = scenario();
    run.Fact('the confirmation closes').disappears(dialog.system);
    await run.beginWhen('the confirmation closes');

    await expect(run.play('the confirmation closes')).rejects.toThrow(/dom:payment::confirm was not shown when the When began: it could not disappear/);
  });

  it('gives its callback the rows gone only', async () => {
    const lines = element('dom:cart::lines', { name: 'Mug' }, { name: 'Pen' });
    const run = scenario();
    let received: unknown;
    run.Fact('a line leaves the cart').disappears(lines.system, (rows: Checked) => {
      received = rows;
      rows.should['haveCount']!(1);
    });
    await run.beginWhen('a line leaves the cart');
    lines.show({ name: 'Mug' });

    await run.play('a line leaves the cart');

    expect(received).toEqual([{ name: 'Pen' }]);
  });

  it('waits within its budget for the occurrence to go', async () => {
    const dialog = element('dom:payment::confirm', { title: 'Confirm' });
    const run = scenario();
    run.Fact('the confirmation closes').disappears(dialog.system, within('2s'));
    await run.beginWhen('the confirmation closes');
    dialog.thenShow({ title: 'Confirm' });
    dialog.show();

    await expect(run.play('the confirmation closes')).resolves.toBeUndefined();
  });

  it('reads a journal by what it shows now: a toast shown before the When, closed by it', async () => {
    const visible = element('dom:layout::toasts', { text: 'Saved' });
    const toasts = { ...journal('dom:layout::toasts', 'shown').system, visible: visible.system };
    const run = scenario();
    run.Fact('the toast is dismissed').disappears(toasts);
    await run.beginWhen('the toast is dismissed');
    visible.show();

    await expect(run.play('the toast is dismissed')).resolves.toBeUndefined();
  });
});

describe('.not.disappears', () => {
  it('passes while what was shown at the start is still there, and fails once it is gone', async () => {
    const banner = element('dom:layout::banner', { text: 'Offline' });
    const run = scenario();
    run.Fact('the banner stays').not.disappears(banner.system, immediately());
    await run.beginWhen('the banner stays');
    await expect(run.play('the banner stays')).resolves.toBeUndefined();

    banner.show();
    await expect(run.play('the banner stays')).rejects.toThrow();
  });

  it('fails on an element not shown when the When began: it could not stay shown', async () => {
    const banner = element('dom:layout::banner');
    const run = scenario();
    run.Fact('the banner stays').not.disappears(banner.system, immediately());
    await run.beginWhen('the banner stays');

    await expect(run.play('the banner stays')).rejects.toThrow(/dom:layout::banner was not shown when the When began: it could not stay shown/);
  });

  it('asks its filter for the occurrence that must stay, at the start as at the check', async () => {
    const lines = element('dom:cart::lines', { name: 'Mug' });
    const run = scenario();
    run.Fact('the pen stays in the cart').not.disappears(lines.system, immediately(), (rows: { name: string }[]) => rows.filter((row) => row.name === 'Pen'));
    await run.beginWhen('the pen stays in the cart');

    await expect(run.play('the pen stays in the cart')).rejects.toThrow(/could not stay shown/);
  });
});

/** An element read as it stands that also says whether it is visible, as a DOM element does. */
function visibleElement(name: string, visible: boolean, ...shown: unknown[]) {
  const read = element(name, ...shown);
  let isVisible = visible;
  return { ...read, system: { ...read.system, visible: async () => isVisible }, setVisible: (value: boolean) => (isVisible = value) };
}

describe('.shown on an element read as it stands', () => {
  it('passes when the element is visible at the check, whatever it showed before', async () => {
    const panel = visibleElement('dom:account::addresses', true);
    const run = scenario();
    run.Fact('the addresses panel is shown').shown(panel.system);
    await run.beginWhen('the addresses panel is shown');

    await expect(run.play('the addresses panel is shown')).resolves.toBeUndefined();
  });

  it('fails when the element is not visible at the check', async () => {
    const panel = visibleElement('dom:account::addresses', false);
    const run = scenario();
    run.Fact('the addresses panel is shown').shown(panel.system);
    await run.beginWhen('the addresses panel is shown');

    await expect(run.play('the addresses panel is shown')).rejects.toThrow(/hidden/);
  });

  it('fails when the driver sees the element hidden, though it still holds text, and says which verb expected it', async () => {
    const panel = visibleElement('dom:account::addresses', false, { text: 'Home address' });
    const run = scenario();
    run.Fact('the addresses panel is shown').shown(panel.system);
    await run.beginWhen('the addresses panel is shown');

    await expect(run.play('the addresses panel is shown')).rejects.toThrow(
      "Then.Fact('the addresses panel is shown'): .shown expects the element to be visible, but the driver sees it hidden.",
    );
  });

  it('gives its callback everything the element shows at the check, not only what is new', async () => {
    const lines = element('dom:cart::lines', { name: 'Mug' });
    const run = scenario();
    let received: unknown;
    run.Fact('the cart shows its lines').shown(lines.system, (rows: Checked) => {
      received = rows;
      rows.should['haveCount']!(2);
    });
    await run.beginWhen('the cart shows its lines');
    lines.show({ name: 'Mug' }, { name: 'Pen' });

    await run.play('the cart shows its lines');

    expect(received).toEqual([{ name: 'Mug' }, { name: 'Pen' }]);
  });

  it('reads again within its budget until the element shows', async () => {
    const panel = visibleElement('dom:account::addresses', false);
    const run = scenario();
    run.Fact('the addresses panel is shown').shown(panel.system, within('2s'));
    await run.beginWhen('the addresses panel is shown');
    setTimeout(() => panel.setVisible(true), 50);

    await expect(run.play('the addresses panel is shown')).resolves.toBeUndefined();
  });

  it('records the element neither as a change nor as its absence, whether its text had rendered or not', async () => {
    for (const shown of [[], [{ text: 'Delivery addresses 2 saved' }]]) {
      const panel = visibleElement('dom:account::addresses', true, ...shown);
      const run = scenario();
      run.Fact('the addresses panel is shown').shown(panel.system);
      await run.beginWhen('the addresses panel is shown');
      await run.play('the addresses panel is shown');

      expect(run.recorded()).toEqual({ verified: [], unchanged: [] });
    }
  });
});

describe('.shown on an element declared as one: a button, a link, a field, a box, a group of radios', () => {
  const SEVERAL = 'The button "Remove" matches 3 elements on screen. Declare it in the actions of its list, or give it a more precise locator.';
  const removeButtons = (count: number) => {
    const remove = element('dom:cart::remove', ...Array.from({ length: count }, () => ({ text: 'Remove', enabled: true })));
    withElement(remove.system, Dom.button('Remove'));
    return remove;
  };

  it('fails when several are on screen, saying how many and how to tell them apart', async () => {
    const run = scenario();
    run.Fact('a line can be removed').shown(removeButtons(3).system);
    await run.beginWhen('a line can be removed');

    await expect(run.play('a line can be removed')).rejects.toThrow(SEVERAL);
  });

  it('fails the same before its callback, which reads none of them', async () => {
    const run = scenario();
    let called = false;
    run.Fact('a line can be removed').shown(removeButtons(3).system, () => {
      called = true;
    });
    await run.beginWhen('a line can be removed');

    await expect(run.play('a line can be removed')).rejects.toThrow(SEVERAL);
    expect(called).toBe(false);
  });

  // A list rendered again shows its old and new rows a moment.
  it('reads again within its budget until one is left', async () => {
    const remove = removeButtons(1);
    remove.thenShow({ text: 'Remove', enabled: true }, { text: 'Remove', enabled: true });
    const run = scenario();
    let received: unknown;
    run.Fact('a line can be removed').shown(remove.system, within('2s'), (button: Checked) => {
      received = button;
      button.should['match']!({ text: 'Remove' });
    });
    await run.beginWhen('a line can be removed');

    await run.play('a line can be removed');

    expect(received).toEqual({ text: 'Remove', enabled: true });
  });

  it('fails before its callback when none is on screen, as it does without one', async () => {
    const run = scenario();
    let called = false;
    run.Fact('a line can be removed').shown(removeButtons(0).system, () => {
      called = true;
    });
    await run.beginWhen('a line can be removed');

    await expect(run.play('a line can be removed')).rejects.toThrow(
      "Then.Fact('a line can be removed'): .shown expects the element to be visible, but the driver sees it hidden.",
    );
    expect(called).toBe(false);
  });

  it('leaves a list its several rows', async () => {
    const lines = element('dom:cart::lines', { name: 'Mug' }, { name: 'Pen' });
    withElement(lines.system, Dom.list({ kind: 'css', value: 'li.line' }));
    const run = scenario();
    run.Fact('the cart shows its lines').shown(lines.system);
    await run.beginWhen('the cart shows its lines');

    await expect(run.play('the cart shows its lines')).resolves.toBeUndefined();
  });

  it('fails a .not.shown while several are on screen', async () => {
    const run = scenario();
    const shown = visibleElement('dom:cart::remove', true, ...Array.from({ length: 3 }, () => ({ text: 'Remove', enabled: true })));
    withElement(shown.system, Dom.button('Remove'));
    run.Fact('no line can be removed').not.shown(shown.system, immediately());
    await run.beginWhen('no line can be removed');

    await expect(run.play('no line can be removed')).rejects.toThrow(/visible/);
  });
});

describe('.shown on an element declared as one, with a callback', () => {
  const checkOutButton = (enabled: boolean, text = 'Check out now') => {
    const checkOut = element('dom:cart::checkOut', { text, enabled });
    withElement(checkOut.system, Dom.button('Check out'));
    return checkOut;
  };

  it('hands its callback the element itself, which carries the checks of its kind', async () => {
    const run = scenario();
    let received: unknown;
    run.Fact('checking out is offered').shown(checkOutButton(true).system, (button: Checked) => {
      received = button;
      button.should['beEnabled']!();
    });
    await run.beginWhen('checking out is offered');

    await run.play('checking out is offered');

    expect(received).toEqual({ text: 'Check out now', enabled: true });
  });

  it('reads the state again within its budget until the button is in it', async () => {
    const checkOut = checkOutButton(true);
    const run = scenario();
    run.Fact('checking out is not offered').shown(checkOut.system, within('2s'), (button: Checked) => button.should['beDisabled']!());
    await run.beginWhen('checking out is not offered');
    setTimeout(() => checkOut.show({ text: 'Check out now', enabled: false }), 50);

    await expect(run.play('checking out is not offered')).resolves.toBeUndefined();
  });

  it('fails once its budget is spent, naming the button by the name its page declares and the state it stayed in', async () => {
    const run = scenario();
    run.Fact('checking out is not offered').shown(checkOutButton(true).system, within('30ms'), (button: Checked) => button.should['beDisabled']!());
    await run.beginWhen('checking out is not offered');

    await expect(run.play('checking out is not offered')).rejects.toThrow('should.beDisabled failed on "Check out". It is enabled.');
  });

  it('fails the step when an async callback rejects', async () => {
    const run = scenario();
    run.Fact('checking out is not offered').shown(checkOutButton(true).system, within('30ms'), async (button: Checked) => {
      await Promise.resolve();
      button.should['beDisabled']!();
    });
    await run.beginWhen('checking out is not offered');

    await expect(run.play('checking out is not offered')).rejects.toThrow('should.beDisabled failed on "Check out". It is enabled.');
  });

  it('takes the expectation from the phrase', async () => {
    const email = element('dom:/sign-up::email', { value: 'ada@', invalid: true, error: 'Too short', enabled: true });
    withElement(email.system, Dom.textbox('E-mail'));
    const run = scenario();
    run.Fact('the e-mail is refused: {text:string}').shown(email.system, within('30ms'), (field: Checked, { text }: { text: string }) => field.should['beInvalid']!(text));
    await run.beginWhen('the e-mail is refused: {text:string}');

    await expect(run.play('the e-mail is refused: "Enter a valid e-mail"')).rejects.toThrow(
      'should.beInvalid failed on "E-mail". Expected its error to read "Enter a valid e-mail", but it reads "Too short".',
    );
  });

  it('names an element declared by a locator by the description its page gives it', async () => {
    const send = element('dom:/sign-up::send', { text: 'Send', enabled: true });
    withElement(send.system, { ...Dom.button({ kind: 'testId', value: 'send' }), description: 'The button that sends the form' });
    const run = scenario();
    run.Fact('sending is not offered').shown(send.system, within('30ms'), (button: Checked) => button.should['beDisabled']!());
    await run.beginWhen('sending is not offered');

    await expect(run.play('sending is not offered')).rejects.toThrow('should.beDisabled failed on The button that sends the form. It is enabled.');
  });

  // A text has no checks of its own: it is verified on what holds it.
  it('hands the list when the page gave the element a reading that is no object', async () => {
    const pay = element('dom:cart::pay', 'Pay now');
    withElement(pay.system, Dom.button('Pay', { data: (button: Element) => button.textContent ?? '' }));
    const run = scenario();
    run.Fact('paying reads pay now').shown(pay.system, (texts: Checked) => texts.should['containExactly']!(['Pay now']));
    await run.beginWhen('paying reads pay now');

    await expect(run.play('paying reads pay now')).resolves.toBeUndefined();
  });

  it('still refuses a callback that declares more arguments than it receives', () => {
    const run = scenario();

    expect(() => run.Fact('checking out is not offered').shown(checkOutButton(false).system, (button: unknown, named: unknown, extra: unknown) => [button, named, extra])).toThrow(
      'the callback declares 3 arguments, and receives 2',
    );
  });

  it('keeps the element its check held, for the replay to show it', async () => {
    const checkOut = checkOutButton(false);
    const run = scenario();
    run.Fact('checking out is not offered').shown(checkOut.system, (button: Checked) => button.should['beDisabled']!());
    await run.beginWhen('checking out is not offered');
    currentScreenReads.take();

    await run.play('checking out is not offered');

    expect(currentScreenReads.take().map((read) => assertionEvidence.matchedIn(read.delta))).toEqual([[{ text: 'Check out now', enabled: false }]]);
  });
});

describe('what a check on the screen is named by in a failure', () => {
  it('is the description of a list its page declares', async () => {
    const lines = element('dom:cart::lines', { name: 'Mug' });
    withElement(lines.system, { ...Dom.list({ kind: 'css', value: 'li.line' }), description: 'The lines of the cart' });
    const run = scenario();
    run.Fact('the cart holds a pen').shown(lines.system, within('30ms'), (rows: Checked) => rows.should['contain']!({ name: 'Pen' }));
    await run.beginWhen('the cart holds a pen');

    await expect(run.play('the cart holds a pen')).rejects.toThrow('should.contain failed on The lines of the cart. ');
  });

  it('is the name a link was declared with', async () => {
    const help = element('dom:cart::help', { text: 'Help', href: '/help' });
    withElement(help.system, Dom.link('Help'));
    const run = scenario();
    run.Fact('help leads to the guide').shown(help.system, within('30ms'), (link: Checked) => link.should['match']!({ href: '/guide' }));
    await run.beginWhen('help leads to the guide');

    await expect(run.play('help leads to the guide')).rejects.toThrow('should.match failed on "Help". ');
  });

  it('is the key its page gives an element declared by a locator and not described', async () => {
    const total = { ...element('dom:cart::total', { text: '€12' }).system, screen: { projection: { subject: 'cart::total', description: 'total' } } };
    withElement(total, Dom.element({ kind: 'testId', value: 'total' }));
    const run = scenario();
    run.Fact('the total is twenty').shown(total, within('30ms'), (blocks: Checked) => blocks.should['contain']!({ text: '€20' }));
    await run.beginWhen('the total is twenty');

    await expect(run.play('the total is twenty')).rejects.toThrow('should.contain failed on total. ');
  });

  it('is the name of what was read when nothing describes it, as a journal of toasts', async () => {
    const toasts = journal('dom:layout::toasts', 'shown');
    const run = scenario();
    run.Fact('a toast says saved').appears({ ...toasts.system, description: () => undefined }, within('30ms'), (shown: Checked) => shown.should['contain']!({ text: 'Saved' }));
    await run.beginWhen('a toast says saved');
    toasts.note({ text: 'Failed' });

    await expect(run.play('a toast says saved')).rejects.toThrow('should.contain failed on dom:layout::toasts. ');
  });
});

describe('a callback that returns a check instead of calling it', () => {
  const UNCALLED =
    'returned a function instead of checking what it read. A check is called on what was read, as ' +
    '(field, { text }) => field.should.beInvalid(text) calls it.';

  it('fails a .shown, rather than passing without checking anything', async () => {
    const checkOut = element('dom:cart::checkOut', { text: 'Check out', enabled: true });
    withElement(checkOut.system, Dom.button('Check out'));
    const run = scenario();
    run.Fact('checking out is not offered').shown(checkOut.system, within('30ms'), (button: Checked) => button.should['beDisabled']);
    await run.beginWhen('checking out is not offered');

    await expect(run.play('checking out is not offered')).rejects.toThrow(`('checking out is not offered').shown: the callback ${UNCALLED}`);
  });

  it('fails an .appears too, an async callback included', async () => {
    const toasts = journal('dom:layout::toasts', 'shown');
    const run = scenario();
    run.Fact('a toast is shown').appears(toasts.system, within('30ms'), async (shown: Checked) => shown.should['beEmpty']);
    await run.beginWhen('a toast is shown');
    toasts.note({ text: 'Saved' });

    await expect(run.play('a toast is shown')).rejects.toThrow(`('a toast is shown').appears: the callback ${UNCALLED}`);
  });
});

describe('.not.shown', () => {
  const later = (change: () => void) => setTimeout(change, 30);

  it('passes when the element is not visible at the check', async () => {
    const dialog = visibleElement('dom:payment::confirm', false);
    const run = scenario();
    run.Fact('no confirmation is shown').not.shown(dialog.system, immediately());
    await run.beginWhen('no confirmation is shown');

    await expect(run.play('no confirmation is shown')).resolves.toBeUndefined();
  });

  it('fails when the element is visible at the check, even if it already was before the When', async () => {
    const dialog = visibleElement('dom:payment::confirm', true, { title: 'Confirm' });
    const run = scenario();
    run.Fact('no confirmation is shown').not.shown(dialog.system, immediately());
    await run.beginWhen('no confirmation is shown');

    await expect(run.play('no confirmation is shown')).rejects.toThrow(/visible/);
  });

  it.each([
    ['nothing', []],
    ['a within', [within('5s')]],
    ['two moments', [immediately(), throughout('1s')]],
  ])('refuses %s to say when to read, and names what to write instead', (_, moments) => {
    const dialog = visibleElement('dom:payment::confirm', false);

    expect(() => scenario().Fact('no confirmation is shown').not.shown(dialog.system, ...moments)).toThrow(
      /once\.shown\(element\).*throughout.*immediately\(\).*\.disappears/s,
    );
  });

  it('refuses a callback: what is not shown has nothing to check', () => {
    const dialog = visibleElement('dom:payment::confirm', false);

    expect(() => scenario().Fact('no confirmation is shown').not.shown(dialog.system, immediately(), (rows: unknown) => rows)).toThrow(
      'write .not.shown(dom:payment::confirm, immediately()), or .shown(dom:payment::confirm, (shown) => …)',
    );
  });

  it('reads a toaster by what it shows now', async () => {
    const visible = visibleElement('dom:layout::toasts', true, { text: 'Saved' });
    const toasts = { ...journal('dom:layout::toasts', 'shown').system, visible: visible.system };
    const run = scenario();
    run.Fact('no toast is left').not.shown(toasts, immediately());
    await run.beginWhen('no toast is left');
    visible.setVisible(false);

    await expect(run.play('no toast is left')).resolves.toBeUndefined();
  });

  describe('once.shown', () => {
    const page = () => ({ title: visibleElement('dom:details::title', true), remove: visibleElement('dom:details::remove', false) });

    async function played(run: ReturnType<typeof scenario>, change: () => void): Promise<void> {
      await run.beginWhen('no line can be removed');
      later(change);
      await run.play('no line can be removed');
    }

    it('waits for the anchor the act brings, then reads the absence: an element drawn with it fails', async () => {
      const { title, remove } = page();
      const run = scenario();
      run.Fact('no line can be removed').not.shown(remove.system, once.shown(title.system));

      await expect(
        played(run, () => {
          title.show({ text: 'Details' });
          remove.setVisible(true);
        }),
      ).rejects.toThrow(/visible/);
    });

    it('passes when the anchor comes without the element', async () => {
      const { title, remove } = page();
      const run = scenario();
      run.Fact('no line can be removed').not.shown(remove.system, once.shown(title.system));

      await expect(played(run, () => title.show({ text: 'Details' }))).resolves.toBeUndefined();
    });

    it('takes an anchor whose content the act changed', async () => {
      const { title, remove } = page();
      title.show({ text: '10 €' });
      const run = scenario();
      run.Fact('no line can be removed').not.shown(remove.system, once.shown(title.system));

      await expect(played(run, () => title.show({ text: '15 €' }))).resolves.toBeUndefined();
    });

    it('fails on an anchor the act neither brought nor changed: it tells nothing of the page', { timeout: 10_000 }, async () => {
      const { title, remove } = page();
      title.show({ text: 'Shop' });
      const run = scenario();
      run.Fact('no line can be removed').not.shown(remove.system, once.shown(title.system));

      await expect(played(run, () => undefined)).rejects.toThrow(/dom:details::title.*neither appeared nor changed/s);
    });

    it('waits for the anchor to be shown when no When came before', async () => {
      const { title, remove } = page();
      const run = scenario();
      run.Fact('no line can be removed').not.shown(remove.system, once.shown(title.system));
      later(() => {
        title.show({ text: 'Details' });
        remove.setVisible(true);
      });

      await expect(run.play('no line can be removed')).rejects.toThrow(/visible/);
    });

    it('takes a toast the act raised', async () => {
      const toasts = journal('dom:layout::toasts', 'shown');
      const visible = visibleElement('dom:layout::toasts', true);
      const { remove } = page();
      const run = scenario();
      run.Fact('no line can be removed').not.shown(remove.system, once.shown({ ...toasts.system, visible: visible.system } as never));

      await expect(played(run, () => toasts.note({ text: 'Removed' }))).resolves.toBeUndefined();
    });

    it('does not count the anchor among what the phrase verified', async () => {
      const { title, remove } = page();
      const run = scenario();
      run.Fact('no line can be removed').not.shown(remove.system, once.shown(title.system));
      await played(run, () => title.show({ text: 'Details' }));

      expect([...run.recorded().verified, ...run.recorded().unchanged]).not.toContain('dom:details::title');
    });

    it('refuses the element it checks as its own anchor', () => {
      const { remove } = page();

      expect(() => scenario().Fact('no line can be removed').not.shown(remove.system, once.shown(remove.system))).toThrow(/anchor/);
    });

    it('refuses a toaster that cannot say what it shows now as an anchor', () => {
      const { remove } = page();
      const toasts = journal('dom:layout::toasts', 'shown');

      expect(() => scenario().Fact('no line can be removed').not.shown(remove.system, once.shown(toasts.system as never))).toThrow(/cannot say what it shows now/);
    });

    it('refuses an anchor no page shows', () => {
      const { remove } = page();
      const orders = journal('db:orders', 'stored');

      expect(() => scenario().Fact('no line can be removed').not.shown(remove.system, once.shown(orders.system as never))).toThrow(/db:orders/);
    });
  });
});

describe('.shown read once an anchor has come', () => {
  const later = (change: () => void) => setTimeout(change, 30);
  const page = () => ({ total: visibleElement('dom:cart::total', true), lines: visibleElement('dom:cart::lines', true, { name: 'Lamp' }) });
  const withoutLamp = (rows: Checked) => (rows as unknown as { filter: (keep: (row: { name: string }) => boolean) => Checked }).filter((row) => row.name === 'Lamp').should['beEmpty']!();

  it('runs its callback on what the page shows once the anchor came', async () => {
    const { total, lines } = page();
    const run = scenario();
    run.Fact('the lamp is gone').shown(lines.system, once.shown(total.system), withoutLamp);
    await run.beginWhen('the lamp is gone');
    later(() => {
      total.show({ text: '0 €' });
      lines.show({ name: 'Mug' });
    });

    await expect(run.play('the lamp is gone')).resolves.toBeUndefined();
  });

  it('fails on what is still there when the anchor came', async () => {
    const { total, lines } = page();
    const run = scenario();
    run.Fact('the lamp is gone').shown(lines.system, once.shown(total.system), withoutLamp);
    await run.beginWhen('the lamp is gone');
    later(() => total.show({ text: '24 €' }));

    await expect(run.play('the lamp is gone')).rejects.toThrow(/beEmpty/);
  });

  it('refuses a budget beside the anchor', () => {
    const { total, lines } = page();

    expect(() => scenario().Fact('the lamp is gone').shown(lines.system, once.shown(total.system), within('5s'), withoutLamp)).toThrow(/once\.shown.*within/s);
  });
});

describe('an emptiness on screen true from the first read', () => {
  const empty = (rows: Checked) => rows.should['beEmpty']!();
  const drawnLater = () => visibleElement('dom:cart::saved', false);

  async function playedOn(write: (run: ReturnType<typeof scenario>, list: ReturnType<typeof visibleElement>) => void, list = drawnLater(), during?: () => void) {
    earlyEmptinessLog.reset();
    const run = scenario();
    write(run, list);
    await run.beginWhen('nothing is saved');
    during?.();
    await run.play('nothing is saved').catch(() => undefined);
    return earlyEmptinessLog.noticedInStep();
  }

  it.each([
    ['within a budget', (run: ReturnType<typeof scenario>, list: ReturnType<typeof visibleElement>) => run.Fact('nothing is saved').shown(list.system, within('1s'), empty)],
    ['read once', (run: ReturnType<typeof scenario>, list: ReturnType<typeof visibleElement>) => run.Fact('nothing is saved').shown(list.system, empty)],
  ])('is noticed %s', async (_case, write) => {
    await expect(playedOn(write)).resolves.toBe(true);
  });

  it('is noticed for its own check, whatever a check chained beside it reads', async () => {
    const title = visibleElement('dom:cart::title', true);

    await expect(playedOn((run, list) => run.Fact('nothing is saved').shown(list.system, within('1s'), empty).shown(title.system))).resolves.toBe(true);
    await expect(playedOn((run, list) => run.Fact('nothing is saved').shown(title.system).shown(list.system, within('1s'), empty))).resolves.toBe(true);
  });

  it('is not passed on to a slower check chained beside an emptiness held', async () => {
    const title = visibleElement('dom:cart::title', true, { text: 'Your cart' });
    const slow = { ...title.system, since: () => new Promise<unknown[]>((read) => setTimeout(() => read([{ text: 'Your cart' }]), 30)) };
    const titled = (rows: Checked) => rows.should['haveCount']!(1);

    await expect(playedOn((run, list) => run.Fact('nothing is saved').shown(slow, within('1s'), titled).shown(list.system, throughout('10ms'), empty))).resolves.toBe(false);
  });

  it('is not noticed for no line of a kind in a list that shows others', async () => {
    const list = visibleElement('dom:cart::saved', true, { name: 'Mug' });
    const noLamp = (rows: Checked) => (rows as unknown as { where: (row: { name: string }) => Checked }).where({ name: 'Lamp' }).should['beEmpty']!();

    await expect(playedOn((run) => run.Fact('nothing is saved').shown(list.system, within('1s'), noLamp), list)).resolves.toBe(false);
  });

  it('is not noticed once the list was seen filled, then emptied', async () => {
    const list = visibleElement('dom:cart::saved', true, { name: 'Lamp' });
    const noticed = playedOn((run) => run.Fact('nothing is saved').shown(list.system, within('1s'), empty), list, () => setTimeout(() => list.show(), 60));

    await expect(noticed).resolves.toBe(false);
  });

  it('is not noticed when the emptiness is held', async () => {
    await expect(playedOn((run, list) => run.Fact('nothing is saved').shown(list.system, throughout('50ms'), empty))).resolves.toBe(false);
  });

  it('is not noticed once an anchor has come', async () => {
    const total = visibleElement('dom:cart::total', true);
    const noticed = playedOn(
      (run, list) => run.Fact('nothing is saved').shown(list.system, once.shown(total.system), empty),
      drawnLater(),
      () => total.show({ text: '0 €' }),
    );

    await expect(noticed).resolves.toBe(false);
  });
});

describe('.shown on a toaster', () => {
  it('reads what it shows at the check: a toast that stays until it is closed', async () => {
    const visible = visibleElement('dom:layout::toasts', true, { text: 'Saved' });
    const toasts = { ...journal('dom:layout::toasts', 'shown').system, visible: visible.system };
    const run = scenario();
    run.Fact('the toast is still there').shown(toasts, (shown: Checked) => {
      if (JSON.stringify(shown) !== JSON.stringify([{ text: 'Saved' }])) throw new Error('not what it shows');
      shown.should['haveCount']!(1);
    });
    await run.beginWhen('the toast is still there');

    await expect(run.play('the toast is still there')).resolves.toBeUndefined();
  });

  it('fails on a toast noted during the When but gone at the check', async () => {
    const visible = visibleElement('dom:layout::toasts', false);
    const toasts = journal('dom:layout::toasts', 'shown');
    const toaster = { ...toasts.system, visible: visible.system };
    const run = scenario();
    run.Fact('the toast is still there').shown(toaster);
    await run.beginWhen('the toast is still there');
    toasts.note({ text: 'Saved' });

    await expect(run.play('the toast is still there')).rejects.toThrow(/hidden/);
  });
});

describe('what a state check read, for the report', () => {
  const readNames = (): string[] => currentScreenReads.take().map((read) => `${read.system.name} ${JSON.stringify(read.delta)}`);

  it('keeps what the element showed when a .shown passed', async () => {
    currentScreenReads.take();
    const panel = visibleElement('dom:account::addresses', true, { text: 'Delivery addresses' });
    const run = scenario();
    run.Fact('the addresses panel is shown').shown(panel.system);
    await run.beginWhen('the addresses panel is shown');
    await run.play('the addresses panel is shown');

    expect(readNames()).toEqual(['dom:account::addresses [{"text":"Delivery addresses"}]']);
  });

  it('keeps what an element showed for a .holdsIn on it, and keeps the panel shown even before its text', async () => {
    currentScreenReads.take();
    const panel = visibleElement('dom:account::addresses', true);
    const run = scenario();
    run.Fact('the addresses panel is visible').shown(panel.system);
    await run.beginWhen('the addresses panel is visible');
    await run.play('the addresses panel is visible');

    expect(readNames()).toEqual(['dom:account::addresses []']);
  });

  it('keeps nothing for a .not.shown, nor for a check that failed', async () => {
    currentScreenReads.take();
    const dialog = visibleElement('dom:payment::confirm', false);
    const absence = scenario();
    absence.Fact('no confirmation is shown').not.shown(dialog.system, immediately());
    await absence.beginWhen('no confirmation is shown');
    await absence.play('no confirmation is shown');
    const failing = scenario();
    failing.Fact('the confirmation is shown').shown(dialog.system);
    await failing.beginWhen('the confirmation is shown');
    await failing.play('the confirmation is shown').catch(() => undefined);

    expect(readNames()).toEqual([]);
  });
});
