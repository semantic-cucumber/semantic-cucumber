import { NO_DOMAIN } from '../../../../analysis/sources/feature-domains';
import { domainsWithoutUseCase, type DomainWithoutUseCase } from './domains-without-use-case';
import type { CheckResult } from '../../../check';
import { isRequest } from '../../../facts/run/raw-requests';
import type { HttpAccess } from '../../../../vocabulary/outcome-kind';
import { isReadAction } from '../cases/case-applicability';

type UseCaseDeclaration = CheckResult['actions'][number];

/** What the analysis declares of the use cases the report lists, by the description a scenario plays. */
export class UseCaseIndex {
  /** The use cases a scenario plays, and every one declared: requested, triggered by a message, or of the screen. */
  readonly names: readonly string[];
  /** The access each use case declares, for a scenario told the case it tests. */
  readonly accessByName: ReadonlyMap<string, HttpAccess>;
  private readonly constantOfName: ReadonlyMap<string, string>;
  private readonly domainOfName: ReadonlyMap<string, string>;
  private readonly readNames: ReadonlySet<string>;
  private readonly messageTriggered: ReadonlySet<string>;
  private readonly neverRequested: ReadonlySet<string>;
  /** The use cases of the screen, by name, with the access of their `ui` entry. */
  private readonly screenAccess: ReadonlyMap<string, HttpAccess | undefined>;
  private readonly screenPages: ReadonlyMap<string, readonly string[]>;
  private readonly routesOfName: ReadonlyMap<string, UseCaseDeclaration['routes']>;

  constructor(
    readonly declared: readonly UseCaseDeclaration[],
    played: readonly string[],
    domainFolders: readonly string[],
  ) {
    this.constantOfName = new Map(declared.map((action) => [action.description, action.name]));
    // A use case keeps the folder of semantics/domains/ only when features/ has it too: no domain without scenarios.
    this.domainOfName = new Map(
      declared.flatMap((a) => (a.domain === undefined || !domainFolders.includes(a.domain) ? [] : [[a.description, a.domain] as const])),
    );
    this.accessByName = new Map(declared.flatMap((action) => (action.access === undefined ? [] : [[action.description, action.access] as const])));
    this.readNames = new Set(declared.filter((action) => isReadAction(action.routes)).map((action) => action.description));
    this.messageTriggered = new Set(declared.filter((action) => action.message !== undefined).map((action) => action.description));
    // A use case of the screen is played by gestures, never requested: its own cases are not judged by status codes.
    this.neverRequested = new Set(
      declared.filter((action) => action.ui !== undefined || (action.message !== undefined && action.routes.length === 0)).map((action) => action.description),
    );
    this.routesOfName = new Map(declared.map((action) => [action.description, incomingRoutesOf(action)]));
    this.screenAccess = new Map(declared.flatMap((action) => (action.ui === undefined ? [] : [[action.description, action.ui.access] as const])));
    this.screenPages = new Map(declared.flatMap((action) => (action.ui === undefined ? [] : [[action.description, action.ui.pages] as const])));
    // A requested use case counts from its declaration, as the others: the matrix needs a scenario that plays it, the total does not.
    const requested = declared.filter((action) => action.ui === undefined && incomingRoutesOf(action).length > 0).map((action) => action.description);
    this.names = [...new Set([...played, ...requested, ...this.messageTriggered, ...this.screenAccess.keys()])].sort();
  }

  constantOf(name: string): string | null {
    return this.constantOfName.get(name) ?? null;
  }

  domainOf(name: string): string {
    return this.domainOfName.get(name) ?? NO_DOMAIN;
  }

  domainsWithoutUseCase(domains: readonly string[], scenarios: Parameters<typeof domainsWithoutUseCase>[2]): DomainWithoutUseCase[] {
    return domainsWithoutUseCase(domains, this.names.map((name) => ({ name, constant: this.constantOf(name), domain: this.domainOf(name) })), scenarios);
  }

  accessOf(name: string): HttpAccess | undefined {
    return this.accessByName.get(name);
  }

  isRead(name: string): boolean {
    return this.readNames.has(name);
  }

  isOfTheScreen(name: string): boolean {
    return this.screenAccess.has(name);
  }

  screenAccessOf(name: string): HttpAccess | undefined {
    return this.screenAccess.get(name);
  }

  screenPagesOf(name: string): readonly string[] | undefined {
    return this.screenPages.get(name);
  }

  isTriggeredByAMessage(name: string): boolean {
    return this.messageTriggered.has(name);
  }

  /** Only a message triggers it: it has no request to judge, even played by a scenario with an actor. */
  isNeverRequested(name: string): boolean {
    return this.neverRequested.has(name);
  }

  /** A request a scenario sends that no use case names. */
  isRawRequest(name: string): boolean {
    return !this.constantOfName.has(name) && isRequest(name);
  }

  routesOf(name: string): UseCaseDeclaration['routes'] {
    return this.routesOfName.get(name) ?? [];
  }

  /** The access of one of its triggers, the use case's own when it has none or names none. */
  triggerAccessOf(name: string, trigger: string | undefined): HttpAccess | undefined {
    const declared = this.declared.find((action) => action.description === name)?.triggers?.find((candidate) => candidate.name === trigger);
    return declared?.access ?? this.accessOf(name);
  }

  triggersOf(name: string): string[] {
    return (this.declared.find((action) => action.description === name)?.triggers ?? []).map((trigger) => trigger.name);
  }

  triggerRoutesOf(name: string, trigger: string): string[] {
    return (this.declared.find((action) => action.description === name)?.triggers ?? [])
      .filter((declared) => declared.name === trigger)
      .flatMap((declared) => declared.routes.map((route) => `${route.method} ${route.path}`));
  }
}

/** Its own routes and those of its triggers, once each. */
export function incomingRoutesOf(action: UseCaseDeclaration): UseCaseDeclaration['routes'] {
  const declared = [...action.routes, ...(action.triggers ?? []).flatMap((trigger) => trigger.routes)];
  return [...new Map(declared.map((route) => [`${route.method} ${route.path}`, route])).values()];
}
