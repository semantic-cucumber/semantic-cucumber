import { closestAmong } from '../../../../support/closest-word';

/** A key of `domainTags` that is no domain: the tags it claims stay with none, and their routes outside every domain. */
export interface UnknownDomainTagKey {
  readonly key: string;
  readonly tags: readonly string[];
  readonly closest?: string;
}

export function unknownDomainTagKeys(declared: Readonly<Record<string, readonly string[]>>, domains: readonly string[]): UnknownDomainTagKey[] {
  return Object.entries(declared)
    .filter(([key]) => !domains.includes(key))
    .map(([key, tags]) => {
      const closest = closestAmong(key, domains);
      return closest === undefined ? { key, tags } : { key, tags, closest };
    });
}
