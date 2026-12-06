import { describe, expect, it } from 'vitest';
import { missingFromArchive, referencesOf, underLocal } from './archive';

describe('the archive of the history', () => {
  it('reads the branches and tags of a remote, leaving out the rest', () => {
    const listing = ['aaa\tHEAD', 'bbb\trefs/heads/main', 'ccc\trefs/tags/v0.1.0-alpha.1', 'ddd\trefs/pull/3/head', ''].join('\n');
    expect([...referencesOf(listing)]).toEqual([
      ['refs/heads/main', 'bbb'],
      ['refs/tags/v0.1.0-alpha.1', 'ccc'],
    ]);
  });

  it('says each branch or tag the archive lacks, or holds at another commit', () => {
    const source = new Map([
      ['refs/heads/main', '1111111111'],
      ['refs/heads/livraison', '2222222222'],
      ['refs/tags/v0.1.0-alpha.1', '3333333333'],
    ]);
    const archive = new Map([
      ['refs/heads/main', '1111111111'],
      ['refs/heads/livraison', '9999999999'],
      ['refs/heads/extra', '4444444444'],
    ]);
    expect(missingFromArchive(source, archive)).toEqual(['refs/heads/livraison 222222222 is 999999999 in the archive', 'refs/tags/v0.1.0-alpha.1 333333333 is not in the archive']);
  });

  it('files the branches of this machine apart in the archive, where those of origin cannot overwrite them', () => {
    expect([...underLocal(new Map([['refs/heads/feat/158', 'aaa'], ['refs/tags/v0.1.0', 'bbb']]))]).toEqual([['refs/heads/local/feat/158', 'aaa']]);
  });
});
