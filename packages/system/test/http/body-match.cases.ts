/** Bodies and whether `{ a: 1, b: 2 }` must match them: the table the real WireMock is checked against too. */
export const CONTAINS_CASES: readonly { readonly body: unknown; readonly carries: boolean; readonly why: string }[] = [
  { body: { a: 1, b: 2 }, carries: true, why: 'both values at the root' },
  { body: [{ a: 1, b: 2 }], carries: true, why: 'both values on an element of a root array' },
  { body: { data: { a: 1, b: 2 } }, carries: true, why: 'both values on a nested object' },
  { body: { list: [{ c: 3 }, { a: 1, b: 2 }] }, carries: true, why: 'both values on an element of a nested array' },
  { body: [{ a: 1 }, { b: 2 }], carries: false, why: 'the values spread over two elements' },
  { body: { x: { a: 1 }, y: { b: 2 } }, carries: false, why: 'the values spread over two nested objects' },
  { body: { a: 1, b: 3 }, carries: false, why: 'one value differs' },
  { body: { a: '1', b: 2 }, carries: true, why: 'a number given as its exact text, as WireMock reads it' },
  { body: { a: '01', b: 2 }, carries: false, why: 'a number given as another text' },
  { body: { a: true, b: 2 }, carries: false, why: 'a boolean where a number is expected' },
];
