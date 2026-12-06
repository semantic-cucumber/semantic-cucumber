import { describe, expect, it, vi } from 'vitest';
import { isEmptyResponseBody } from '../../../src/runtime/use-cases/response-emptiness';

describe('a response body that tells nothing', () => {
  it.each([
    ['null', null],
    ['an empty text', ''],
    ['an empty list', []],
    ['an object with no field', {}],
    ['an object whose every field is null, undefined or empty text', { id: null, name: undefined, label: '' }],
    ['an object whose only field is an empty list', { results: [] }],
    ['bytes of no length', new Uint8Array(0)],
    ['a buffer of no length', new ArrayBuffer(0)],
  ])('is empty: %s', (_shape, body) => {
    expect(isEmptyResponseBody(body)).toBe(true);
  });

  it.each([
    ['a zero, which may count what someone else has', 0],
    ['false', false],
    ['a text', 'order-1'],
    ['a list holding an item', [{}]],
    ['a field holding data', { id: 'order-1' }],
    ['a field holding zero', { count: 0 }],
    ['a field holding false', { archived: false }],
    ['a nested object, which says that something exists, even with empty fields', { product: { name: null } }],
    ['an empty list beside another field', { results: [], size: 0 }],
    ['an empty list beside an empty field', { results: [], next: null }],
    ['the bytes of a document', new Uint8Array([37, 80, 68, 70])],
    ['the buffer of a document', new Uint8Array([37, 80, 68, 70]).buffer],
    ['a blob, whose content the rule cannot read', new Blob(['%PDF'])],
    ['a map holding an entry', new Map([['id', 'order-1']])],
    ['an instance of a class, whatever it hides', new (class Order { readonly #id = 'order-1'; get id(): string { return this.#id; } })()],
  ])('is not empty: %s', (_shape, body) => {
    expect(isEmptyResponseBody(body)).toBe(false);
  });
});

describe('the bytes of a large document', () => {
  it('are judged by their length, without going through them', () => {
    const document = new Uint8Array(5_000_000).fill(37);
    const valuesSpy = vi.spyOn(Object, 'values');

    expect(isEmptyResponseBody(document)).toBe(false);
    expect(valuesSpy).not.toHaveBeenCalled();
    valuesSpy.mockRestore();
  });
});
