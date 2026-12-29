import { describe, expect, it } from 'vitest';
import { pagesNoticesOf, type PagesNotice, type RepositoryPages } from '../../../../src/workspace/sharing/publication/pages-outcome';

describe('what a person who published is told of the pages', () => {
  it.each<[string, RepositoryPages, PagesNotice[]]>([
    ['what they show, the first time', { outcome: 'first-published', left: false, served: true }, ['warning']],
    ['that nothing puts them online, the first time too', { outcome: 'first-published', left: false, served: false }, ['warning', 'unserved']],
    ['nothing once it was said', { outcome: 'published', left: false, served: false }, []],
    ['how to choose, while nobody did', { outcome: 'undecided', left: false, served: false }, ['undecided']],
    ['that the refusal is kept, when it is given', { outcome: 'first-declined', left: false, served: false }, ['declined']],
    ['that older pages stay online, each time', { outcome: 'declined', left: true, served: true }, ['left']],
  ])('is %s', (_, pages, notices) => {
    expect(pagesNoticesOf(pages)).toEqual(notices);
  });
});
