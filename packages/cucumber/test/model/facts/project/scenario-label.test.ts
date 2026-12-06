import { describe, expect, it } from 'vitest';
import { distinctScenarioLabels, scenarioLabel } from '../../../../src/model/facts/project/scenarios';

describe('scenarioLabel', () => {
  it('leaves a short name intact', () => {
    expect(scenarioLabel('authentication is required')).toBe('authentication is required');
  });

  // A Scenario Outline whose Examples column carries a whole JSON: the title stays readable, the bracketed content shrinks.
  it('keeps the whole title and shortens the outline values', () => {
    const full =
      'invalid batches are rejected by the generated tsoa validation [{"orderIds": ["order-01", "order-02", "order-03", "order-04", "order-05"]}]';
    const label = scenarioLabel(full);
    expect(label.startsWith('invalid batches are rejected by the generated tsoa validation [')).toBe(true);
    expect(label.includes('…')).toBe(true);
    expect(label.endsWith(']')).toBe(true);
    expect(label.length).toBeLessThan(full.length);
  });

  it('respects the requested bound', () => {
    const full = 'titre [' + 'x'.repeat(200) + ']';
    expect(scenarioLabel(full, 40).length).toBeLessThanOrEqual(40);
  });

  // The ellipsis in the middle keeps the distinctive end: two outline rows differing only at the end of the payload
  // keep distinct labels.
  it('tells apart two values differing only at the end of the payload', () => {
    const base = 'invalid batches are rejected by the generated tsoa validation ';
    const a = scenarioLabel(`${base}[{"orderIds": [""]}]`);
    const b = scenarioLabel(`${base}[{"orderIds": ["   "]}]`);
    expect(a).not.toBe(b);
  });

  it('cuts a long name without brackets with a plain ellipsis', () => {
    const full = 'a'.repeat(120);
    const label = scenarioLabel(full, 30);
    expect(label.length).toBe(30);
    expect(label.endsWith('…')).toBe(true);
  });

  it('falls back on a plain cut when the title alone exceeds the bound', () => {
    const full = 'a'.repeat(100) + ' [payload]';
    const label = scenarioLabel(full, 40);
    expect(label.length).toBe(40);
    expect(label.endsWith('…')).toBe(true);
  });

  // Two rows of one outline differing only in the middle of their values: cut in the middle, they read the same.
  it('tells apart two rows of one outline that differ only in the middle of their values', () => {
    const title = 'An order cannot be placed when the customer is not eligible';
    const giftCard = `${title} [CUSTOMER_ALREADY_HAS_A_GIFT_CARD, the customer already holds a gift card.]`;
    const giftList = `${title} [CUSTOMER_ALREADY_HAS_A_GIFT_LIST, the customer already holds a gift card.]`;

    const [card, list] = distinctScenarioLabels([giftCard, giftList]);

    expect(scenarioLabel(giftCard)).toBe(scenarioLabel(giftList));
    expect(card).not.toBe(list);
    expect(card).toContain('CARD');
    expect(list).toContain('LIST');
    for (const label of [card, list]) {
      expect(label!.startsWith(`${title} [`)).toBe(true);
      expect(label!.endsWith(']')).toBe(true);
      expect(label!.length).toBeLessThanOrEqual(80);
    }
  });

  it('keeps the label of a row no other row reads the same', () => {
    const lone = 'invalid batches are rejected by the generated tsoa validation [{"orderIds": ["order-01", "order-02", "order-03"]}]';

    expect(distinctScenarioLabels([lone, 'a short one'])).toEqual([scenarioLabel(lone), 'a short one']);
  });
});
