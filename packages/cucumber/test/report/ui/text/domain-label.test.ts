import { describe, expect, it } from 'vitest';
import { NO_DOMAIN } from '../../../../src/analysis/sources/feature-domains';
import { domainText } from '../../../../src/report/ui/text/domain-label';

describe('a domain as the reader reads it', () => {
  it("says what belongs to no domain by the catalog's name for it, and any other domain by its label", () => {
    const readable = (domain: string) => domain.toUpperCase();

    expect([domainText(NO_DOMAIN, readable), domainText('ordering', readable)]).toEqual([{ key: 'events.noDomain' }, 'ORDERING']);
  });
});
