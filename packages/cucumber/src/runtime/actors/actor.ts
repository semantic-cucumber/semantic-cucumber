import type { Adapters } from '@semantic-cucumber/system/adapters';
import { giveLocale } from '../../vocabulary/locale/actor-locale';
import type { SessionCookie } from '@semantic-cucumber/system';
import {
  type HttpTriggers,
  type InputOf,
  type ResultOfTriggers,
  type UiTriggers,
  type UseCase,
  type UseCaseOfTriggers,
} from '../use-cases/use-case';
import { ANONYMOUS, authenticationOf } from './authentication';
import { performedBy } from './performed-acts';
import { scopeLedger } from '../fact-checks/scope';
import { executionLog } from '../observation/execution-log';
import { requestAnswered } from '../systems/request-answers';
import { currentScenarioTraceId } from '../../model/scenario-trace';
import { currentStepPhase } from '../../model/current-step-phase';

/** What an actor presents to authenticate, applied by the library when it acts; the scheme stays the actor's. */
export interface Credentials {
  /** HTTP headers, such as ``{ Authorization: `Bearer ${token}` }``. */
  readonly headers?: Readonly<Record<string, string>>;
  /** A query string added to the actor's HTTP requests, such as `'apiKey=…'`. */
  readonly query?: string;
  /** A value is set on the application's address; a whole cookie keeps its domain, path and attributes. */
  readonly cookies?: Readonly<Record<string, string | SessionCookie>>;
  /** `localStorage`, for a front that keeps its token there rather than in a cookie. */
  readonly localStorage?: Readonly<Record<string, string>>;
  /** Where MSAL and oidc-client-ts keep their tokens by default. */
  readonly sessionStorage?: Readonly<Record<string, string>>;
}

/**
 * A class rather than a bag of properties: the actor's state (token, access level) is an instance field a step can
 * change without overwriting its identity. What a subclass carries is test runtime, never read by the library.
 */
export class Actor {
  /** As the phrase designates it: "Alice" when named, "customer" otherwise. */
  readonly name: string;

  readonly type: string;

  /**
   * Never read by the library (the report reads the `ActorHasRoles` label); the corpus uses it, typically to forge a
   * token. A subclass with a permanent role declares it (`roles = ['customer']`).
   */
  protected roles: string[] = [];

  constructor(name: string, type: string) {
    this.name = name;
    this.type = type;
  }

  /** Designated by its type, "the customer", and not by a name of its own. */
  protected get unnamed(): boolean {
    return this.name === this.type;
  }

  /**
   * Called by `Given.ActorHasRoles`. Overridable and async: an actor whose role an API holds overrides it to mock that
   * system (the counterpart of `ActorProperty.establish`); the mock joins the per-scenario reset.
   */
  protected assignRoles(roles: readonly string[]): void | Promise<void> {
    this.roles = [...roles];
  }

  /**
   * The language (`fr-FR`) and time zone (`Europe/Paris`) of this actor, typically given by `ActorProperty.establish`.
   * A back is sent them with each HTTP call of the actor, a browser takes them when the actor acts.
   */
  useLocale(locale: Adapters.Locale): void {
    giveLocale(this, locale);
  }

  protected credentials(): Credentials {
    return {};
  }

  /**
   * The scopes this actor has by its identity — the orders a customer placed. Empty by
   * default; a scope the scenario makes vary is granted by `Given.ActorHasAccessToScope` instead.
   */
  protected scopes(): readonly string[] {
    return [];
  }

  /**
   * A sign-in through the application (login form gestures, a `/token` call). Called on the actor's first act,
   * after every `Given`. In a browser it may return nothing: the library captures the session it set.
   */
  protected authenticate?(): Promise<Credentials | void>;

  /**
   * Not overridable (`ActorTypeRegistry.define` refuses it): written wrong, a "signed out" test would pass with a
   * session still there.
   */
  protected signOut(): void {
    authenticationOf(this).signOut();
  }

  /**
   * The actor acts, never the entity: `customer.performs(complete, { order })`, not `c1.complete()`, which would lose the
   * relation the actor × behaviour matrix rests on. Published by the steps that allow it (`PlaysUseCases`), not by the class.
   *
   * @internal
   */
  async performs<I, R>(this: Actor, useCase: UseCase<I, R>, ...input: NoInfer<InputOf<I>>): Promise<R> {
    let result: R;
    try {
      result = await useCase.run(this, input[0] as I);
    } catch (error) {
      // An act that throws still targeted its resources.
      scopeLedger.recordPerformedBy(this);
      performedBy(this).recordEndedWithoutResult(useCase);
      recordAnswer(useCase.description, undefined, undefined);
      throw error;
    }
    const status = statusOf(result);
    scopeLedger.recordPerformedBy(this, status, useCase.emptyResponseOf(result));
    recordAnswer(useCase.description, status, result);
    performedBy(this).record(useCase, result);

    return result;
  }

  /** @internal */
  resultOf<T extends HttpTriggers | UiTriggers>(this: Actor, useCase: UseCaseOfTriggers<T>): ResultOfTriggers<T>;
  /** @internal */
  resultOf<I, R>(this: Actor, useCase: UseCase<I, R>): R;
  resultOf(this: Actor, useCase: UseCase<never, unknown>): unknown {
    return performedBy(this).lastAmong([useCase]).result;
  }
}

/**
 * A person using the application. `Actor` stays internal: the project extends only `HumanActor` or `SystemActor`, which
 * forces each actor to declare its nature, shown apart in the report.
 */
export class HumanActor extends Actor {}

/**
 * A signed-out user, without credentials by construction. Not extensible: a subclass could give it
 * credentials.
 * Declared under the corpus's own name: `{ visitor: Actors.Anonymous }`.
 */
export class AnonymousActor extends HumanActor {
  readonly [ANONYMOUS] = true;

  constructor(name: string, type: string) {
    super(name, type);
    if (new.target !== AnonymousActor) throw anonymousDerived(new.target.name);
  }

  protected override credentials(): Credentials {
    return {};
  }
}

/** A machine calling the API; the generic fallback when none of the triggers below applies. */
export class SystemActor extends Actor {}

/** Triggered by a clock: a cron, a scheduled task. */
export class CronActor extends SystemActor {}

/** Triggered by a message from a broker or a stream. */
export class ConsumerActor extends SystemActor {}

/** Triggered by an incoming HTTP callback from a third party. */
export class WebhookActor extends SystemActor {}

/** Another system calling directly, within a request, neither on a clock nor on an event. */
export class ServiceActor extends SystemActor {}

export function anonymousDerived(className: string): Error {
  return new Error(
    `${className} extends Actors.Anonymous, which cannot be extended: an anonymous actor has ` +
      'no credentials by construction. Declare it as is — { visitor: Actors.Anonymous } — ' +
      'or extend Actors.Human for a user who signs in.',
  );
}

function recordAnswer(useCase: string, status: number | undefined, result: unknown): void {
  const traceId = currentScenarioTraceId();
  if (traceId === undefined) return;
  const phase = currentStepPhase();
  executionLog.recordAnsweredAct(traceId, { useCase, ...(phase === undefined ? {} : { phase }), ...codeAnswered(traceId, status, result) });
}

function codeAnswered(traceId: string, status: number | undefined, result: unknown): { readonly status?: number; readonly request?: number } {
  if (status === undefined) return {};
  const request = requestAnswered(traceId, result);
  return { status, ...(request === undefined ? {} : { request }) };
}

/** The status of an HTTP act's `{ status, headers, body }`; nothing for any other result. */
function statusOf(result: unknown): number | undefined {
  const status = (result as { status?: unknown } | null | undefined)?.status;
  return typeof status === 'number' ? status : undefined;
}
