import { describe, expect, it } from 'vitest';
import { spokenAgo } from '../../../../src/report/ui/text/run-moment';

const now = new Date('2026-11-06T12:00:00Z');
const before = (minutes: number) => new Date(now.getTime() - minutes * 60_000);

describe('how long ago a run was', () => {
  it('is said in the largest unit that fits, up to months', () => {
    expect([before(5), before(3 * 60), before(2 * 24 * 60), before(70 * 24 * 60)].map((at) => spokenAgo(at, now, 'en'))).toEqual(['5 minutes ago', '3 hours ago', '2 days ago', '2 months ago']);
  });

  it('is said in the language of the page', () => {
    expect(spokenAgo(before(2 * 24 * 60), now, 'fr')).toBe('avant-hier');
  });
});
