import { describe, expect, it } from 'vitest';
import { keptValue } from '../../../src/runtime/observed-values/kept-value';
import { readingOf } from '../../../src/runtime/observed-values/provenance';
import { verifyingAttempt, type Check } from '../../../src/runtime/observed-values/verification';

interface CartLine {
  readonly sku: string;
  readonly quantity: number;
}

interface Checks {
  beAbsent(): void;
  beEmpty(): void;
  contain(expected: unknown): void;
  equal(expected: unknown): void;
  match(expected: unknown): void;
  satisfy(verify: (kept: unknown) => void): void;
}
type Kept = { readonly should: Checks; readonly length: number; where(expected: unknown): Kept; readonly [index: number]: Kept };

const LAMP: CartLine = { sku: 'desk-lamp', quantity: 1 };

async function verifying(kept: unknown, verify: (kept: Kept) => unknown): Promise<readonly Check[]> {
  const reading = readingOf('storage:shop.cart');
  const { checks } = await verifyingAttempt(reading, () => verify(keptValue(kept, reading) as Kept));
  return checks;
}

const kinds = (checks: readonly Check[]): string[] => checks.map(({ kind }) => kind);

describe('a list the browser keeps', () => {
  it('is verified as any list observed', async () => {
    expect(kinds(await verifying([LAMP], (lines) => lines.should.contain({ sku: 'desk-lamp' })))).toEqual(['contain']);
    await expect(verifying([LAMP], (lines) => lines.should.contain({ sku: 'oak-chair' }))).rejects.toThrow('should.contain failed on storage:shop.cart.');
  });

  it('is not absent when empty, and beAbsent says what is kept', async () => {
    await expect(verifying([], (lines) => lines.should.beAbsent())).rejects.toThrow('should.beAbsent failed on storage:shop.cart. The browser keeps [] under it.');
    await expect(verifying([LAMP], (lines) => lines.should.beAbsent())).rejects.toThrow('The browser keeps [{"sku":"desk-lamp","quantity":1}] under it.');
  });

  it('gives beAbsent on what is kept, and on no part or selection of it', async () => {
    await verifying([LAMP], (lines) => {
      expect(lines.where({ sku: 'desk-lamp' }).should.beAbsent).toBeUndefined();
      expect(lines[0]!.should.beAbsent).toBeUndefined();
    });
  });
});

describe('an object the browser keeps', () => {
  it('is verified as any object observed, and is not absent', async () => {
    expect(kinds(await verifying({ theme: 'dark' }, (preferences) => preferences.should.match({ theme: 'dark' })))).toEqual(['match']);
    await expect(verifying({ theme: 'dark' }, (preferences) => preferences.should.beAbsent())).rejects.toThrow('The browser keeps {"theme":"dark"} under it.');
  });
});

describe('a text the browser keeps', () => {
  it('is verified by what carries its checks', async () => {
    expect(kinds(await verifying('closed', (offer) => offer.should.equal('closed')))).toEqual(['equal']);
    expect(kinds(await verifying('closed until 12 March', (offer) => offer.should.match(/^closed/)))).toEqual(['match']);
    await expect(verifying('closed', (offer) => offer.should.equal('open'))).rejects.toThrow('should.equal failed on storage:shop.cart. Expected "open", read "closed".');
  });

  it('is not absent when empty', async () => {
    await expect(verifying('', (offer) => offer.should.beAbsent())).rejects.toThrow('The browser keeps "" under it.');
    expect(kinds(await verifying('', (offer) => offer.should.equal('')))).toEqual(['equal']);
  });

  it('is kept when it is the null of a JSON value', async () => {
    await expect(verifying(null, (kept) => kept.should.beAbsent())).rejects.toThrow('The browser keeps null under it.');
    expect(kinds(await verifying(null, (kept) => kept.should.equal(null)))).toEqual(['equal']);
  });
});

describe('nothing kept by the browser', () => {
  it('passes beAbsent, kept as a check made', async () => {
    expect(kinds(await verifying(undefined, (lines) => lines.should.beAbsent()))).toEqual(['beAbsent']);
  });

  it('fails any other check the same way, whatever was expected there', async () => {
    const told = 'failed on storage:shop.cart. The browser keeps nothing under it. To verify that it keeps nothing, use beAbsent.';

    await expect(verifying(undefined, (lines) => lines.should.contain({ sku: 'desk-lamp' }))).rejects.toThrow(`should.contain ${told}`);
    await expect(verifying(undefined, (lines) => lines.should.beEmpty())).rejects.toThrow(`should.beEmpty ${told}`);
    await expect(verifying(undefined, (offer) => offer.should.equal('closed'))).rejects.toThrow(`should.equal ${told}`);
    await expect(verifying(undefined, (preferences) => preferences.should.match({ theme: 'dark' }))).rejects.toThrow(`should.match ${told}`);
    await expect(verifying(undefined, (lines) => lines.should.satisfy(() => undefined))).rejects.toThrow(`should.satisfy ${told}`);
  });

  it('refuses to be read as the value its type promises, naming what was read', async () => {
    const told = (member: string) =>
      `The browser keeps nothing under storage:shop.cart, and "${member}" was read on what it keeps. To verify that it keeps nothing, use should.beAbsent().`;

    await expect(verifying(undefined, (lines) => lines.length)).rejects.toThrow(told('length'));
    await expect(verifying(undefined, (lines) => lines.where({ sku: 'desk-lamp' }))).rejects.toThrow(told('where'));
    await expect(verifying(undefined, (lines) => lines[0])).rejects.toThrow(told('0'));
  });

  it('can be returned by the callback of a step, which waits for what it returns', async () => {
    await expect(verifying(undefined, (lines) => lines)).resolves.toEqual([]);
    await expect(verifying(undefined, (lines) => lines.should)).resolves.toEqual([]);
  });
});
