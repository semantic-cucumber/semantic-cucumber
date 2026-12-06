import { describe, expect, it } from 'vitest';
import { CompositeObservable, together, type CompositeDelta } from '../../src/core/composite';
import { countOf, hasMoved, assertNoChange } from '../../src/core/delta';
import { JournalObservable } from '../../src/core/journal';
import { StateObservable } from '../../src/core/state';

class Notes extends JournalObservable<string> {
  constructor(
    readonly name: string,
    private readonly written: string[] = [],
  ) {
    super();
  }

  write(note: string): void {
    this.written.push(note);
  }

  protected entries(): readonly string[] {
    return this.written;
  }
}

class Rows extends StateObservable<{ id: string }> {
  constructor(
    readonly name: string,
    private present: { id: string }[] = [],
  ) {
    super();
  }

  add(id: string): void {
    this.present = [...this.present, { id }];
  }

  protected rows(): Promise<readonly { id: string }[]> {
    return Promise.resolve(this.present);
  }
}

describe('an observable made of observables', () => {
  it('returns what happened on each of its leaves', async () => {
    const reservations = new Notes('inventory:reserveStock');
    const reads = new Notes('inventory:readStock');
    const inventory = together('inventory', reservations, reads);

    const mark = await inventory.mark();
    reservations.write('POST /reservations');
    reads.write('GET /stock/1');
    reads.write('GET /stock/2');

    expect(await inventory.since(mark)).toEqual({
      byLeaf: { 'inventory:reserveStock': ['POST /reservations'], 'inventory:readStock': ['GET /stock/1', 'GET /stock/2'] },
    });
  });

  // The reader reaches a part by its declared name, not by rebuilding the leaf's full name.
  describe('the parts read by their declared name', () => {
    it('gives each declared part its leaf\'s delta', async () => {
      const reservations = new Notes('inventory:reserveStock');
      const inventory = new CompositeObservable('inventory', [reservations], { reserveStock: 'inventory:reserveStock' });

      const mark = await inventory.mark();
      reservations.write('POST /reservations');
      const delta = (await inventory.since(mark)) as CompositeDelta & { reserveStock: unknown };

      expect(delta.reserveStock).toEqual(['POST /reservations']);
    });

    it('keeps them out of the keys and of a serialisation: byLeaf alone holds the parts', async () => {
      const reservations = new Notes('inventory:reserveStock');
      const inventory = new CompositeObservable('inventory', [reservations], { reserveStock: 'inventory:reserveStock' });

      const delta = await inventory.since(await inventory.mark());

      expect(Object.keys(delta)).toEqual(['byLeaf']);
      expect(JSON.stringify(delta)).toBe('{"byLeaf":{"inventory:reserveStock":[]}}');
    });

    it('refuses a part named byLeaf, which would hide every other part', () => {
      expect(() => new CompositeObservable('inventory', [new Notes('inventory:byLeaf')], { byLeaf: 'inventory:byLeaf' })).toThrow(/names a part "byLeaf"/);
    });

    it('keeps the names of the leaves it keeps when restricted', async () => {
      const reservations = new Notes('inventory:reserveStock');
      const reads = new Notes('inventory:readStock');
      const inventory = new CompositeObservable('inventory', [reservations, reads], { reserveStock: 'inventory:reserveStock', readStock: 'inventory:readStock' });
      const restricted = inventory.restrictedTo(new Set(['inventory:readStock']));

      const delta = (await restricted.since(await restricted.mark())) as CompositeDelta & Record<string, unknown>;

      expect(delta['readStock']).toEqual([]);
      expect('reserveStock' in delta).toBe(false);
    });
  });

  // Declaring `journal` for convenience would query a database before every scenario of the corpus.
  it('is a journal only if all its leaves are', () => {
    expect(together('inventory', new Notes('a'), new Notes('b')).form).toBe('journal');
    expect(together('mixte', new Notes('a'), new Rows('b')).form).toBe('state');
  });

  // Names identify the parts of the delta: a namesake would lose one, and the check would point at the wrong leaf.
  it('refuses two leaves with the same name, and says so', () => {
    expect(() => together('inventory', new Notes('même'), new Notes('même'))).toThrowError(
      /"inventory" combines two observables named "même"/,
    );
  });

  it('restricts itself to the requested leaves, keeping its name', async () => {
    const reservations = new Notes('inventory:reserveStock');
    const reads = new Notes('inventory:readStock');
    const inventory = together('inventory', reservations, reads);

    const restricted = inventory.restrictedTo(new Set(['inventory:readStock']));

    expect(restricted.name).toBe('inventory');
    expect(restricted.leaves.map((leaf) => leaf.name)).toEqual(['inventory:readStock']);
  });

  it('measures a composite of composites', async () => {
    const reservations = new Notes('inventory:reserveStock');
    const mails = new Notes('mail:outbox');
    const whole = together('sortant', together('inventory', reservations), mails);

    const mark = await whole.mark();
    reservations.write('POST /reservations');

    expect(countOf(await whole.since(mark))).toBe(1);
  });
});

describe('a composite delta, each part read anew', () => {
  it('reads each part by its leaf, under the name of the leaf and under its declared name', async () => {
    const drafts = new Notes('notes:drafts');
    const sent = new Notes('notes:sent');
    const notes = new CompositeObservable('notes', [drafts, sent], { drafts: 'notes:drafts', sent: 'notes:sent' });
    const mark = await notes.mark();
    drafts.write('hello');
    sent.write('bye');

    const read = notes.deltaReadBy(await notes.since(mark), (part, leaf) => (part as string[]).map((note) => `${leaf.name} holds ${note}`)) as CompositeDelta & Record<string, unknown>;

    expect(read.byLeaf).toEqual({ 'notes:drafts': ['notes:drafts holds hello'], 'notes:sent': ['notes:sent holds bye'] });
    expect(read['drafts']).toEqual(['notes:drafts holds hello']);
    expect(Object.keys(read)).toEqual(['byLeaf']);
  });

  it('leaves as it is a part whose leaf it does not hold', () => {
    const notes = new CompositeObservable('notes', [new Notes('notes:drafts')]);

    const read = notes.deltaReadBy({ byLeaf: { 'notes:drafts': ['hello'], 'notes:archived': ['old'] } }, (part) => (part as string[]).length);

    expect(read.byLeaf).toEqual({ 'notes:drafts': 1, 'notes:archived': ['old'] });
  });
});

describe('a composite delta, as counted', () => {
  const composite = (byLeaf: Record<string, unknown>) => ({ byLeaf });

  it('is worth the sum of its parts', () => {
    expect(countOf(composite({ a: ['x'], b: { created: [1], updated: [], removed: [] } }))).toBe(2);
  });

  // Without this case, `none()` on a composite would always fail: an unknown shape counts as a movement, on purpose.
  it('lets none() hold for a composite', async () => {
    const inventory = together('inventory', new Notes('inventory:reserveStock'), new Notes('inventory:readStock'));

    const mark = await inventory.mark();

    const delta = await inventory.since(mark);

    expect(() => assertNoChange(delta)).not.toThrow();
  });

  it('stays unreadable if one of its parts is', () => {
    expect(countOf(composite({ a: ['x'], b: 'une forme inconnue' }))).toBe(-1);
    expect(hasMoved(composite({ b: 'une forme inconnue' }))).toBe(true);
  });
});
