import {
  ActorProperty,
  Actors,
  Given,
  initSemantics,
  type Actor,
  type ActorConstructor,
  type ActorPropertyDefinition,
  type ActorType,
  type ConsumerActor,
  type Credentials,
  type CronActor,
  type HumanActor,
  type SemanticOptions,
  type ServiceActor,
  type SessionCookie,
  type SystemActor,
  type WebhookActor,
} from '../../src/index';
import type { Same } from './same';

/** Compiled, never run: what a project writes to declare who plays its use cases. */
class Shopper extends Actors.Human {
  readonly loyaltyPoints: number = 0;

  override credentials(): Credentials {
    return { headers: { Authorization: `Bearer ${this.name}` }, cookies: { cart: 'c-1', session: { value: 's-1', domain: 'shop.example', sameSite: 'Lax' } } };
  }
}

// Each kind is exported as a type too, to annotate the actor its class builds.
export const kindsAreTheirClasses: readonly [
  Same<InstanceType<typeof Actors.Human>, HumanActor>,
  Same<InstanceType<typeof Actors.System>, SystemActor>,
  Same<InstanceType<typeof Actors.Cron>, CronActor>,
  Same<InstanceType<typeof Actors.Consumer>, ConsumerActor>,
  Same<InstanceType<typeof Actors.Webhook>, WebhookActor>,
  Same<InstanceType<typeof Actors.Service>, ServiceActor>,
] = [true, true, true, true, true, true];

declare const human: HumanActor;
declare const system: SystemActor;
declare const cron: CronActor;
declare const consumer: ConsumerActor;
declare const webhook: WebhookActor;
declare const service: ServiceActor;
declare const anyone: Actor;
// @ts-expect-error — the kind of the library carries nothing of the project's.
void human.loyaltyPoints;
// @ts-expect-error — nor does the kind of a system.
void system.loyaltyPoints;
// @ts-expect-error — nor that of a scheduled task.
void cron.loyaltyPoints;
// @ts-expect-error — nor that of a consumer of messages.
void consumer.loyaltyPoints;
// @ts-expect-error — nor that of a third party calling back.
void webhook.loyaltyPoints;
// @ts-expect-error — nor that of another service.
void service.loyaltyPoints;
// @ts-expect-error — nor the base of them all.
void anyone.loyaltyPoints;

// @ts-expect-error — a header is a text.
export const numericHeader: Credentials = { headers: { Authorization: 1 } };
// @ts-expect-error — what an actor presents is one of the places a session is kept in.
export const unknownPlace: Credentials = { password: 'secret' };

export const wholeCookie: SessionCookie = { value: 's-1', domain: 'shop.example', path: '/', expires: 1_800_000_000, httpOnly: true, secure: true, sameSite: 'None' };
// @ts-expect-error — a cookie has a value.
export const cookieWithoutValue: SessionCookie = { domain: 'shop.example' };

export const shopperClass: ActorConstructor<Shopper> = Shopper;
// @ts-expect-error — a class that builds another actor.
export const anotherClass: ActorConstructor<Shopper> = Actors.Cron;

declare const shopperType: ActorType<Shopper>;
export const introducedActorKeepsItsClass: Same<ReturnType<typeof Actors.create<Shopper>>, Shopper> = true;
export const points: number = Actors.create('Alice', shopperType).loyaltyPoints;
// @ts-expect-error — an actor is introduced by its type, which carries the name the phrases use, not by its class.
Actors.create('Alice', Shopper);
// @ts-expect-error — a type of actor has a name.
export const namelessType: ActorType<Shopper> = { Class: Shopper };

export const loyal: ActorPropertyDefinition<Shopper> = { establish: (shopper) => shopper.loyaltyPoints };
// @ts-expect-error — a property says how it is established.
export const neverEstablished: ActorPropertyDefinition<Shopper> = {};
// @ts-expect-error — it is established for an actor of the class named.
export const forAnother: ActorPropertyDefinition<Shopper> = { establish: (shopper) => shopper.voucher };

const newToTheShop = new ActorProperty('new to the shop', { establish: (actor) => actor.name });
Given.ActorHasProperty('the {actor} is new to the shop', newToTheShop);

export const greeted: string[] = [];
Given.ActorHasProperty('the {actor} is known to the shop', { name: 'known to the shop', establish: (actor) => greeted.push(actor.name) });
Given.ActorHasProperty('the {actor} is a regular of the shop', new ActorProperty('a regular', { establish: (actor) => greeted.push(actor.name) }));
// @ts-expect-error — a property written in place is told the actor, and an actor has no cart.
Given.ActorHasProperty('the {actor} has a cart', { name: 'has a cart', establish: (actor) => greeted.push(actor.cart) });
export const establishedForAnyActor: Same<Parameters<typeof newToTheShop.establish>, [actor: Actor, values: unknown]> = true;
// @ts-expect-error — a property has a name, which the report shows.
void new ActorProperty({ establish: () => undefined });

export const optionsAreThoseOfTheCall: Same<Parameters<typeof initSemantics>, [options: SemanticOptions]> = true;
export const declared: SemanticOptions = { actors: { shopper: Shopper, visitor: Actors.Anonymous }, infra: async () => ({ activate: () => undefined }), pages: [] };
// @ts-expect-error — an actor type is a class.
export const actorByName: SemanticOptions = { actors: { shopper: 'Shopper' } };
// @ts-expect-error — the systems are declared where they are written, never listed here.
export const listedSystems: SemanticOptions = { systems: [] };
