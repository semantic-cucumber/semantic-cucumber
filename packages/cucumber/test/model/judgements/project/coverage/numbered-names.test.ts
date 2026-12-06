import { describe, expect, it } from 'vitest';
import { maskedNumbers, nameOfNumbered, nameOfVariants, numberedClasses } from '../../../../../src/model/judgements/project/coverage/numbered-names';

describe('the names that differ by a number', () => {
  it('mask every number, digits of any script and groups of thousands included', () => {
    expect(maskedNumbers('Parcel 9999-0001-0003')).toBe('Parcel #-#-#');
    expect(maskedNumbers('Orders 1 000')).toBe('Orders #');
    expect(maskedNumbers('Orders ٣')).toBe('Orders #');
  });

  it('read as their name with each number they do not share marked as varying', () => {
    expect(nameOfNumbered(['Orders to handle 1', 'Orders to handle 3'])).toBe('Orders to handle ‹…›');
    expect(nameOfNumbered(['Orders to handle1', 'Orders to handle3'])).toBe('Orders to handle‹…›');
    expect(nameOfNumbered(['Parcel 2026-0001-0003', 'Parcel 2026-0002-0001'])).toBe('Parcel 2026-‹…›');
  });

  it('stack, when labels of one place differ, as what they say around the varying part, before and after it', () => {
    expect(nameOfVariants(['Hide o-1001 from my history', 'Hide o-1002 from my history'])).toBe('Hide ‹…› from my history');
    expect(nameOfVariants(['3 items', '12 items'])).toBe('‹…› items');
  });

  it('stack as the first label when the labels share no word', () => {
    expect(nameOfVariants(['Export', 'Import'])).toBe('Export ‹…›');
  });

  describe('classes', () => {
    const link = (name: string, structure = 'nav>a#0') => ({ role: 'link', name, structure });

    it('hold the names of one place under two numbers', () => {
      const classOf = numberedClasses([[link('Orders 1')], [link('Orders 3')]]);
      expect(classOf(link('Orders 1'))).toBeDefined();
      expect(classOf(link('Orders 1'))).toBe(classOf(link('Orders 3')));
    });

    it('hold nothing for a name seen under one number only', () => {
      expect(numberedClasses([[link('Orders 1')], [link('Orders 1')]])(link('Orders 1'))).toBeUndefined();
    });

    it('hold nothing for names one screen shows together', () => {
      expect(numberedClasses([[link('1', 'li>a#0'), link('2', 'li>a#0')], [link('3', 'li>a#0')]])(link('3', 'li>a#0'))).toBeUndefined();
    });
  });
});
