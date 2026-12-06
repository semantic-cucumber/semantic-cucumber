import { isFrontCorpus, type FacetPage } from './front-facet';

// Right after init a front declares front() and no page yet: by its pages alone it passed for a back, told to declare
// the HTTP routes it serves.
export function buildsAFront(pages: readonly FacetPage[], infraShape: 'front' | 'back' | undefined): boolean {
  return isFrontCorpus(pages) || infraShape === 'front';
}
