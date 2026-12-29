import { EXPECTED_RULE } from '../../src/core/expected-rule';

/** The mark ValueIs.oneOf lays, as cucumber writes it: system reads it without depending on cucumber. */
export function oneOf(...values: (string | number | boolean)[]): object {
  const written = `ValueIs.oneOf(${values.map((value) => (typeof value === 'number' ? String(value) : JSON.stringify(value))).join(', ')})`;
  return { [EXPECTED_RULE]: { written, nature: 'a constraint of a Then', mockLimit: 'never by a constraint of ValueIs other than oneOf', verifiedInThen: 'it', carriesWrittenValues: true, mockAlternatives: values } };
}
