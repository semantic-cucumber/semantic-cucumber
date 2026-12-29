import { describe, expect, it } from 'vitest';
import { outsideRunGapsOf } from '../../../../../../src/model/judgements/project/run/gaps/outside-run-gaps';

const alone = { formatterAttached: false, inAWorker: false, waysDeclared: false, config: {} };

describe('what a run played by cucumber-js alone did not do, that semantic-cucumber run does', () => {
  it('wrote no report, whatever the project declares', () => {
    expect(outsideRunGapsOf(alone)).toEqual(['report']);
  });

  it('played none of the ways of doing, when a phrase declares one by .via', () => {
    expect(outsideRunGapsOf({ ...alone, waysDeclared: true })).toEqual(['report', 'ways']);
  });

  it('neither raised nor took down the environment the project declares', () => {
    for (const env of [{ up: 'docker compose up -d' }, { start: 'npm start' }, { down: 'docker compose down' }]) {
      expect(outsideRunGapsOf({ ...alone, config: { env } }), JSON.stringify(env)).toEqual(['report', 'environment']);
    }
  });

  it('set none of the variables the project declares for its suite', () => {
    const declaring = [
      { env: { vars: { SHOP_URL: 'http://localhost:4320' } } },
      { sequenceTrace: 'reports/sequence.jsonl' },
      { mocks: { mountPoints: { orders: { at: '/orders', overrides: 'ORDERS_URL' } } } },
    ];
    for (const config of declaring) expect(outsideRunGapsOf({ ...alone, config }), JSON.stringify(config)).toEqual(['report', 'variables']);
  });

  it('applied no default stack, when the project declares one', () => {
    expect(outsideRunGapsOf({ ...alone, config: { stacks: { postgres: { vars: {} } }, defaultStack: 'postgres' } })).toEqual(['report', 'stack']);
  });

  it('applied no stack where run would have applied none either, a default named without stacks', () => {
    expect(outsideRunGapsOf({ ...alone, config: { defaultStack: 'postgres' } })).toEqual(['report']);
  });

  it('says only the report for a project that declares none of the others', () => {
    expect(outsideRunGapsOf({ ...alone, config: { env: { vars: {} }, mocks: { mountPoints: { orders: { at: '/orders' } } } } })).toEqual(['report']);
  });

  // The formatter's summary says what this run missed, and semantic-cucumber run always loads it.
  it('is no concern of a run the formatter of semantic-cucumber follows', () => {
    expect(outsideRunGapsOf({ ...alone, formatterAttached: true, waysDeclared: true })).toEqual([]);
  });

  // The workers of a parallel run play the scenarios while the formatter stays in the main process: each would say it.
  it('is no concern of a worker of a parallel run', () => {
    expect(outsideRunGapsOf({ ...alone, inAWorker: true, waysDeclared: true })).toEqual([]);
  });
});
