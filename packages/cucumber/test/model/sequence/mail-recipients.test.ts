import { describe, expect, it } from 'vitest';
import { mailRecipients } from '../../../src/model/sequence/mail-recipients';

describe('recipients of a mail', () => {
  it('reads the addresses under a recipient key, whatever the API schema', () => {
    expect(mailRecipients({ from: 'app@x.io', personalizations: [{ to: [{ email: 'ana@x.io' }] }] })).toEqual([
      'ana@x.io',
    ]);
  });

  it('recognizes the variants of role keys (cc, bcc, recipients…)', () => {
    expect(mailRecipients({ recipients: ['a@x.io'], cc: 'b@x.io', sender: 'me@x.io' })).toEqual(['a@x.io', 'b@x.io']);
  });

  it('falls back on the unclassified addresses that are not the sender', () => {
    expect(mailRecipients({ from: 'me@x.io', payload: { user: 'bob@x.io', copy: 'me@x.io' } })).toEqual(['bob@x.io']);
  });

  it('reads a serialized body', () => {
    expect(mailRecipients(JSON.stringify({ to: 'ana@x.io' }))).toEqual(['ana@x.io']);
  });

  it('returns nothing from an unreadable body or one without address', () => {
    expect(mailRecipients('not json')).toEqual([]);
    expect(mailRecipients({ to: 'personne' })).toEqual([]);
    expect(mailRecipients(undefined)).toEqual([]);
  });
});
