import type { BuiltBySemanticCucumber, SemanticFamily } from '@semantic-cucumber/system';

/** What a check reads: the targets each verb accepts, told apart by their type. */

export interface ObservedSystem<Delta = unknown> extends BuiltBySemanticCucumber {
  mark(): Promise<unknown> | unknown;
  since(mark: never): Promise<Delta> | Delta;
  name: string;
}

/** A view declared with `Systems`: it carries its family, and need not be an observable. */
export type ViewOfAFamily = BuiltBySemanticCucumber & {
  readonly name: string;
  readonly family: 'database' | 'bus' | 'push' | 'cache' | 'storage' | 'mail';
};

/**
 * A system the library does not read itself, neither what a page shows nor what the browser keeps: a declared view or an
 * observable, both built by the library: an object written by hand would show in the report as a system.
 */
export type ReadByItsCheck = (ObservedSystem | ViewOfAFamily) & {
  readonly readsPresent?: never;
  readonly keptByTheBrowser?: never;
};

/**
 * Refuses what a page shows in passing, a toast: told by the family its type states, since an observable a project
 * writes may state none, or any of them.
 */
export type NotShownByAPage<System> = System extends { readonly semanticFamily: 'shown' } ? never : unknown;

/** Refuses a system of messages, which `.sent` reads. A whole declared view states no semantic family, only its own. */
export type NotSentAsMessages<System> = System extends { readonly semanticFamily: 'message' } | { readonly family: 'mail' | 'bus' | 'push' } ? never : unknown;

/** An observable measured from the mark of the act: never one that reads what is there now. */
export type Measured<Delta> = ObservedSystem<Delta> & { readonly readsPresent?: never; readonly semanticFamily?: 'stored' };

/** An observable that reads what is there now, its mark freezing nothing: a page element, the route. */
export type ReadNow<Delta> = ObservedSystem<Delta> & { readonly readsPresent: true };

/** What the browser holds, apart from what a page shows. */
export type HeldByTheBrowser<Delta> = ReadNow<Delta> & { readonly heldByTheBrowser: true };

/** What the browser keeps under one name, a key or a store: read as it stands, or compared with its mark as a whole. */
export type Kept<Value> = BuiltBySemanticCucumber & { readonly name: string; readonly keptByTheBrowser: true; read(): Promise<Value> };

/** A target whose family the type knows: a check of another family does not compile. */
export type Of<Family extends SemanticFamily, Delta> = ObservedSystem<Delta> & { readonly semanticFamily: Family };

/** A table, a collection or a key pattern: the place, whose facet of this kind of change the verb reads. */
export type Place<Genre extends string, Delta> = BuiltBySemanticCucumber & { readonly name: string; readonly semanticFamily: 'stored' } & {
  readonly [Facet in Genre]: ObservedSystem<Delta>;
};
