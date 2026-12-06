import { describe, expect, it } from 'vitest';
import { createReportAddress } from '../../../../src/report/shell/navigation/report-address';

const { read, write, inLanguage } = createReportAddress();

describe('the address of a report view', () => {
  it('reads a view from the fragment', () => {
    expect(read('', '#tab=explorer&explore=scenario&scenario=board.feature:12&view=replay')).toEqual({
      tab: 'explorer',
      explore: 'scenario',
      scenario: 'board.feature:12',
      view: 'replay',
    });
  });

  it('reads the view of the incomplete scenarios in the explorer', () => {
    expect(read('', '#tab=explorer&explore=incomplete')).toEqual({ tab: 'explorer', explore: 'incomplete' });
  });

  it('reads the problem filtered among the incomplete scenarios, a family or a kind, and drops any other', () => {
    expect(read('', '#tab=explorer&explore=incomplete&problem=outOfCoverage')).toEqual({ tab: 'explorer', explore: 'incomplete', problem: 'outOfCoverage' });
    expect(read('', '#explore=incomplete&problem=classicThen')).toEqual({ explore: 'incomplete', problem: 'classicThen' });
    expect(read('', '#explore=incomplete&problem=nonsense')).toEqual({ explore: 'incomplete' });
  });

  it('writes the problem filtered right after the view of the explorer', () => {
    expect(write({ problem: 'classicThen', explore: 'incomplete', tab: 'explorer' })).toBe('#tab=explorer&explore=incomplete&problem=classicThen');
  });

  it('reads the query too, for an iframe, the fragment winning where both name a key', () => {
    expect(read('?embed=replay&scenario=board.feature:12&lang=fr', '#scenario=list.feature:3')).toEqual({
      embed: 'replay',
      scenario: 'list.feature:3',
      lang: 'fr',
    });
  });

  it('keeps reading the former forms: #event= and ?locale=', () => {
    expect(read('?locale=fr', '#event=StockLevelsChanged')).toEqual({ lang: 'fr', event: 'StockLevelsChanged' });
  });

  it('changes the language of an address, the former one left nowhere and the view kept', () => {
    expect(inLanguage('?locale=en&embed=replay', '#tab=rights&lang=fr', 'en')).toEqual({ search: '?embed=replay', hash: '#tab=rights&lang=en&embed=replay' });
    expect(inLanguage('', '', 'fr')).toEqual({ search: '', hash: '#lang=fr' });
  });

  it('drops an unknown key, an unknown value of a closed list, and an empty value', () => {
    expect(read('', '#tab=nowhere&view=video&colour=red&action=&page=/board')).toEqual({ page: '/board' });
  });

  it('writes the keys in one order, so one view has one address', () => {
    expect(write({ view: 'box', scenario: 'a.feature:3', tab: 'explorer', explore: 'scenario' })).toBe(
      '#tab=explorer&explore=scenario&scenario=a.feature%3A3&view=box',
    );
  });

  it('reads back what it writes, names with spaces and slashes included', () => {
    const address = { tab: 'pages', page: '/tasks/:id', pageView: 'scenarios', action: 'Hide an order from the history' };
    const fragment = write(address);

    expect(read('', fragment)).toEqual(address);
  });

  it("reads the tab of a front's use cases, its sheet open over it", () => {
    expect(read('', '#tab=useCases&action=Sign+in')).toEqual({ tab: 'useCases', action: 'Sign in' });
  });

  it("keeps the family of a front's elements among those it knows", () => {
    expect(read('', '#tab=elements&family=undeclared')).toEqual({ tab: 'elements', family: 'undeclared' });
    expect(read('', '#tab=elements&family=hidden')).toEqual({ tab: 'elements' });
  });

  it('writes nothing for an empty address', () => {
    expect(write({})).toBe('');
  });
});
