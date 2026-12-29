import { describe, expect, it } from 'vitest';
import { namedInAddress } from '../../../../src/workspace/history/branches/run-address';

describe('the branch or the stack an address names', () => {
  it('is the one it is written after', () => {
    expect(namedInAddress('main', ['feat/x', 'main'])).toBe('main');
    expect(namedInAddress('feat-x~79b4cc55', ['feat-x', 'feat/x'])).toBe('feat/x');
  });

  it('is, for an address written before 1.0, the only one it can mean', () => {
    expect(namedInAddress('mysql-kafka', ['mysql', 'mysql + kafka'])).toBe('mysql + kafka');
    expect(namedInAddress('JIRA-12', ['JIRA-12'])).toBe('JIRA-12');
  });

  it('is none when that address could mean two, and the one so named when there is one', () => {
    expect(namedInAddress('feat-x', ['feat/x', 'feat x'])).toBeUndefined();
    expect(namedInAddress('feat-x', ['feat/x', 'feat-x'])).toBe('feat-x');
  });
});
