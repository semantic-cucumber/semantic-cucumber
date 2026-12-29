import { describe, expect, it } from 'vitest';
import { assertsAbsence, callbackAssertsAbsence } from '../../../src/vocabulary/steps/absence-reading';

type Rows = { should: { beEmpty(): void; haveCount(count: number): void } };

const written = (callback: string): boolean => assertsAbsence(`, rows, ${callback}`);

describe('whether the callback of a check asserts an absence', () => {
  it.each([
    'rows => rows.should.beEmpty()',
    '(rows) => { return rows.should.beEmpty(); }',
    'function (rows) { return rows.should.beEmpty(); }',
    'async function empty(rows) { rows.should.beEmpty(); }',
    '(rows) => {\n  // nothing; not one line\n  return rows.should.beEmpty();\n}',
    '(rows) => rows /* all; of them */.should.beEmpty()',
    "(rows) => rows.where({ label: ';' }).should.beEmpty()",
    "(rows) => rows.where((row) => /o'clock/.test(row.at)).should.beEmpty()",
    '(rows) => rows.where((row) => /"/.test(row.at)).should.beEmpty()',
    '(rows) => rows.where((row) => /`/.test(row.at)).should.beEmpty()',
    '(rows) => rows.where((row) => /[/*]/.test(row.at)).should.beEmpty()',
  ])('reads %s as an absence', (callback) => {
    expect(written(callback)).toBe(true);
  });

  it.each([
    'rows => rows.should.haveCount(1)',
    '(rows) => {\n  // rows.should.beEmpty(\n  rows.should.haveCount(1);\n}',
    '(rows) => rows.should.haveCount(1) // .should.beEmpty(',
    "(rows) => rows.where('.should.beEmpty(').should.haveCount(1)",
    '(rows) => rows.where((row) => /.should.beEmpty(x)/.test(row.at)).should.haveCount(1)',
  ])('reads %s as a presence', (callback) => {
    expect(written(callback)).toBe(false);
  });

  it.each(['once.shown(CartPage.total)', "within('5s')"])('reads an absence behind %s', (moment) => {
    expect(written(`${moment}, (rows) => rows.should.beEmpty()`)).toBe(true);
  });

  it('reads a function given to the run', () => {
    expect(callbackAssertsAbsence(function (rows: Rows) { return rows.should.beEmpty(); })).toBe(true);
  });

  it('cannot read a bound callback, whose source is hidden', () => {
    expect(callbackAssertsAbsence(((rows: Rows) => rows.should.beEmpty()).bind(null))).toBe(false);
  });
});
