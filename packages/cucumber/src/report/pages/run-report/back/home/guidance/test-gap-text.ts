import type { TestGapReason } from '../../../../../../model/judgements/project/migration/test-gap-reasons';
import { catalogText, type CatalogText } from '../../../../../../support/view-text';

export function testGapText({ kind, count }: TestGapReason): CatalogText {
  return catalogText(`testGap.${kind}`, { count });
}
