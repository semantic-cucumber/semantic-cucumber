export const CUCUMBER_MODULE = '@cucumber/cucumber';

export const SEMANTIC_CUCUMBER_MODULE = '@semantic-cucumber/cucumber';

/** The entry of a front: its actors, and nothing a back reads. */
export const SEMANTIC_CUCUMBER_FRONT_MODULE = '@semantic-cucumber/cucumber/front';

/** The modules `Actors` is imported from: a back's, then a front's. */
export const ACTORS_MODULES = [SEMANTIC_CUCUMBER_MODULE, SEMANTIC_CUCUMBER_FRONT_MODULE] as const;

/** What both modules export, each its own. */
export const ACTORS_NAMES: readonly string[] = ['Actors', 'HumanActor'];

export function isActorsModule(specifier: string): specifier is (typeof ACTORS_MODULES)[number] {
  return (ACTORS_MODULES as readonly string[]).includes(specifier);
}

export function actorsModuleOf(shape: 'front' | 'back' | undefined): (typeof ACTORS_MODULES)[number] {
  return shape === 'front' ? SEMANTIC_CUCUMBER_FRONT_MODULE : SEMANTIC_CUCUMBER_MODULE;
}

export const SEMANTIC_SYSTEM_MODULE = '@semantic-cucumber/system';

export interface RewriteResult {
  readonly content: string;
  readonly occurrences: number;
}

/**
 * Only the positions a specifier can take (after `from` or `import`, inside `import(…)` or `require(…)`), so the same
 * text in a comment or a data string is untouched. A subpath like `@cucumber/cucumber/api` is not rewritten either: the
 * facade does not re-export it, and leaving it keeps the project working.
 */
export function rewriteModuleSpecifier(
  content: string,
  from: string,
  to: string,
): RewriteResult {
  let occurrences = 0;

  const rewritten = content.replace(specifierPattern(from), (_match, prefix: string, quote: string) => {
    occurrences += 1;
    return `${prefix}${quote}${to}${quote}`;
  });

  return { content: rewritten, occurrences };
}

export function referencesModule(content: string, specifier: string): boolean {
  return specifierPattern(specifier).test(content);
}

function specifierPattern(specifier: string): RegExp {
  const escaped = specifier.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const positions = [
    'from\\s*', //            import … from '…'  ·  export … from '…'
    'import\\s+', //          import '…'
    'import\\s*\\(\\s*', //   import('…')
    'require\\s*\\(\\s*', //  require('…')
  ].join('|');

  return new RegExp(`(\\b(?:${positions}))(['"])${escaped}\\2`, 'g');
}
