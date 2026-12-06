import { describe, expect, it } from 'vitest';

import { hashPassword, verifyPassword } from '../../src/passwords.ts';

describe('a stored password', () => {
  it('accepts the password it was made from', () => {
    expect(verifyPassword('correct horse', hashPassword('correct horse'))).toBe(true);
  });

  it('refuses any other password', () => {
    expect(verifyPassword('wrong horse', hashPassword('correct horse'))).toBe(false);
  });

  it('never stores the password itself, and differs for the same password', () => {
    const first = hashPassword('correct horse');

    expect(first).not.toContain('correct horse');
    expect(hashPassword('correct horse')).not.toBe(first);
  });

  it('refuses everything against a value that is not a hash, such as an anonymized account', () => {
    expect(verifyPassword('', '')).toBe(false);
  });
});
