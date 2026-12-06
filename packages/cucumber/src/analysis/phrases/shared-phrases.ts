import type { MessageKey, Translate } from '../../i18n';
import type { DefinitionSite, KnownDefinition } from '../../vocabulary/steps/suite-definitions';

/**
 * A step a semantic phrase and an old definition both match: Cucumber refuses it as ambiguous. The
 * semantic definition is the one to keep, the old body goes into its `.forLegacyScenarios`.
 */
export interface SharedPhraseCollision {
  readonly text: string;
  readonly semantic: DefinitionSite;
  readonly old: readonly DefinitionSite[];
}

/** One collision per semantic definition, illustrated by the first step text that shows it. */
export function sharedPhraseCollisions(texts: readonly string[], definitions: readonly KnownDefinition[]): SharedPhraseCollision[] {
  const bySemantic = new Map<DefinitionSite, SharedPhraseCollision>();
  for (const text of new Set(texts)) {
    const matching = definitions.filter((definition) => definition.matches(text));
    const old = matching.filter((definition) => !definition.semantic).map((definition) => definition.site);
    if (old.length === 0) continue;
    for (const semantic of matching.filter((definition) => definition.semantic)) {
      if (!bySemantic.has(semantic.site)) bySemantic.set(semantic.site, { text, semantic: semantic.site, old });
    }
  }
  return [...bySemantic.values()];
}

export function describeSharedPhraseCollisions(collisions: readonly SharedPhraseCollision[], translate: Translate<MessageKey>): string[] {
  if (collisions.length === 0) return [];
  return [
    translate('sharedPhrase.title', { count: collisions.length }),
    ...collisions.flatMap((collision) => [
      `  ${translate('console.quoted', { text: collision.text })}`,
      `    ${translate('sharedPhrase.semantic', { site: siteOf(collision.semantic) })}`,
      ...collision.old.map((old) => `    ${translate('sharedPhrase.old', { site: siteOf(old) })}`),
    ]),
    translate('sharedPhrase.remedy'),
  ];
}

function siteOf(site: DefinitionSite): string {
  return `${site.file}:${site.line}  ${site.source}`;
}
