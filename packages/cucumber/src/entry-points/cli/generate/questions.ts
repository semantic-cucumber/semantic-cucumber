import { PAGE_ACCESSES, type PageAccess } from '../../../vocabulary/outcome-kind';
import { pageRouteMiswritten } from '../../../vocabulary/route-pattern';
import { scopeSelectorRefusal } from '../../../vocabulary/page-scope';
import type { MessageKey, Translate } from '../../../i18n';
import type { SemanticsLayout } from '../../../authoring/templates/layout';
import { kebabCase } from '../../../authoring/planning/naming';
import { infraOfSuite } from '../../../authoring/planning/suite-infra';
import { exploreInTerminal, type Exploration } from './explorers/terminal-explorer';
import type { RouteChoice } from './use-case/route-tree';
import { browseRoutesInTerminal } from './use-case/terminal-route-columns';
import { defaultBaseUrl } from '../../../authoring/templates/templates';
import {
  actorKindsOf,
  DATABASE_STORES,
  INFRA_KINDS,
  OPERATION_FAMILIES,
  type ActorKind,
  type GenerationRequest,
  type InfraKind,
  type InitSetup,
  type OperationFamily,
  type PageScopeWritten,
  type PageShown,
  type PartialRequest,
} from '../../../authoring/planning/request';
import { REFUSAL_PAGES, type RefusalRole } from '../../../vocabulary/page-access';

export interface Choice<T extends string> {
  readonly value: T;
  readonly name: string;
  readonly description?: string;
  /** In a list to tick: ticked when the list opens. */
  readonly checked?: boolean;
  /** The heading it is listed under: the choices of one group follow each other. */
  readonly group?: string;
}

/** Why an answer is refused, said under the question, which stays asked; none when it is accepted. */
export type Refusal<T> = (answer: T) => string | undefined;

export interface InputOptions {
  /** The default written in the field, to edit, rather than shown beside it. */
  readonly editable?: boolean;
  readonly validate?: Refusal<string>;
}

/** The questions a terminal can ask. Injected, so completing a request is tested without one. */
export interface Prompter {
  select<T extends string>(message: string, choices: readonly Choice<T>[], defaultValue?: T): Promise<T>;
  /** A route among the project's, browsed by its segments in columns; none when the person would rather type one. */
  route(message: string, routes: readonly RouteChoice[], labels: { readonly hint: string; readonly typed: string }): Promise<string | undefined>;
  /** Several among the choices: a checkbox list. */
  choose<T extends string>(message: string, choices: readonly Choice<T>[], options?: { readonly validate?: Refusal<readonly T[]> }): Promise<T[]>;
  input(message: string, defaultValue?: string, options?: InputOptions): Promise<string>;
  confirm(message: string, defaultValue: boolean): Promise<boolean>;
  /** Files read one at a time, the list beside the content, before they are written. */
  browse(exploration: Exploration): Promise<void>;
}

/** A required value neither given nor askable: outside a terminal, a question would wait forever. */
export class MissingArgumentError extends Error {
  constructor(readonly argument: string) {
    super(`Missing ${argument}.`);
  }
}

/** `@inquirer/prompts` absent: a dependency of the package, missing only from an incomplete install. */
export class MenusUnavailableError extends Error {
  constructor() {
    super('@inquirer/prompts is not installed.');
  }
}

/** Neither of two options that each answer the question: a page says who may see it, or the refusal it shows. */
export class MissingOneOfError extends Error {
  constructor(
    readonly first: string,
    readonly second: string,
  ) {
    super(`Missing ${first} or ${second}.`);
  }
}

/** Two options that say the same thing two ways: a page a refusal lands on takes no access. */
export class ExclusiveArgumentsError extends Error {
  constructor(
    readonly first: string,
    readonly second: string,
  ) {
    super(`${first} and ${second} cannot be given together.`);
  }
}

export class InvalidArgumentError extends Error {
  constructor(
    readonly argument: string,
    readonly value: string,
    readonly allowed: readonly string[],
  ) {
    super(`${argument} "${value}" is not one of ${allowed.join(', ')}.`);
  }
}

/** A route of a page not written from its first `/`, the run refusing such a page: with the route to write, when there is one. */
export class PageRouteError extends Error {
  constructor(
    readonly route: string,
    readonly corrected: string | undefined,
    readonly declaresAQuery = false,
  ) {
    super(declaresAQuery ? `--route "${route}" declares a query.` : `--route "${route}" is not written from its first /.`);
  }
}

/** A scope of a page whose selector uses a syntax the browser does not understand, the run refusing such a page. */
export class PageScopeError extends Error {
  constructor(
    readonly selector: string,
    readonly syntax: string,
  ) {
    super(`--scope "${selector}" uses ${syntax}, which the browser does not understand.`);
  }
}

const NO_DOMAIN = '\u0000none';
const NEW_ENTRY = '\u0000new';

/**
 * Turns what the command line gave into a complete request: a missing value is asked when a
 * prompter is there, refused by name otherwise. Optional values default without a terminal.
 */
export async function completeRequest(
  partial: PartialRequest,
  layout: SemanticsLayout,
  translate: Translate<MessageKey>,
  prompter?: Prompter,
): Promise<GenerationRequest> {
  const ask = new Questions(translate, prompter);
  const declaration = await completeDeclaration(partial, layout, ask, translate);
  if (layout.initFile !== undefined) return declaration;
  return { ...declaration, init: await ask.initSetup(declaration.kind === 'actor' ? { ...partial, infra: declaration.infra } : partial) };
}

async function completeDeclaration(
  partial: PartialRequest,
  layout: SemanticsLayout,
  ask: Questions,
  translate: Translate<MessageKey>,
): Promise<GenerationRequest> {
  switch (partial.kind) {
    case 'actor': {
      const name = await ask.text(partial.name, '<name>', translate('generate.ask.actorName'));
      const question = layout.initFile === undefined ? 'generate.ask.infra' : 'generate.ask.infraUnread';
      const infra = infraOfSuite(layout) ?? (await ask.infra(partial.infra, question));
      return { kind: 'actor', name, actorKind: await ask.actorKind(partial.actorKind, actorKindsOf(infra)), infra };
    }
    case 'system': {
      const name = await ask.text(partial.name, '<name>', translate('generate.ask.systemName'));
      const family = await ask.family(partial.family);
      const withBehaviour = partial.withBehaviour ?? (await ask.yesNo(translate('generate.ask.withBehaviour'), false));
      const domain = partial.domain ?? (await ask.domain(layout));
      return { kind: 'system', name, family, withBehaviour, ...(domain === undefined ? {} : { domain }) };
    }
    case 'table': {
      const table = await ask.text(partial.name, '<table>', translate('generate.ask.tableName'));
      const view = partial.view ?? (await ask.view(layout));
      const known = layout.databaseViews.find((candidate) => candidate.name === kebabCase(view));
      const domain = partial.domain ?? known?.domain ?? (known === undefined ? await ask.domain(layout) : undefined);
      return {
        kind: 'table',
        table,
        view,
        ...(domain === undefined ? {} : { domain }),
        ...(partial.store === undefined ? {} : { store: oneOf('--store', partial.store, DATABASE_STORES) }),
      };
    }
    case 'page': {
      const name = await ask.text(partial.name, '<name>', translate('generate.ask.pageName'));
      const route = await ask.text(partial.route, '--route', translate('generate.ask.route'), `/${kebabCase(name)}`);
      const miswritten = pageRouteMiswritten(route);
      if (miswritten !== undefined) throw new PageRouteError(route, miswritten.corrected, miswritten.declaresAQuery === true);
      const scope = await ask.pageScope(partial.scope, partial.wholeScreen === true, name);
      return { kind: 'page', name, route, scope, ...(await ask.pageShown(partial.access, partial.role, name)) };
    }
  }
}

class Questions {
  constructor(
    private readonly translate: Translate<MessageKey>,
    private readonly prompter: Prompter | undefined,
  ) {}

  async actorKind(given: string | undefined, kinds: readonly ActorKind[]): Promise<ActorKind> {
    if (given !== undefined) return oneOf('--kind', given, kinds);
    if (this.prompter === undefined) throw new MissingArgumentError('--kind');
    return askActorKind(this.prompter, this.translate, kinds);
  }

  async text(given: string | undefined, argument: string, message: string, defaultValue?: string): Promise<string> {
    if (given !== undefined && given.trim() !== '') return given.trim();
    if (this.prompter === undefined) throw new MissingArgumentError(argument);
    return (await this.prompter.input(message, defaultValue)).trim();
  }

  async yesNo(message: string, defaultValue: boolean): Promise<boolean> {
    return this.prompter === undefined ? defaultValue : this.prompter.confirm(message, defaultValue);
  }

  infra(given: string | undefined, question: InfraQuestion): Promise<InfraKind> {
    return askInfraKind(given, this.translate, this.prompter, question);
  }

  initSetup(partial: PartialRequest): Promise<InitSetup> {
    return askInitSetup(partial, this.translate, this.prompter);
  }

  async family(given: string | undefined): Promise<OperationFamily> {
    if (given !== undefined) return oneOf('--family', given, OPERATION_FAMILIES);
    if (this.prompter === undefined) return 'ExternalApi';
    return this.prompter.select(
      this.translate('generate.ask.family'),
      OPERATION_FAMILIES.map((family) => ({
        value: family,
        name: family,
        description: this.translate(`generate.family.${family}` as MessageKey),
      })),
    );
  }

  // Who may see a page is the author's to say: no default would be right for every page. A refused page has no access.
  async pageShown(access: string | undefined, role: string | undefined, page: string): Promise<PageShown> {
    if (access !== undefined && role !== undefined) throw new ExclusiveArgumentsError('--access', '--role');
    if (role !== undefined) return { role: refusalRoleOf(oneOf('--role', role, REFUSAL_PAGES.map((refusal) => refusal.name))) };
    if (access !== undefined) return { access: oneOf('--access', access, PAGE_ACCESSES) };
    if (this.prompter === undefined) throw new MissingOneOfError('--access', '--role');
    return askPageShown(this.prompter, this.translate, page);
  }

  // No container is right for every front: guessed, a wrong one would compile and nothing would show it.
  async pageScope(selector: string | undefined, wholeScreen: boolean, page: string): Promise<PageScopeWritten> {
    if (selector !== undefined && wholeScreen) throw new ExclusiveArgumentsError('--scope', '--whole-screen');
    if (wholeScreen) return { wholeScreen: true };
    if (selector !== undefined && selector.trim() !== '') return checkedScope(selector.trim());
    if (this.prompter === undefined) throw new MissingOneOfError('--scope', '--whole-screen');
    return askPageScope(this.prompter, this.translate, this.translate('generate.ask.pageScope', { page }));
  }

  /** The domain to project onto, among those the project has, a new one, or none (transverse). */
  async domain(layout: SemanticsLayout): Promise<string | undefined> {
    if (this.prompter === undefined) return undefined;
    const chosen = await this.prompter.select(this.translate('generate.ask.domain'), [
      { value: NO_DOMAIN, name: this.translate('generate.choice.noDomain') },
      ...layout.domains.map((domain) => ({ value: domain, name: domain })),
      { value: NEW_ENTRY, name: this.translate('generate.choice.newDomain') },
    ]);
    if (chosen === NO_DOMAIN) return undefined;
    if (chosen === NEW_ENTRY) return (await this.prompter.input(this.translate('generate.ask.newDomain'))).trim();
    return chosen;
  }

  /** The database view to add the table to, among those the project has, or a new one. */
  async view(layout: SemanticsLayout): Promise<string> {
    if (this.prompter === undefined) throw new MissingArgumentError('--db');
    if (layout.databaseViews.length === 0) return (await this.prompter.input(this.translate('generate.ask.newView'))).trim();
    const chosen = await this.prompter.select(this.translate('generate.ask.view'), [
      ...layout.databaseViews.map((view) => ({
        value: view.name,
        name: view.domain === undefined ? view.name : `${view.name} (${view.domain})`,
      })),
      { value: NEW_ENTRY, name: this.translate('generate.choice.newView') },
    ]);
    return chosen === NEW_ENTRY ? (await this.prompter.input(this.translate('generate.ask.newView'))).trim() : chosen;
  }
}

/** How to start the missing init.ts: what the suite tests, and where the application answers. */
export async function askInitSetup(
  given: { readonly infra?: string; readonly baseUrl?: string },
  translate: Translate<MessageKey>,
  prompter: Prompter | undefined,
): Promise<InitSetup> {
  const infra = await askInfraKind(given.infra, translate, prompter);
  if (given.baseUrl !== undefined) return { infra, baseUrl: given.baseUrl };
  if (prompter === undefined) return { infra, baseUrl: defaultBaseUrl(infra) };
  return { infra, baseUrl: (await prompter.input(translate('generate.ask.baseUrl'), defaultBaseUrl(infra))).trim() };
}

type InfraQuestion = 'generate.ask.infra' | 'generate.ask.infraUnread';

async function askInfraKind(
  given: string | undefined,
  translate: Translate<MessageKey>,
  prompter: Prompter | undefined,
  question: InfraQuestion = 'generate.ask.infra',
): Promise<InfraKind> {
  if (given !== undefined) return oneOf('--infra', given, INFRA_KINDS);
  if (prompter === undefined) throw new MissingArgumentError('--infra');
  return prompter.select(
    translate(question),
    INFRA_KINDS.map((infra) => ({ value: infra, name: infra, description: translate(`generate.infra.${infra}` as MessageKey) })),
  );
}

export function askActorKind(prompter: Prompter, translate: Translate<MessageKey>, kinds: readonly ActorKind[]): Promise<ActorKind> {
  return prompter.select(
    translate('generate.ask.actorKind'),
    kinds.map((kind) => ({ value: kind, name: kind, description: translate(`generate.kind.${kind}` as MessageKey) })),
  );
}

export function oneOf<T extends string>(argument: string, given: string, allowed: readonly T[]): T {
  const loose = (value: string) => value.toLowerCase().replace(/[-_\s]/g, '');
  const found = allowed.find((candidate) => loose(candidate) === loose(given));
  if (found === undefined) throw new InvalidArgumentError(argument, given, allowed);
  return found;
}

/** The terminal's questions, by `@inquirer/prompts`, loaded only when a question is asked. */
export async function terminalPrompter(): Promise<Prompter> {
  const prompts = await import('@inquirer/prompts').catch(() => {
    throw new MenusUnavailableError();
  });
  return {
    select: (message, choices, defaultValue) =>
      prompts.select({ message, choices: listed(choices, prompts.Separator), pageSize: pageSizeOf(message, choices), ...(defaultValue === undefined ? {} : { default: defaultValue }) }),
    route: (message, routes, labels) => browseRoutesInTerminal({ message, routes, ...labels }),
    choose: (message, choices, options) =>
      prompts.checkbox({
        message,
        choices: listed(choices, prompts.Separator),
        ...(options?.validate === undefined ? {} : { validate: accepting((ticked: readonly { value: (typeof choices)[number]['value'] }[]) => options.validate?.(ticked.map((item) => item.value))) }),
      }),
    input: (message, defaultValue, options) =>
      prompts.input({
        message,
        ...(defaultValue === undefined ? {} : { default: defaultValue }),
        ...(options?.editable === true ? { prefill: 'editable' as const } : {}),
        ...(options?.validate === undefined ? {} : { validate: accepting(options.validate) }),
      }),
    confirm: (message, defaultValue) => prompts.confirm({ message, default: defaultValue }),
    browse: (exploration) => exploreInTerminal(exploration),
  };
}

// A question only where someone can answer it: in a script or CI, a missing value is refused.
export function interactivePrompter(): typeof terminalPrompter | undefined {
  return process.stdin.isTTY === true && process.stdout.isTTY === true ? terminalPrompter : undefined;
}

const SHORT_LIST = 7;

// A page is counted in lines: choices of several take what the question leaves of the screen.
function pageSizeOf(message: string, choices: readonly Choice<string>[]): number {
  if (!choices.some(({ name }) => name.includes('\n'))) return SHORT_LIST;
  const FOOTER = 3;
  return Math.max(SHORT_LIST, (process.stdout.rows ?? 50) - message.split('\n').length - FOOTER);
}

type Separator = import('@inquirer/prompts').Separator;
type ListedChoice<T extends string> = Omit<Choice<T>, 'group'> & { readonly short?: string };

/** The choices under their headings, the list closed by a line: a menu that loops back shows where it ends. */
function listed<T extends string>(choices: readonly Choice<T>[], Separator: new (separator?: string) => Separator): (ListedChoice<T> | Separator)[] {
  const items: (ListedChoice<T> | Separator)[] = [];
  let group: string | undefined;
  for (const { group: heading, ...choice } of choices) {
    if (heading !== undefined && heading !== group) items.push(new Separator(`── ${heading}`));
    group = heading;
    const [firstLine, ...others] = choice.name.split('\n');
    items.push(others.length === 0 ? choice : { ...choice, short: firstLine! });
  }
  return [...items, new Separator()];
}

/** `@inquirer` reads `true` as accepted and a text as the refusal to show. */
function accepting<T>(refusal: (answer: T) => string | undefined): (answer: T) => true | string {
  return (answer) => refusal(answer) ?? true;
}

/** Who may see a content page, or which refusal the page shows: one menu, as `PageAccessDefinition` says one or the other. */
export async function askPageShown(prompter: Prompter, translate: Translate<MessageKey>, page: string): Promise<PageShown> {
  const content = translate('generate.pageShown.content');
  const refusals = translate('generate.pageShown.refusal');
  const answer = await prompter.select<string>(translate('generate.ask.pageShown', { page }), [
    ...PAGE_ACCESSES.map((access) => ({ value: access, name: access, description: translate(`generate.pageAccess.${access}`), group: content })),
    ...REFUSAL_PAGES.map((refusal) => ({ value: refusal.name, name: refusal.name, description: translate(`generate.pageRole.${refusal.name}`), group: refusals })),
  ]);
  const refusal = REFUSAL_PAGES.find((candidate) => candidate.name === answer);
  return refusal === undefined ? { access: answer as PageAccess } : { role: refusal.role };
}

function refusalRoleOf(name: string): RefusalRole {
  return REFUSAL_PAGES.find((refusal) => refusal.name === name)!.role;
}

/** Who may see the page, chosen among the accesses a page declares. */
export function askPageAccess(prompter: Prompter, translate: Translate<MessageKey>, page: string): Promise<PageAccess> {
  return prompter.select(
    translate('generate.ask.pageAccess', { page }),
    PAGE_ACCESSES.map((access) => ({ value: access, name: access, description: translate(`generate.pageAccess.${access}`) })),
  );
}

/** Where a page is shown, asked in a terminal: an element, then its selector, or the whole screen. */
export async function askPageScope(prompter: Prompter, translate: Translate<MessageKey>, question: string): Promise<PageScopeWritten> {
  const shown = await prompter.select<'element' | 'wholeScreen'>(question, [
    { value: 'element', name: translate('generate.pageScope.element') },
    { value: 'wholeScreen', name: translate('generate.pageScope.wholeScreen') },
  ]);
  if (shown === 'wholeScreen') return { wholeScreen: true };
  const selector = await prompter.input(translate('generate.ask.pageScopeSelector'), undefined, {
    validate: (typed) => typedScopeRefusal(typed, translate),
  });
  return { css: selector.trim() };
}

function typedScopeRefusal(typed: string, translate: Translate<MessageKey>): string | undefined {
  const refusal = scopeSelectorRefusal(typed);
  if (refusal === undefined) return undefined;
  return refusal.reason === 'blank' ? translate('generate.pageScope.empty') : translate('generate.pageScope.notBrowserCss', { syntax: refusal.syntax });
}

function checkedScope(selector: string): PageScopeWritten {
  const refusal = scopeSelectorRefusal(selector);
  if (refusal?.reason === 'notBrowserCss') throw new PageScopeError(selector, refusal.syntax);
  return { css: selector };
}
