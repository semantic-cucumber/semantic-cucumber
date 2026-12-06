import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { departuresFrom, writeReference } from './references';

const folder = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'report-views-')), 'orders');

describe('the reference of what the screens of a report receive', () => {
  it('is matched by the screens it was written from', () => {
    const reference = folder();
    const screens = { home: { cards: [{ count: 12 }] }, tree: { domains: ['ordering'] } };
    writeReference(reference, screens);

    expect(fs.readdirSync(reference).sort()).toEqual(['home.json', 'tree.json']);
    expect(departuresFrom(reference, screens)).toEqual([]);
  });

  it('says by its path each value that departs from it, the value of the reference first', () => {
    const reference = folder();
    writeReference(reference, { home: { cards: [{ count: 12 }, { count: 3 }] } });

    expect(departuresFrom(reference, { home: { cards: [{ count: 12 }, { count: 2 }] } })).toEqual(['home.cards[1].count: 3 → 2']);
  });

  it('says a screen the reference does not hold, and one it holds that is no longer drawn', () => {
    const reference = folder();
    writeReference(reference, { home: { title: 'orders' } });

    expect(departuresFrom(reference, { rights: ['customer'] })).toEqual(['home: {"title":"orders"} → null', 'rights: null → ["customer"]']);
  });

  it('forgets the screens of the reference it replaces', () => {
    const reference = folder();
    writeReference(reference, { home: 1, tree: 2 });
    writeReference(reference, { home: 1 });

    expect(fs.readdirSync(reference)).toEqual(['home.json']);
  });
});
