import { CLI_COMMANDS } from '../../packages/cucumber/src/entry-points/cli/dispatch/cli-commands';
import { EXIT_CODE } from '../../packages/cucumber/src/entry-points/cli/exit-code';
import { frozenSurface, type Surface } from '../public-surface/public-surface';

/** What the 1.x promises no one: the packages of the library read it, and the editor plugins released with it. */
const OUT_OF_THE_PROMISE: ReadonlySet<string> = new Set(['./internal', './lsp-protocol']);

export interface CommandRead {
  readonly forms: readonly { readonly name: string; readonly specification: { readonly flags: readonly string[]; readonly values: readonly string[] } }[];
}

/** Every element the 1.x promises, by the name the table of guards gives it. */
export function promisedElements(surface: Surface = frozenSurface(), commands: readonly CommandRead[] = CLI_COMMANDS, exitCodes: readonly string[] = Object.keys(EXIT_CODE)): string[] {
  return [...exportsOf(surface), ...commands.flatMap(optionsOf), ...exitCodes.map((name) => `exit code ${name}`)];
}

function exportsOf(surface: Surface): string[] {
  return Object.entries(surface).flatMap(([name, subpaths]) =>
    Object.entries(subpaths)
      .filter(([subpath]) => !OUT_OF_THE_PROMISE.has(subpath))
      .flatMap(([subpath, elements]) => elements.map((element) => (subpath === './schema.json' ? `configuration ${element}` : `${name.replace(/^@[^/]+\//, '')}${subpath.slice(1)} ${element}`))),
  );
}

function optionsOf({ forms }: CommandRead): string[] {
  return forms.flatMap(({ name, specification }) => [`command ${name}`, ...[...specification.flags, ...specification.values].map((option) => `command ${name} ${option}`)]);
}
