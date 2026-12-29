import type { MessageKey, Translate } from '../../../../i18n';
import { shownPath } from '../../../../configuration/project/shown-path';
import { askInitSetup, InvalidArgumentError, MissingArgumentError, oneOf, type Prompter } from '../questions';
import { ROUTE, type HttpAccess } from '../../../../authoring/templates/use-case-source';
import { HTTP_ACCESSES } from '../../../../vocabulary/outcome-kind';
import { USE_CASE_NAME, useCaseNameOf } from '../../../../authoring/planning/use-case-name';
import { askNewEvent, givenNewEvent } from './new-event-questions';
import type { NewEvent, UseCaseAnswers, UseCaseTrigger } from './use-case-plan';
import { colonParams, routeShape, type KnownPage, type UseCaseProject } from './use-case-project';
import type { RouteChoice } from './route-tree';

/** A front whose only pages are where a refusal lands: a use case of the screen has no page to open first. */
export class NoContentPageError extends Error {
  constructor() {
    super('The project declares no content page for a use case to open.');
  }
}

/** What the command line gave: anything missing is asked in a terminal, refused outside one. */
export interface GivenUseCase {
  readonly description?: string;
  readonly name?: string;
  readonly domain?: string;
  readonly route?: string;
  readonly event?: string;
  /** The constant of the page a use case of the screen opens first. */
  readonly page?: string;
  readonly access?: string;
  /** `inventory:inventory:StockLow`: an event declared with the use case. */
  readonly newEvent?: string;
  /** How to start `init.ts` when the project has none yet. */
  readonly infra?: string;
  readonly baseUrl?: string;
}

export class UseCaseNameTakenError extends Error {
  constructor(
    readonly useCase: string,
    readonly file: string,
  ) {
    super(`${useCase} is already a use case, in ${file}.`);
  }
}

/** A front serves no route: its HTTP calls are what its gestures cause, so an actor's use case there is played on the screen. */
export class RouteOnScreenError extends Error {
  constructor() {
    super('This project declares pages: --page in place of --route.');
  }
}

type Trigger = UseCaseTrigger['kind'];

const NEW_ENTRY = '\u0000new';

export async function completeUseCase(given: GivenUseCase, project: UseCaseProject, translate: Translate<MessageKey>, prompter?: Prompter): Promise<UseCaseAnswers> {
  const asking = new UseCaseQuestions(project, translate, prompter);
  const description = await asking.description(given.description);
  const name = await asking.name(given.name, description);
  const domain = await asking.domain(given.domain);
  const trigger = await asking.trigger(given);
  const init = project.started ? undefined : await askInitSetup(given, translate, prompter);
  return { description, name, ...(domain === undefined ? {} : { domain }), trigger, ...(init === undefined ? {} : { init }) };
}

class UseCaseQuestions {
  constructor(
    private readonly project: UseCaseProject,
    private readonly translate: Translate<MessageKey>,
    private readonly prompter: Prompter | undefined,
  ) {}

  async description(given: string | undefined): Promise<string> {
    if (given !== undefined && given.trim() !== '') return given.trim();
    const prompter = this.required('--description');
    const refusal = (typed: string) => (typed.trim() === '' ? this.translate('generate.useCase.refused.description') : undefined);
    return (await prompter.input(this.translate('generate.useCase.ask.description'), undefined, { validate: refusal })).trim();
  }

  async name(given: string | undefined, description: string): Promise<string> {
    const proposed = useCaseNameOf(description);
    if (given !== undefined || this.prompter === undefined) return this.acceptedName(given ?? proposed);
    const refusal = (typed: string) => this.nameRefusal(typed.trim());
    return (await this.prompter.input(this.translate('generate.useCase.ask.name'), proposed || undefined, { editable: true, validate: refusal })).trim();
  }

  async domain(given: string | undefined): Promise<string | undefined> {
    if (given !== undefined && given.trim() !== '') return given.trim();
    if (this.project.domains.length === 0) return undefined;
    const prompter = this.required('--domain');
    const chosen = await prompter.select(this.translate('generate.useCase.ask.domain'), [
      ...this.project.domains.map((domain) => ({ value: domain, name: domain })),
      { value: NEW_ENTRY, name: this.translate('generate.choice.newDomain') },
    ]);
    if (chosen !== NEW_ENTRY) return chosen;
    const refusal = (typed: string) => (/^[\w-]+$/.test(typed.trim()) ? undefined : this.translate('generate.useCase.refused.name'));
    return (await prompter.input(this.translate('generate.useCase.ask.newDomain'), undefined, { validate: refusal })).trim();
  }

  async trigger(given: GivenUseCase): Promise<UseCaseTrigger> {
    if (given.event !== undefined) return { kind: 'event', event: this.knownEvent(given.event) };
    if (given.newEvent !== undefined) return eventTriggerOf(givenNewEvent(given.newEvent, this.project));
    if (given.page !== undefined) return this.screenTrigger(given, this.knownPage(given.page));
    if (given.route !== undefined && this.onScreen()) throw new RouteOnScreenError();
    if (given.route === undefined && this.prompter === undefined) throw new MissingArgumentError(this.onScreen() ? '--page' : '--route');
    const kind = given.route === undefined ? await this.triggerKind() : 'http';
    if (kind === 'event') return this.eventTrigger();
    if (kind === 'ui') return this.screenTrigger(given, await this.page());
    const route = await this.route(given.route);
    const access = await this.access(given.access);
    return { kind: 'http', route, access };
  }

  private async triggerKind(): Promise<Trigger> {
    const prompter = this.required(this.onScreen() ? '--page' : '--route');
    const played: Trigger = this.onScreen() ? 'ui' : 'http';
    return prompter.select<Trigger>(this.translate('generate.useCase.ask.trigger'), [
      { value: played, name: this.translate(`generate.useCase.trigger.${played}`) },
      { value: 'event', name: this.translate('generate.useCase.trigger.event') },
    ]);
  }

  private onScreen(): boolean {
    return this.project.onScreen;
  }

  private async screenTrigger(given: GivenUseCase, page: KnownPage): Promise<UseCaseTrigger> {
    const access = await this.access(given.access, 'ui');
    return { kind: 'ui', page: page.name, route: page.route, access };
  }

  private async page(): Promise<KnownPage> {
    const prompter = this.required('--page');
    if (this.project.pages.length === 0) throw new NoContentPageError();
    const chosen = await prompter.select(
      this.translate('generate.useCase.ask.page'),
      this.project.pages.map((page) => ({ value: page.name, name: page.name, description: page.route })),
    );
    return this.knownPage(chosen);
  }

  /** A declared event, grouped under the service that publishes it, or a new one: asked at once when none is declared. */
  private async eventTrigger(): Promise<UseCaseTrigger> {
    const prompter = this.required('--message');
    const chosen =
      this.project.events.length === 0
        ? NEW_ENTRY
        : await prompter.select(this.translate('generate.useCase.ask.event'), [
            ...this.project.events.map((event) => ({ value: event.name, name: event.name, description: `${event.id} · ${event.topic}`, ...(event.producer === undefined ? {} : { group: event.producer }) })),
            { value: NEW_ENTRY, name: this.translate('generate.useCase.event.new') },
          ]);
    return chosen === NEW_ENTRY ? eventTriggerOf(await askNewEvent(this.project, this.translate, prompter)) : { kind: 'event', event: chosen };
  }

  private async route(given: string | undefined): Promise<string> {
    if (given !== undefined) {
      if (!ROUTE.test(given.trim())) throw new InvalidArgumentError('--route', given, ['METHOD /path']);
      return colonParams(given.trim());
    }
    const prompter = this.required('--route');
    if (this.project.routes === undefined) return this.typedRoute(prompter);
    const chosen = await prompter.route(this.translate('generate.useCase.ask.route'), this.routeChoices(this.project.routes), {
      hint: this.translate('generate.useCase.route.hint'),
      typed: this.translate('generate.useCase.route.typed'),
    });
    return chosen ?? this.typedRoute(prompter);
  }

  private routeChoices(routes: readonly string[]): RouteChoice[] {
    return routes.map((route) => {
      const declaring = this.project.useCases.find((useCase) => useCase.routes.some((declared) => routeShape(declared) === routeShape(route)));
      return declaring === undefined ? { route } : { route, declaredBy: declaring.name };
    });
  }

  private async typedRoute(prompter: Prompter): Promise<string> {
    const refusal = (typed: string) => (ROUTE.test(typed.trim()) ? undefined : this.translate('generate.useCase.refused.route'));
    return colonParams((await prompter.input(this.translate('generate.useCase.ask.typedRoute'), undefined, { validate: refusal })).trim());
  }

  private async access(given: string | undefined, entry: 'http' | 'ui' = 'http'): Promise<HttpAccess> {
    if (given !== undefined) return oneOf('--access', given, HTTP_ACCESSES);
    const prompter = this.required('--access');
    return prompter.select(
      this.translate(entry === 'ui' ? 'generate.useCase.ask.screenAccess' : 'generate.useCase.ask.access'),
      HTTP_ACCESSES.map((access) => ({ value: access, name: access, description: this.translate(entry === 'ui' ? `editor.wizard.useCase.screenAccess.${access}.description` : `editor.wizard.useCase.access.${access}.description`) })),
    );
  }

  private acceptedName(name: string): string {
    if (name === '') throw new MissingArgumentError('--name');
    if (!USE_CASE_NAME.test(name)) throw new InvalidArgumentError('--name', name, ['placeOrder']);
    const taken = this.project.useCases.find((useCase) => useCase.name === name);
    if (taken !== undefined) throw new UseCaseNameTakenError(name, shownPath(taken.file));
    return name;
  }

  private nameRefusal(name: string): string | undefined {
    if (!USE_CASE_NAME.test(name)) return this.translate('generate.useCase.refused.name');
    const taken = this.project.useCases.find((useCase) => useCase.name === name);
    return taken === undefined ? undefined : this.translate('generate.useCase.refused.nameTaken', { name, file: shownPath(taken.file) });
  }

  private knownEvent(event: string): string {
    if (!this.project.events.some((known) => known.name === event)) throw new InvalidArgumentError('--message', event, this.project.events.map((known) => known.name));
    return event;
  }

  private knownPage(name: string): KnownPage {
    const page = this.project.pages.find((known) => known.name === name);
    if (page === undefined) throw new InvalidArgumentError('--page', name, this.project.pages.map((known) => known.name));
    return page;
  }


  /** The prompter, or the refusal of the option left out: outside a terminal, a question would wait forever. */
  private required(argument: string): Prompter {
    if (this.prompter === undefined) throw new MissingArgumentError(argument);
    return this.prompter;
  }
}

function eventTriggerOf(newEvent: NewEvent): UseCaseTrigger {
  return { kind: 'event', event: newEvent.name, newEvent };
}
