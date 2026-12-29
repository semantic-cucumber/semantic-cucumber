import { describe, expect, it } from 'vitest';
import { refuseEqualsFilter, refuseMatchesFilter } from '../../src/http/body-filter-refusals';
import { bodyMatches, matchesJsonPath } from '../../src/http/body-match';
import { oneOf } from './one-of.fixture';
import { MATCHES_CASES } from './body-match.cases';

describe('bodyMatches', () => {
  for (const { body, carries, why } of MATCHES_CASES) {
    it(`${carries ? 'matches' : 'refuses'} a body with ${why}`, () => {
      expect(bodyMatches(body, { a: 1, b: 2 })).toBe(carries);
    });
  }

  it('reads an array value as the whole array, in any order', () => {
    expect(bodyMatches({ order: { skus: ['lamp', 'mug'] } }, { skus: ['mug', 'lamp'] })).toBe(true);
    expect([bodyMatches({ skus: ['mug'] }, { skus: ['mug', 'lamp'] }), bodyMatches({ skus: ['mug', 'lamp', 'tee'] }, { skus: ['mug', 'lamp'] })]).toEqual([false, false]);
    expect([bodyMatches({ skus: 'mug' }, { skus: ['mug'] }), bodyMatches({ skus: null }, { skus: [] })]).toEqual([false, false]);
  });

  it('reads a ValueIs.oneOf as one of its values', () => {
    expect(bodyMatches({ noticeId: 4102 }, { noticeId: oneOf(4101, 4102) })).toBe(true);
    expect(bodyMatches({ noticeId: 1 }, { noticeId: oneOf(4101, 4102) })).toBe(false);
  });

  it('matches a null value only where the field is null', () => {
    expect(bodyMatches({ expectedBack: null }, { expectedBack: null })).toBe(true);
    expect(bodyMatches({ expectedBack: 3 }, { expectedBack: null })).toBe(false);
  });
});

describe('matchesJsonPath', () => {
  it('writes the whole motif as one filter, its values on the same object', () => {
    expect(matchesJsonPath({ a: 1, b: 'x' })).toBe('$..[?(@["a"] == 1 && @["b"] == "x")]');
  });

  it('writes an array value as its size and each of its values', () => {
    expect(matchesJsonPath({ skus: ['mug', 'lamp'] })).toBe('$..[?(@["skus"] size 2 && @["skus"] contains "mug" && @["skus"] contains "lamp")]');
  });

  it('writes a ValueIs.oneOf as a disjunction', () => {
    expect(matchesJsonPath({ noticeId: oneOf(1, 2), kind: 'report' })).toBe('$..[?((@["noticeId"] == 1 || @["noticeId"] == 2) && @["kind"] == "report")]');
  });

  it('quotes a key JSONPath would not read bare', () => {
    expect(matchesJsonPath({ 'template-id': 7 })).toBe('$..[?(@["template-id"] == 7)]');
  });
});

describe('an expression in the body filter of a mock', () => {
  it('is matched by a text that holds it at any depth, and by the text of a number, a boolean or an array, as WireMock reads them', () => {
    expect(bodyMatches({ order: { sku: 'A-MUG-01' } }, { sku: /MUG-\d+/ })).toBe(true);
    expect(bodyMatches({ sku: 'LAMP-03' }, { sku: /MUG/ })).toBe(false);
    expect(bodyMatches({ sku: 'MUG-01' }, { sku: /mug/i })).toBe(true);
    expect([bodyMatches({ quantity: 42 }, { quantity: /4/ }), bodyMatches({ gift: true }, { gift: /tru/ }), bodyMatches({ ids: [1] }, { ids: /1/ })]).toEqual([true, true, true]);
  });

  it('reads an empty text in place of null, of an object or of an absent field, as WireMock does', () => {
    expect([bodyMatches({ note: null }, { note: /^$/ }), bodyMatches({ note: { a: 1 } }, { note: /^$/ }), bodyMatches({ other: 1 }, { note: /^$/ })]).toEqual([true, true, true]);
    expect([bodyMatches({ note: null }, { note: /nul/ }), bodyMatches({ note: { sku: 'a' } }, { note: /a/ })]).toEqual([false, false]);
  });

  it('gives the same verdict each time, whatever its flags', () => {
    const everywhere = /MUG/g;

    expect([bodyMatches({ sku: 'MUG' }, { sku: everywhere }), bodyMatches({ sku: 'MUG' }, { sku: everywhere })]).toEqual([true, true]);
  });

  it('is written for WireMock as a match of the whole text that holds it, read as JavaScript reads it', () => {
    expect(matchesJsonPath({ sku: /^MUG-\d+$/ })).toBe('$..[?(@["sku"] =~ /[\\s\\S]*(?:^MUG-\\d+$)[\\s\\S]*/)]');
    expect(matchesJsonPath({ sku: /mug/gi, id: 'o-1' })).toBe('$..[?(@["sku"] =~ /[\\s\\S]*(?:mug)[\\s\\S]*/iu && @["id"] == "o-1")]');
    expect(matchesJsonPath({ path: /a\/b/, other: /[/]/ })).toBe('$..[?(@["path"] =~ /[\\s\\S]*(?:a\\/b)[\\s\\S]*/ && @["other"] =~ /[\\s\\S]*(?:[\\/])[\\s\\S]*/)]');
    expect(matchesJsonPath({ price: /\d\s€/ })).toBe(
      '$..[?(@["price"] =~ /[\\s\\S]*(?:\\d[\\s\\u00A0\\u1680\\u2000-\\u200A\\u2028\\u2029\\u202F\\u205F\\u3000\\uFEFF]€)[\\s\\S]*/)]',
    );
  });

  it.each([
    [/\u{1F600}/u, 'the flag u does not mean the same in WireMock as in JavaScript'],
    [new RegExp('\\p{L}'), '\\p does not mean the same in WireMock as in JavaScript'],
    [/\v/, '\\v does not mean the same in WireMock as in JavaScript'],
    [/\y/, '\\y does not mean the same in WireMock as in JavaScript'],
    [/[\s-z]/, '\\s beside a dash within a class of characters cannot be written the same for WireMock'],
    [/[a&&b]/, '&& within a class of characters is an intersection in WireMock'],
    [/[[a]]/, 'a [ within a class of characters is a union in WireMock'],
    [/[^]/, '[^] is refused by WireMock. Write [\\s\\S] for any character'],
    [/[]/, '[] matches no character in JavaScript, and is refused by WireMock'],
    [/{id}/, 'a { that opens no repetition is refused by WireMock'],
    [new RegExp('\\x4'), '\\x is not complete, and WireMock reads it otherwise than JavaScript'],
    [/\ca/, '\\c is not complete, and WireMock reads it otherwise than JavaScript'],
    [/\k/, '\\k is not complete, and WireMock reads it otherwise than JavaScript'],
    [/[\b]/, '\\b within a class of characters is refused by WireMock'],
    [/(?<order_id>\d+)/, 'the group name order_id is refused by WireMock, which takes letters and digits only'],
    [/\0/, '\\0 does not mean the same in WireMock as in JavaScript'],
    [/[\S]/, '\\S within a class of characters cannot be written the same for WireMock'],
  ])('is refused where WireMock would read %s otherwise than JavaScript', (expression, why) => {
    expect(() => refuseMatchesFilter('inventory:reserveStock', { sku: expression })).toThrow(`The mock of inventory:reserveStock filters its body on ${String(expression)}, and ${why}`);
  });

  it('is accepted where it only looks like what WireMock reads otherwise', () => {
    expect(() => refuseMatchesFilter('inventory:reserveStock', { sku: /\[^]/, word: /[\w\s-]/, code: /\d\.\-/, ref: /^[A-Z]{2,3}-\d{4}$/, named: /(?<orderId>\d+)\k<orderId>/, control: /\cA\x41\u0041/ })).not.toThrow();
  });

  it('is refused within an object of the filter, where a mock never reads it', () => {
    expect(() => refuseMatchesFilter('inventory:reserveStock', { order: { sku: /^MUG-/ } })).toThrow(
      'The mock of inventory:reserveStock filters its body on the object given for order, which a mock compares as it is written, its arrays in order. Write its fields at the top level of the filter, where they are looked for at any depth of the body.',
    );
  });
});

describe('an array or a ValueIs.oneOf in the body filter of a mock', () => {
  it.each([
    [['mug', 'mug'], 'two equal values'],
    [[1, '1'], 'a number and its text'],
    [[{ sku: 'mug' }], 'an object'],
    [[/mug/], 'an expression'],
    [[null], 'null'],
  ] as [unknown[], string][])('refuses an array holding %j, %s, which a mock would not match whole', (values) => {
    expect(() => refuseMatchesFilter('inventory:reserveStock', { skus: values })).toThrow(
      'The mock of inventory:reserveStock filters its body on the array given for skus, which a mock matches whole only when it holds distinct texts, numbers or booleans. For one of several values, write ValueIs.oneOf(…).',
    );
  });

  it('accepts a ValueIs.oneOf as the value of a field, and refuses it within an object or an array', () => {
    expect(() => refuseMatchesFilter('inventory:reserveStock', { status: oneOf('PAID', 'SHIPPED') })).not.toThrow();
    expect(() => refuseMatchesFilter('inventory:reserveStock', { order: { status: oneOf('PAID', 'SHIPPED') } })).toThrow(
      'The mock of inventory:reserveStock filters its body on the object given for order, which a mock compares as it is written, its arrays in order. Write its fields at the top level of the filter, where they are looked for at any depth of the body.',
    );
    expect(() => refuseMatchesFilter('inventory:reserveStock', { statuses: [oneOf('PAID', 'SHIPPED')] })).toThrow(
      'The mock of inventory:reserveStock filters its body on a ValueIs.oneOf within the array given for statuses. One of several values is accepted only as the value of a field of the filter.',
    );
  });

  it('refuses a ValueIs.oneOf of a number WireMock cannot write', () => {
    expect(() => refuseMatchesFilter('inventory:reserveStock', { quantity: oneOf(1, Infinity) })).toThrow(
      'The mock of inventory:reserveStock filters its body on ValueIs.oneOf(1, Infinity) for quantity, which a mock matches only among texts, finite numbers and booleans.',
    );
  });

  it('refuses a ValueIs.oneOf in a body compared whole, at any depth', () => {
    for (const body of [{ status: oneOf('PAID', 'SHIPPED') }, { order: { status: oneOf('PAID', 'SHIPPED') } }]) {
      expect(() => refuseEqualsFilter('inventory:reserveStock', body)).toThrow(
        `The mock of inventory:reserveStock compares its body whole with equals, and gives ValueIs.oneOf("PAID", "SHIPPED") for ${Object.keys(body)[0]}. Use matches, where one of several values is accepted.`,
      );
    }
  });
});

describe('a field without a value in the body filter of a mock', () => {
  it('is refused, the check matching every body and WireMock none', () => {
    expect(() => refuseMatchesFilter('inventory:reserveStock', { sku: undefined })).toThrow(
      'The mock of inventory:reserveStock filters its body on sku without a value. Such a filter would match every body in the check and none in WireMock. Give sku a value, or leave it out.',
    );
  });
});

describe('an object in the body filter of a mock', () => {
  it('is refused, a mock comparing it as written, its arrays in order', () => {
    expect(() => refuseMatchesFilter('inventory:reserveStock', { order: { skus: ['mug', 'lamp'] } })).toThrow(
      'The mock of inventory:reserveStock filters its body on the object given for order, which a mock compares as it is written, its arrays in order.',
    );
  });
});

describe('a number and its text, as WireMock reads them', () => {
  it('matches a text written as a decimal number where a number is carried, and a carried text only as JavaScript writes the number', () => {
    expect(['1.0', '+1', '1e0', '01', ' 1', '0x1'].map((written) => bodyMatches({ quantity: 1 }, { quantity: written }))).toEqual([true, true, true, true, false, false]);
    expect([bodyMatches({ quantity: '1' }, { quantity: 1 }), bodyMatches({ quantity: '1.0' }, { quantity: 1 })]).toEqual([true, false]);
  });

  it('reads a text of an array as a number where the filter expects a number', () => {
    expect(['01', '1.0', '+1', '.5'].map((written) => bodyMatches({ ids: [written] }, { ids: [1] }))).toEqual([true, true, true, false]);
    expect(bodyMatches({ ids: [1] }, { ids: ['1'] })).toBe(true);
  });
});

