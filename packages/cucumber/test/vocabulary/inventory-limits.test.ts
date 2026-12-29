import { describe, expect, it } from 'vitest';
import { MAX_NAME_LENGTH } from '@semantic-cucumber/replay/internal';
import { INVENTORY_NAME_LENGTH } from '../../src/vocabulary/inventory-limits';

describe('the length of a name the report reasons on', () => {
  it('is the one the capture cuts a name at', () => {
    expect(INVENTORY_NAME_LENGTH).toBe(MAX_NAME_LENGTH);
  });
});
