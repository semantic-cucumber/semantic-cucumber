import assert from 'node:assert/strict';
import { describe, expect, it } from 'vitest';
import { readingOf, rootProvenance, stepInto, weakened, type Provenance } from '../../../src/runtime/observed-values/provenance';
import { readOnlyView } from '../../../src/runtime/observed-values/read-only-view';
import { check, refuseNothingVerified, verifyingAttempt } from '../../../src/runtime/observed-values/verification';

const created = readingOf('the orders created');
const orders = rootProvenance(created);
const passing = (): void => undefined;
const failing = (): never => {
  throw new Error('Expected 2 orders, but found 3.');
};

describe('an attempt of a Then', () => {
  it('keeps no evidence for a check on what was computed, which points at no element observed', async () => {
    const totals = weakened(stepInto(orders, '.map(…)'), 'derived');

    const { checks } = await verifyingAttempt(created, () => check(totals, 'contain', () => [{ total: 12 }]));

    expect(checks).toEqual([{ provenance: totals, kind: 'contain' }]);
  });

  it('keeps the failure of the author as it is, told after the check and what it was made on', async () => {
    const thrown = Object.assign(new RangeError('2 is not 3'), { actual: 2, expected: 3 });

    const failure: unknown = await verifyingAttempt(created, () =>
      check(orders, 'satisfy', () => {
        throw thrown;
      }),
    ).catch((error: unknown) => error);

    expect(failure).toBe(thrown);
    expect(thrown).toMatchObject({ message: 'should.satisfy failed on the orders created. 2 is not 3', actual: 2, expected: 3 });
  });

  it.each<[string, string, (verify: () => void) => void]>([
    ['inside a check', 'should.satisfy failed on the orders created. ', (verify) => check(orders, 'satisfy', verify)],
    ['outside any check', '', (verify) => verify()],
  ])('shows the data in the difference an assertion of Node found %s, never the view', async (_where, told, played) => {
    const data = { sku: 'MUG-01', quantity: 2 };
    const seen = readOnlyView(data, { read: (key) => Reflect.get(data, key), name: () => 'the order' });
    const failureOn = (order: object) =>
      verifyingAttempt(created, () => played(() => assert.deepEqual(order, { sku: 'MUG-01', quantity: 3 }))).catch((error: Error) => error) as Promise<Error>;

    const failure = await failureOn(seen);

    expect(failure.message).toBe((await failureOn(data)).message);
    expect(failure.message.startsWith(`${told}Expected values`)).toBe(true);
    expect(`${failure.message}${failure.stack}`).not.toContain('Proxy(');
  });

  it('tells a failure once, when the check that failed was made inside another one', async () => {
    const failure = (await verifyingAttempt(created, () =>
      check(orders, 'satisfy', () => check(stepInto(orders, '[2]'), 'contain', failing)),
    ).catch((error: unknown) => error)) as Error;

    expect(failure.message).toBe('should.contain failed on the orders created, [2]. Expected 2 orders, but found 3.');
  });

  it('throws the failure of the author as it is when its message cannot be written', async () => {
    const frozen = Object.freeze(new Error('2 is not 3'));

    const failure: unknown = await verifyingAttempt(created, () =>
      check(orders, 'satisfy', () => {
        throw frozen;
      }),
    ).catch((error: unknown) => error);

    expect(failure).toBe(frozen);
  });

  it('shows a thrown value that is no error, and keeps it as the cause', async () => {
    const thrown = Object.assign(Object.create(null) as object, { code: 4 });

    const failure = (await verifyingAttempt(created, () =>
      check(orders, 'satisfy', () => {
        throw thrown;
      }),
    ).catch((error: unknown) => error)) as Error;

    expect(failure.message).toBe('should.satisfy failed on the orders created. [Object: null prototype] { code: 4 }');
    expect(failure.cause).toBe(thrown);
  });

  it('keeps a copy of the evidence, which the driver cannot change afterwards', async () => {
    const read = ['o-1', 'o-2'];

    const { checks } = await verifyingAttempt(created, () => check(stepInto(orders, '.slice(…)'), 'haveCount', () => read));
    read.pop();

    expect(checks[0]!.evidence).toEqual(['o-1', 'o-2']);
  });

  it('keeps no evidence when a check kept no element, so that the whole reading is shown', async () => {
    const { checks } = await verifyingAttempt(created, () => check(stepInto(orders, '.slice(…)'), 'haveCount', () => []));

    expect(checks).toEqual([{ provenance: stepInto(orders, '.slice(…)'), kind: 'haveCount' }]);
  });

  it('records each check made on what it observed, with what it stood on', async () => {
    const first = stepInto(orders, '[0]');

    const { checks } = await verifyingAttempt(created, () => {
      check(orders, 'haveCount', passing);
      check(first, 'contain', passing);
    });

    expect(checks).toEqual([
      { provenance: orders, kind: 'haveCount' },
      { provenance: first, kind: 'contain' },
    ]);
  });

  it('fails as the check does', async () => {
    await expect(verifyingAttempt(created, () => check(orders, 'haveCount', failing))).rejects.toThrow('Expected 2 orders, but found 3.');
  });

  it('holds no check for a failure its callback swallowed', async () => {
    const { checks } = await verifyingAttempt(created, () => {
      try {
        check(orders, 'haveCount', failing);
      } catch {
        return;
      }
    });

    expect(checks).toEqual([]);
  });

  it('keeps the checks of a failed attempt apart from those of the next one', async () => {
    const second = readingOf('the orders created');

    await verifyingAttempt(created, () => check(orders, 'haveCount', failing)).catch(() => undefined);
    const { checks } = await verifyingAttempt(second, () => check(rootProvenance(second), 'haveCount', passing));

    expect(checks).toEqual([{ provenance: rootProvenance(second), kind: 'haveCount' }]);
  });

  it('gives back what its callback returned, which is the selection of a negated verb', async () => {
    const kept = ['o-3'];

    const { returned, checks } = await verifyingAttempt(created, () => kept);

    expect(returned).toBe(kept);
    expect(checks).toEqual([]);
  });

  it('follows a callback that waits', async () => {
    const { checks } = await verifyingAttempt(created, async () => {
      await new Promise((resolve) => setTimeout(resolve, 1));
      check(orders, 'beEmpty', passing);
    });

    expect(checks).toHaveLength(1);
  });

  it('keeps two attempts that run side by side apart', async () => {
    const cancelled = readingOf('the orders cancelled');
    const pause = () => new Promise((resolve) => setTimeout(resolve, 1));

    const [first, second] = await Promise.all([
      verifyingAttempt(created, async () => {
        await pause();
        check(orders, 'haveCount', passing);
      }),
      verifyingAttempt(cancelled, async () => {
        check(rootProvenance(cancelled), 'beEmpty', passing);
        await pause();
      }),
    ]);

    expect(first.checks.map(({ kind }) => kind)).toEqual(['haveCount']);
    expect(second.checks.map(({ kind }) => kind)).toEqual(['beEmpty']);
  });
});

describe('a check that proves nothing of this Then', () => {
  it('is refused outside any Then', () => {
    expect(() => check(stepInto(orders, '[0]'), 'contain', passing)).toThrow('should.contain was called on the orders created, [0], outside the Then where it was observed.');
  });

  it('is refused once its Then is over, though a timer of the callback still runs', async () => {
    let late: Promise<unknown> = Promise.resolve();
    await verifyingAttempt(created, () => {
      late = new Promise((resolve) => setTimeout(resolve, 2)).then(() => check(orders, 'contain', passing));
      check(orders, 'haveCount', passing);
    });

    await expect(late).rejects.toThrow('should.contain was called on the orders created, outside the Then where it was observed.');
  });

  it('is refused once its Then has failed, before the next attempt', async () => {
    let late: Promise<unknown> = Promise.resolve();
    await verifyingAttempt(created, () => {
      late = new Promise((resolve) => setTimeout(resolve, 2)).then(() => check(orders, 'contain', passing));
      check(orders, 'haveCount', failing);
    }).catch(() => undefined);

    await expect(late).rejects.toThrow('outside the Then where it was observed.');
  });

  it('is refused on what an earlier attempt of the same Then observed, or an earlier play of the same step', async () => {
    const earlier = rootProvenance(readingOf('the orders created'));

    await expect(verifyingAttempt(created, () => check(earlier, 'haveCount', passing))).rejects.toThrow(
      'should.haveCount was called on the orders created, which was not observed in this Then. It was read at another attempt, or when the same step was played before.',
    );
  });

  it('is not even made when it is refused', async () => {
    let made = false;
    const cancelled = rootProvenance(readingOf('the orders cancelled'));

    await verifyingAttempt(created, () => check(cancelled, 'beEmpty', () => void (made = true))).catch(() => undefined);

    expect(made).toBe(false);
  });

  it('is refused on what another Then observed, naming both', async () => {
    const cancelled = rootProvenance(readingOf('the orders cancelled'));

    await expect(verifyingAttempt(created, () => check(cancelled, 'beEmpty', passing))).rejects.toThrow(
      'should.beEmpty was called on the orders cancelled, which was not observed in this Then. What was observed in this Then is the orders created.',
    );
  });

  it('is refused on what was observed joined with what was not', async () => {
    const mixed: Provenance = weakened(stepInto(orders, '.concat(…)'), 'mixed');

    await expect(verifyingAttempt(created, () => check(mixed, 'contain', passing))).rejects.toThrow(
      'should.contain was called on the orders created, .concat(…), which joins what was observed in this Then with values of unknown origin. They cannot be verified together.',
    );
  });
});

describe('a Then whose callback verified nothing', () => {
  it('is refused, naming what was observed and the way out it is given', () => {
    expect(() => refuseNothingVerified([], created, 'Call .should on what was observed.')).toThrow(
      'the orders created was observed, and nothing was verified. Call .should on what was observed.',
    );
  });

  it('is taken as soon as one check was made', async () => {
    const { checks } = await verifyingAttempt(created, () => check(orders, 'haveCount', passing));

    expect(() => refuseNothingVerified(checks, created, 'Call .should on what was observed.')).not.toThrow();
  });
});
