import { describe, expect, it } from 'vitest';
import { ReviewDrafts, type DraftShelf, type ReviewDraft } from '../../common/src/review-drafts';

function shelf(): DraftShelf & { readonly kept: Map<string, ReviewDraft> } {
  const kept = new Map<string, ReviewDraft>();
  return {
    kept,
    get: async (sku) => kept.get(sku),
    put: async (draft) => void kept.set(draft.sku, draft),
    delete: async (sku) => void kept.delete(sku),
  };
}

describe('the review a customer started and has not posted', () => {
  it('is an empty comment for a product nobody started reviewing', async () => {
    await expect(new ReviewDrafts(shelf()).commentFor('desk-lamp')).resolves.toBe('');
  });

  it('keeps the comment as it is written, product by product', async () => {
    const drafts = new ReviewDrafts(shelf());

    await drafts.keep('desk-lamp', 'The light is warm');
    await drafts.keep('oak-chair', 'Solid');

    await expect(drafts.commentFor('desk-lamp')).resolves.toBe('The light is warm');
  });

  it('keeps nothing once the comment is erased', async () => {
    const kept = shelf();
    const drafts = new ReviewDrafts(kept);

    await drafts.keep('desk-lamp', 'The light is warm');
    await drafts.keep('desk-lamp', '   ');

    expect(kept.kept.has('desk-lamp')).toBe(false);
  });

  it('is forgotten once the review is posted', async () => {
    const drafts = new ReviewDrafts(shelf());

    await drafts.keep('desk-lamp', 'The light is warm');
    await drafts.discard('desk-lamp');

    await expect(drafts.commentFor('desk-lamp')).resolves.toBe('');
  });
});
