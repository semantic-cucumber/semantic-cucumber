import { describe, expect, it } from 'vitest';
import { keepsProgress, startingValues } from './guide-values';
import type { Places } from './places';

const places: Places = {
  lib: '/work/lib',
  publicRepository: '/tmp/rehearsal/public',
  publicExtension: '/tmp/rehearsal/extension',
  extension: '/work/extension',
  site: '/work/site',
  website: '/work/website',
  tutorials: '/work/tutorials',
};

describe('the values a guide starts with', () => {
  it('takes the version asked on the command line over the one a stopped release saved', () => {
    expect(startingValues({ mode: 'release', places, saved: { version: '0.1.0', authorName: 'Ada' }, askedVersion: '0.1.1' })).toMatchObject({ version: '0.1.1', authorName: 'Ada' });
  });

  it('resumes a release with the version and the answers it saved, 0.1.0 when nothing says otherwise', () => {
    expect(startingValues({ mode: 'release', places, saved: { version: '0.2.0' } }).version).toBe('0.2.0');
    expect(startingValues({ mode: 'release', places, saved: {} }).version).toBe('0.1.0');
  });

  it('names the working repositories and the folders the public copies are built in', () => {
    expect(startingValues({ mode: 'release', places, saved: {} })).toMatchObject({ lib: '/work/lib', extension: '/work/extension', site: '/work/site', publicExtension: '/tmp/rehearsal/extension', website: '/work/website' });
  });

  it('gives a rehearsal an author of its own and tutorials beside its public repository', () => {
    expect(startingValues({ mode: 'rehearsal', places, saved: {} })).toMatchObject({ authorName: 'Rehearsal', authorEmail: 'rehearsal@example.invalid', tutorials: '/tmp/rehearsal/tutorials' });
  });
});

describe('the progress of a guide', () => {
  it('is kept by a release only: a rehearsal and a tour play every step each time', () => {
    expect((['release', 'rehearsal', 'tour'] as const).map(keepsProgress)).toEqual([true, false, false]);
  });
});
