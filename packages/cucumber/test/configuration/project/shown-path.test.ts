import { describe, expect, it } from 'vitest';
import { pathFromHome, shownPath } from '../../../src/configuration/project/shown-path';

describe('a path in the console', () => {
  it('reads from the current directory when the file lies under it', () => {
    expect(shownPath('/repo/apps/orders/reports/model.json', '/repo/apps/orders')).toBe('reports/model.json');
  });

  it('stays absolute when the file lies elsewhere, rather than climbing up', () => {
    expect(shownPath('/private/tmp/orders-report.html', '/repo/apps/orders')).toBe('/private/tmp/orders-report.html');
  });
});

describe('a path a written page shows', () => {
  it('names the home folder ~: a page passed around carries no account name of the machine', () => {
    expect(pathFromHome('/Users/someone/Library/Application Support/semantic-cucumber/config.json', '/Users/someone')).toBe('~/Library/Application Support/semantic-cucumber/config.json');
  });

  it('leaves a path outside the home folder as it is', () => {
    expect(pathFromHome('/etc/semantic-cucumber/config.json', '/Users/someone')).toBe('/etc/semantic-cucumber/config.json');
  });
});
