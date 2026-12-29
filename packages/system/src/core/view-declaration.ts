import { registerView, type ViewSettings } from './declared-views';
import { BUILT_BY_SEMANTIC_CUCUMBER } from './built-by-library';

const DECLARED: unique symbol = Symbol('declared by Systems.<Family>.with');

/** Only the class `with` builds holds it: a view cannot reach its base constructor any other way. */
export type DeclarationSeal = typeof DECLARED;

/**
 * The class `with` returns: the view's base, carrying what it declared. Extend it, then instantiate it by `create()`:
 * its constructor asks for a seal no project holds, so `new` does not compile.
 */
export type DeclaredView<V, Declared> = {
  new (seal: DeclarationSeal): V & Declared;
  /** Instantiates the declared system, which `new` cannot do. */
  create<C>(this: new (seal: DeclarationSeal) => C): C;
};

function createWithTheSeal<C>(this: new (seal: DeclarationSeal) => C): C {
  return new this(DECLARED);
}

// The static create(declaration) the class inherits from its family is shadowed here, and only by this property.
export function creatableOnlyByDeclaration<View>(declared: new (seal: DeclarationSeal) => View): { new (seal: DeclarationSeal): View; create: typeof createWithTheSeal } {
  return Object.assign(declared, { create: createWithTheSeal });
}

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
  if (declaration !== undefined && seal !== DECLARED) throw builtByNew(view.constructor.name);
  if (seal !== DECLARED || declaration === undefined) throw undeclared(view.constructor.name, family);
  Object.defineProperty(view, BUILT_BY_SEMANTIC_CUCUMBER, { value: true });
  registerView(view, declaration, declaration.name);
}

function builtByNew(viewClass: string): Error {
  return new Error(`"${viewClass}" is declared, and is instantiated by \`${viewClass}.create()\`, never by \`new\`.`);
}

function undeclared(viewClass: string, family: string): Error {
  return new Error(
    `"${viewClass}" is not declared: write \`class ${viewClass} extends Systems.${family}.with({ name, … })\`, ` +
      `or \`Systems.${family}.create({ name, … })\` for a view without behaviour.`,
  );
}
