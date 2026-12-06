import { describe, expect, it } from 'vitest';
import { writesReadAsStateOf } from '../../../../../src/model/judgements/project/migration/writes-read-as-state';

const WHEN = { text: 'the customer adds "Desk lamp" to their cart', role: 'action', line: 12 };
const keepsTheCart = { text: 'the browser keeps 1 "desk-lamp" in the cart', role: 'outcome', line: 13, systems: [{ key: 'storage:shop', mentioned: true, reads: 'storage:shop.cart' }] };
const cartWritten = { system: 'storage:shop.cart', systemKey: 'storage:shop.cart', change: { kind: 'keptNow' as const, count: 1 } };

describe('a write of the When that a Then only read as it stands', () => {
  it('names the Then that read the key, and the verb that checks it as a change', () => {
    const advised = writesReadAsStateOf([WHEN, keepsTheCart], { status: 'passed', silentEffects: [cartWritten] });

    expect(advised).toEqual([{ line: 13, step: 'the browser keeps 1 "desk-lamp" in the cart', written: 'storage:shop.cart', verb: 'changedIn' }]);
  });

  it('names it for a key the When removed', () => {
    const removed = { ...cartWritten, change: { kind: 'noLongerKept' as const } };

    expect(writesReadAsStateOf([WHEN, keepsTheCart], { status: 'passed', silentEffects: [removed] }).map((advice) => advice.verb)).toEqual(['changedIn']);
  });

  it('leaves alone a Then that read another key of the same storage', () => {
    const keepsForLater = { ...keepsTheCart, systems: [{ key: 'storage:shop', mentioned: true, reads: 'storage:shop.savedForLater' }] };

    expect(writesReadAsStateOf([WHEN, keepsForLater], { status: 'passed', silentEffects: [cartWritten] })).toEqual([]);
  });

  // What a Given posed is no write of the When: the run reports none, and the Then that reads it is right to.
  it('leaves alone a Then that reads what the When did not write', () => {
    expect(writesReadAsStateOf([WHEN, keepsTheCart], { status: 'passed', silentEffects: [] })).toEqual([]);
  });

  it('leaves alone a Given that poses the key', () => {
    const posesTheCart = { ...keepsTheCart, role: 'context' };

    expect(writesReadAsStateOf([posesTheCart, WHEN], { status: 'passed', silentEffects: [cartWritten] })).toEqual([]);
  });

  // A scenario that did not pass stopped before its checks: nothing it left is judged unverified.
  it('says nothing of a scenario that did not pass', () => {
    expect(writesReadAsStateOf([WHEN, keepsTheCart], { status: 'failed', silentEffects: [cartWritten] })).toEqual([]);
  });

  // Read after an earlier When, before the one that wrote: that Then is right to read a state.
  it('leaves alone a Then that stands before the last When', () => {
    const later = { text: 'the customer adds another lamp', role: 'action', line: 14 };
    const toast = { text: 'a toast reads "Added"', role: 'outcome', line: 15 };

    expect(writesReadAsStateOf([WHEN, keepsTheCart, later, toast], { status: 'passed', silentEffects: [cartWritten] })).toEqual([]);
  });

  it('names once a write two Thens read, on the first', () => {
    const again = { ...keepsTheCart, text: 'the browser keeps a cart', line: 14 };

    expect(writesReadAsStateOf([WHEN, keepsTheCart, again], { status: 'passed', silentEffects: [cartWritten] }).map((advice) => advice.line)).toEqual([13]);
  });
});

describe('a table the When wrote and a Then only read as it stands', () => {
  const readsTheLines = { text: 'the order holds two lines', role: 'outcome', line: 9, systems: [{ key: 'db:orders', mentioned: true, reads: 'db:orders.orderLines' }] };
  const linesWritten = (change: object) => ({ system: 'db:orders.orderLines', systemKey: 'db:orders.orderLines', change });
  const verbFor = (change: object) => writesReadAsStateOf([readsTheLines], { status: 'passed', silentEffects: [linesWritten(change)] as never }).map((advice) => advice.verb);

  it('names the verb of the kind of change the run saw', () => {
    expect(verbFor({ kind: 'countChange', delta: 2 })).toEqual(['createdIn']);
    expect(verbFor({ kind: 'countChange', delta: -1 })).toEqual(['removedFrom']);
    expect(verbFor({ kind: 'state', created: 0, updated: 3, removed: 0 })).toEqual(['updatedIn']);
  });

  // The same count of rows says a row changed, or one came as another went: no kind is named on a guess.
  it('names .changedIn when the run only knows the table changed', () => {
    expect(verbFor({ kind: 'contentChanged' })).toEqual(['changedIn']);
  });

  it('names .changedIn when rows changed in several ways', () => {
    expect(verbFor({ kind: 'state', created: 1, updated: 1, removed: 0 })).toEqual(['changedIn']);
  });

  // Nothing says which table it looked at: it is named as a guess, the write being unverified either way.
  it('names, as a guess, a Then that read its database whole', () => {
    const readsTheDatabase = { ...readsTheLines, systems: [{ key: 'db:orders', mentioned: true }] };

    expect(writesReadAsStateOf([readsTheDatabase], { status: 'passed', silentEffects: [linesWritten({ kind: 'countChange', delta: 1 })] as never })).toEqual([
      { line: 9, step: 'the order holds two lines', written: 'db:orders.orderLines', verb: 'createdIn', guessed: true },
    ]);
  });

  it('names the Then that read the very table rather than one that read the database whole', () => {
    const readsTheDatabase = { ...readsTheLines, text: 'the database holds the order', line: 8, systems: [{ key: 'db:orders', mentioned: true }] };

    expect(writesReadAsStateOf([readsTheDatabase, readsTheLines], { status: 'passed', silentEffects: [linesWritten({ kind: 'countChange', delta: 1 })] as never })).toEqual([
      { line: 9, step: 'the order holds two lines', written: 'db:orders.orderLines', verb: 'createdIn' },
    ]);
  });

  // `db:order` and `db:orders` are two databases: the one only begins the name of the other.
  it('leaves alone a Then that read another database whose name begins the one written', () => {
    const readsAnotherDatabase = { ...readsTheLines, systems: [{ key: 'db:order', mentioned: true }] };

    expect(writesReadAsStateOf([readsAnotherDatabase], { status: 'passed', silentEffects: [linesWritten({ kind: 'countChange', delta: 1 })] as never })).toEqual([]);
  });

  // The entries of a journal are read by .sent, .requested or .appears: a .holdsIn on it is another matter.
  it('says nothing of what a journal received', () => {
    expect(verbFor({ kind: 'entries', count: 1 })).toEqual([]);
  });
});
