import { describe, expect, it } from 'vitest';
import { keptUnder } from './kept-values';

describe('what a file of a run keeps under a field', () => {
  it.each([
    ['as a value', { samples: [{ after: { password_hash: 'scrypt$1' } }] }],
    ['in a JSON text', { samples: ['{"after":{"password_hash":"scrypt$1"}}'] }],
    ['in a JSON text a message holds', { samples: [{ bodyText: '[{"password_hash":"scrypt$1"}]' }] }],
  ])('is found %s', (_how, content) => {
    expect(keptUnder(content, 'password_hash')).toEqual(['scrypt$1']);
  });

  it('is nothing where the field is not', () => {
    expect(keptUnder({ samples: ['password_hash', '{cut'], password: 'x' }, 'password_hash')).toEqual([]);
  });
});
