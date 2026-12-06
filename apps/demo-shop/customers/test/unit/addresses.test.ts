import { describe, expect, it } from 'vitest';

import { addAddress, chooseDefaultAddress, defaultAddressOf, parseAddress } from '../../src/addresses.ts';
import { InMemoryCustomerStore } from './in-memory-customer-store.ts';

const home = { line: '1 rue de la Paix', postalCode: '75002', city: 'Paris' };

function sequence(...ids: string[]): () => string {
  return () => ids.shift()!;
}

describe('reading an address', () => {
  it('keeps a French address', () => {
    expect(parseAddress(home)).toEqual({ request: home });
  });

  it.each([
    ['a postal code that is not five digits', { ...home, postalCode: '7500' }],
    ['a missing city', { ...home, city: '' }],
    ['an empty line', { ...home, line: ' ' }],
  ])('refuses %s', (_label, body) => {
    expect(parseAddress(body)).toHaveProperty('error');
  });
});

describe("a customer's addresses", () => {
  it('makes the first address the default one, and the next ones ordinary', async () => {
    const addresses = new InMemoryCustomerStore();
    const deps = { addresses, newAddressId: sequence('a-1', 'a-2') };

    await addAddress('c-1', home, deps);
    await addAddress('c-1', { ...home, city: 'Lyon', postalCode: '69001' }, deps);

    expect(addresses.addresses.map((address) => [address.id, address.preference])).toEqual([
      ['a-1', 'DEFAULT'],
      ['a-2', 'OTHER'],
    ]);
  });

  it('moves the default to the chosen address', async () => {
    const addresses = new InMemoryCustomerStore();
    const deps = { addresses, newAddressId: sequence('a-1', 'a-2') };
    await addAddress('c-1', home, deps);
    await addAddress('c-1', home, deps);

    expect(await chooseDefaultAddress('c-1', 'a-2', addresses)).toBe(true);
    expect((await defaultAddressOf('c-1', addresses))?.id).toBe('a-2');
  });

  it("refuses to choose another customer's address", async () => {
    const addresses = new InMemoryCustomerStore();
    await addAddress('c-2', home, { addresses, newAddressId: sequence('a-9') });

    expect(await chooseDefaultAddress('c-1', 'a-9', addresses)).toBe(false);
    expect((await defaultAddressOf('c-2', addresses))?.id).toBe('a-9');
  });

  it('has no default address before the first one', async () => {
    expect(await defaultAddressOf('c-1', new InMemoryCustomerStore())).toBeUndefined();
  });
});
