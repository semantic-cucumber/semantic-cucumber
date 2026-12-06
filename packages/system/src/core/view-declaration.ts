import { registerView, type ViewSettings } from './declared-views';

const DECLARED: unique symbol = Symbol('declared by Systems.<Family>.with');

/** Only the class `with` builds holds it: a view cannot reach its base constructor any other way. */
export type DeclarationSeal = typeof DECLARED;

/** What every family's declaration carries besides its own parts. */
export type ViewDeclaration = ViewSettings & { readonly name: string };

/** @internal — passed by the class `Systems.<Family>.with` builds, never by a project. */
export function declarationSeal(): DeclarationSeal {
  return DECLARED;
}

/**
 * Called by the constructor of every family: refuses a view that skipped `with`, then registers it.
 *
 * TypeScript already refuses the field form, but a runner that does not type-check (tsx) would otherwise
 * fail later on an undefined name, far from the cause.
 */
export function declareView(view: object, seal: unknown, family: string, declaration: ViewDeclaration | undefined): void {
  if (seal !== DECLARED || declaration === undefined) throw undeclared(view.constructor.name, family);
  registerView(view, declaration, declaration.name);
}

function undeclared(viewClass: string, family: string): Error {
  return new Error(
    `"${viewClass}" is not declared: write \`class ${viewClass} extends Systems.${family}.with({ name, … })\`, ` +
      `or \`Systems.${family}.create({ name, … })\` for a view without behaviour.`,
  );
}
