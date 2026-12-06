declare const __SEMANTIC_CUCUMBER_SYSTEM_RANGE__: string | undefined;

/** The version of @semantic-cucumber/system this package requires, written in by the build; from the sources, any. */
export const REQUIRED_SYSTEM: string = typeof __SEMANTIC_CUCUMBER_SYSTEM_RANGE__ === 'string' ? __SEMANTIC_CUCUMBER_SYSTEM_RANGE__ : '*';

/**
 * Why a run cannot go on with the system it loaded. A release requires its own version exactly; pnpm, and npm with
 * --legacy-peer-deps, install another one on a mere warning. Any other requirement (`*` in the workspace) is
 * left to the package manager.
 */
export function systemVersionProblem(required: string, loaded: string): string | undefined {
  if (!/^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/.test(required) || required === loaded) return undefined;
  return (
    `@semantic-cucumber/cucumber requires @semantic-cucumber/system ${required}, and ${loaded} is installed. ` +
    `Install both at the same version: npm i -D @semantic-cucumber/system@${required}.`
  );
}
