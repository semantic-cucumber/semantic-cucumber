import { describe, expect, it } from 'vitest';
import { boundsFor, statementAt, verdictAcross, type RoundTrip } from './round-trip';
import { signatureOf } from './round-trip-shape';
import { DEFAULT_BOUNDS } from './wizard-paths';

const STEPS = `import { Given } from '@semantic-cucumber/cucumber';

Given.Fact('orders are empty').applyIn(ordersDb, (db) =>
  db.tables.orders.clear(),
);
Given.Fact('the catalog is unavailable').applyIn(catalog, (api) => api.unavailable());
`;

describe('the definition taken out of its file', () => {
  it('is the whole statement written on its line, its chain and its line break included', () => {
    const statement = statementAt(STEPS, 3);

    expect(statement.text).toBe("Given.Fact('orders are empty').applyIn(ordersDb, (db) =>\n  db.tables.orders.clear(),\n);");
    expect(STEPS.slice(0, statement.start) + STEPS.slice(statement.end)).toBe(
      "import { Given } from '@semantic-cucumber/cucumber';\n\nGiven.Fact('the catalog is unavailable').applyIn(catalog, (api) => api.unavailable());\n",
    );
  });

  it('says so when no statement starts on the line', () => {
    expect(() => statementAt(STEPS, 4)).toThrow('No statement on line 4');
  });
});

describe('the verdict of the walks made with narrower then wider bounds', () => {
  const trip = (verdict: RoundTrip['verdict'], capped = false): RoundTrip => ({ verdict, expected: 'Given.Fact(…)', ...(capped ? { capped: true as const } : {}) });

  it('is written again when one walk wrote the definition again, the one stopped at its bound included', () => {
    expect(verdictAcross([trip('not reached'), trip('written again', true)]).verdict).toBe('written again');
    expect(verdictAcross([trip('written again'), trip('not reached', true)]).verdict).toBe('written again');
  });

  it('keeps a definition written in the same shape that fails over one never reached', () => {
    expect(verdictAcross([trip('does not compile'), trip('not reached', true)]).verdict).toBe('does not compile');
  });

  it('cannot conclude when the wider walk stopped at its bound before reaching the definition', () => {
    expect(verdictAcross([trip('not reached'), trip('not reached', true)]).verdict).toBe('inconclusive');
  });

  it('is not reached when the wider walk went through every path', () => {
    expect(verdictAcross([trip('not reached', true), trip('not reached')]).verdict).toBe('not reached');
  });
});

describe('the walks made to write a definition again', () => {
  it('stay within the bounds of the bench for a definition that applies in or checks one system', () => {
    expect(boundsFor(signatureOf("Then.Fact('no order is recorded').unchangedIn(ordersDb.tables.orders);")!)).toEqual([DEFAULT_BOUNDS]);
  });

  it('walk the second check whole once the bench walk missed it, for a definition that checks two', () => {
    const twice = boundsFor(signatureOf("Then.Fact('the order is cancelled').changedIn(ordersDb.tables.orders).sent(bus.orderCancelled);")!);

    expect(twice).toHaveLength(2);
    expect(twice[0]).toEqual(DEFAULT_BOUNDS);
    expect(twice[1]!.orthogonal.test('target2')).toBe(false);
  });
});
