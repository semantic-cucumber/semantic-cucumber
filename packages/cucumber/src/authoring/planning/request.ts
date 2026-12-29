import type { PageAccess } from '../../vocabulary/outcome-kind';
import type { RefusalRole } from '../../vocabulary/page-access';
/** The actor natures a generated actor may take, as `Actors.<Kind>`. */
export const ACTOR_KINDS = ['Human', 'Anonymous', 'Service', 'Consumer', 'Cron', 'Webhook', 'System'] as const;
export type ActorKind = (typeof ACTOR_KINDS)[number];

/** The natures of a front are those of a person: its screens are used by nobody else. */
const FRONT_ACTOR_KINDS: readonly ActorKind[] = ['Human', 'Anonymous'];

export function actorKindsOf(infra: InfraKind): readonly ActorKind[] {
  return infra === 'front' ? FRONT_ACTOR_KINDS : ACTOR_KINDS;
}

/** The natures a class of the project extends: `Actors.Anonymous` cannot be extended, it is declared as is. */
export type ClassActorKind = Exclude<ActorKind, 'Anonymous'>;

/** The families a system of operations may extend. */
export const OPERATION_FAMILIES = ['ExternalApi', 'Mailbox'] as const;
export type OperationFamily = (typeof OPERATION_FAMILIES)[number];

/** What a suite tests, which decides its infra: `back({ baseUrl })` or `front({ baseUrl })`. */
export const INFRA_KINDS = ['back', 'front'] as const;
export type InfraKind = (typeof INFRA_KINDS)[number];

export const DATABASE_STORES = ['sql', 'mongo'] as const;
export type DatabaseStore = (typeof DATABASE_STORES)[number];

export const SQL_ENGINES = ['mysql', 'postgres'] as const;
export type SqlEngine = (typeof SQL_ENGINES)[number];

export interface InitDatabase {
  readonly store: DatabaseStore;
  /** The database, named after the project until edited. */
  readonly name: string;
  readonly engine?: SqlEngine;
  /** The named instance of a database beside the default one. */
  readonly instance?: string;
}

/** How to start `init.ts` when the project has none yet: what `init` asks, `generate` only the first two. */
export interface InitSetup {
  readonly infra: InfraKind;
  readonly baseUrl: string;
  /** Back only: the databases the service writes. */
  readonly databases?: readonly InitDatabase[];
  /** Back only: the event buses. */
  readonly kafka?: boolean;
  readonly rabbitmq?: boolean;
  /** Back only: a cache. */
  readonly redis?: boolean;
  /** HTTP partners simulated by a mock server, or (front only) by the browser's interception. */
  readonly api?: 'mock' | 'interception';
}

/** What `generate` declares alone, a use case apart. */
export const GENERATOR_KINDS = ['actor', 'system', 'table', 'page'] as const;
export type GeneratorKind = (typeof GENERATOR_KINDS)[number];

export interface ActorRequest {
  readonly kind: 'actor';
  /** The name the sentences give the actor: `customer`, `merchandiser`. */
  readonly name: string;
  readonly actorKind: ActorKind;
  /** What the suite tests, which decides the entry its actors come from. */
  readonly infra: InfraKind;
}

export interface SystemRequest {
  readonly kind: 'system';
  readonly name: string;
  readonly family: OperationFamily;
  /** A subclass with behaviour of its own (`.with`), rather than `create`. */
  readonly withBehaviour: boolean;
  /** The domain it projects onto (`domains/<domain>/views/`), or none: a transverse system. */
  readonly domain?: string;
}

export interface TableRequest {
  readonly kind: 'table';
  readonly table: string;
  /** The database view holding the table: `orders` → `orders.db.ts`, system `db:orders`. */
  readonly view: string;
  readonly domain?: string;
  /** The store of a view created by this request: SQL unless said otherwise. */
  readonly store?: DatabaseStore;
}

/** A database view with no table yet: what `init` lays out, `generate table` fills. */
export interface DatabaseViewRequest {
  readonly kind: 'view';
  readonly view: string;
  readonly store: DatabaseStore;
  readonly domain?: string;
  /** The database instance the view reads, when it is not the default one. */
  readonly database?: string;
}

/** What a page declares, as `PageAccessDefinition`: who may see its content, or the refusal it shows. */
export type PageShown = { readonly access: PageAccess; readonly role?: never } | { readonly role: RefusalRole; readonly access?: never };

/** Where a generated page is shown, as its author gives it: the CSS selector of an element, or the whole screen. */
export type PageScopeWritten = { readonly css: string; readonly wholeScreen?: never } | { readonly wholeScreen: true; readonly css?: never };

export type PageRequest = {
  readonly kind: 'page';
  readonly name: string;
  readonly route: string;
  readonly scope: PageScopeWritten;
} & PageShown;

export type GenerationRequest = (ActorRequest | SystemRequest | TableRequest | DatabaseViewRequest | PageRequest) & {
  /** Present when the project has no `init.ts`: the generation starts it. */
  readonly init?: InitSetup;
};

/** What the command line gave: every field may be missing, to be asked for or refused. */
export interface PartialRequest {
  readonly kind: GeneratorKind;
  readonly name?: string;
  readonly family?: string;
  readonly withBehaviour?: boolean;
  readonly domain?: string;
  readonly view?: string;
  readonly route?: string;
  /** The CSS selector of the element a page is shown in. */
  readonly scope?: string;
  readonly wholeScreen?: boolean;
  readonly access?: string;
  readonly infra?: string;
  readonly baseUrl?: string;
  readonly store?: string;
  readonly actorKind?: string;
  readonly role?: string;
}
