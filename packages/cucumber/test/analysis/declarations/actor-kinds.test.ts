import { describe, expect, it } from 'vitest';
import {
  readActorKinds,
  readActorRoles,
  readActorTypeByClass,
} from '../../../src/analysis/declarations/actor-kinds';

describe('readActorKinds', () => {
  it('ties the type to its kind through the class and the registration', () => {
    const source = `
      class Customer extends HumanActor {}
      initSemantics({ actors: { customer: Customer } });
    `;

    expect([...readActorKinds([source])]).toEqual([['customer', 'human']]);
  });

  it('recognises a system actor', () => {
    const source = `
      class CmsClient extends SystemActor {}
      initSemantics({ actors: { cms: CmsClient } });
    `;

    expect(readActorKinds([source]).get('cms')).toBe('system');
  });

  // Without this, a corpus on `Actors.*` lost every kind: the captured parent was `Actors`, which nothing recognised.
  it('recognises an actor declared with the namespace form Actors.Human', () => {
    const source = `
      class Customer extends Actors.Human {}
      initSemantics({ actors: { customer: Customer } });
    `;

    expect(readActorKinds([source]).get('customer')).toBe('human');
  });

  // The anonymous actor has no corpus class: the map value itself carries the kind.
  it('recognises a visitor declared directly as Actors.Anonymous', () => {
    const source = `
      class Member extends Actors.Human {}
      initSemantics({ actors: { member: Member, visitor: Actors.Anonymous, default: Member } });
    `;

    expect(readActorKinds([source]).get('visitor')).toBe('anonymous');
    expect(readActorKinds([source]).get('member')).toBe('human');
  });

  it('recognises a namespace-form system actor, even through an intermediate base', () => {
    const source = `
      class BasicAuthClient extends Actors.System {}
      class ReminderClient extends BasicAuthClient {}
      initSemantics({ actors: { reminder: ReminderClient } });
    `;

    expect(readActorKinds([source]).get('reminder')).toBe('system');
  });

  it.each([
    ['CronActor', 'cron'],
    ['ConsumerActor', 'consumer'],
    ['WebhookActor', 'webhook'],
    ['ServiceActor', 'service'],
  ])('recognises an actor extending %s → %s', (base, kind) => {
    const source = `
      class Agent extends ${base} {}
      initSemantics({ actors: { agent: Agent } });
    `;

    expect(readActorKinds([source]).get('agent')).toBe(kind);
  });

  // The first marker met wins: CronActor comes before SystemActor in the chain.
  it('concludes the trigger, not "system", through an intermediate base', () => {
    const source = `
      abstract class TokenCronJob extends CronActor {}
      class ReservationSweeper extends TokenCronJob {}
      initSemantics({ actors: { sweeper: ReservationSweeper } });
    `;

    expect(readActorKinds([source]).get('sweeper')).toBe('cron');
  });

  it('combines classes and registration spread over several files', () => {
    const classes = `class Customer extends HumanActor {}\nclass Cron extends SystemActor {}`;
    const registry = `initSemantics({ actors: { customer: Customer, scheduler: Cron } });`;

    const kinds = readActorKinds([classes, registry]);

    expect(kinds.get('customer')).toBe('human');
    expect(kinds.get('scheduler')).toBe('system');
  });

  it('follows an inheritance chain up to the kind (intermediate base)', () => {
    const source = `
      abstract class BasicAuthClient extends SystemActor {}
      class ReminderClient extends BasicAuthClient {}
      initSemantics({ actors: { reminder: ReminderClient } });
    `;

    expect(readActorKinds([source]).get('reminder')).toBe('system');
  });

  it('reads a quoted type key (a type with a space)', () => {
    const source = `
      class GuestCustomer extends HumanActor {}
      initSemantics({ actors: { 'guest customer': GuestCustomer } });
    `;

    expect(readActorKinds([source]).get('guest customer')).toBe('human');
  });

  it('also reads the defineActors form', () => {
    const source = `
      class Merchandiser extends HumanActor {}
      defineActors({ merchandiser: Merchandiser });
    `;

    expect(readActorKinds([source]).get('merchandiser')).toBe('human');
  });

  it('gives no kind to a class extending neither Human nor System', () => {
    const source = `
      class Weird extends Something {}
      initSemantics({ actors: { weird: Weird } });
    `;

    expect(readActorKinds([source]).has('weird')).toBe(false);
  });

  it('ignores a registration whose class is unknown', () => {
    const source = `initSemantics({ actors: { ghost: NotDeclaredHere } });`;

    expect(readActorKinds([source]).size).toBe(0);
  });
});

describe('readActorRoles', () => {
  it('reads the default role declared on the class, tied to the type', () => {
    const source = `
      class Customer extends HumanActor {
        roles = ['support'];
      }
      initSemantics({ actors: { customer: Customer } });
    `;

    expect([...readActorRoles([source])]).toEqual([['customer', ['support']]]);
  });

  it('reads them on a protected field, of a class with type parameters too', () => {
    const source = `
      class Customer<Token> extends Bearer<Token> implements Named {
        protected override roles: string[] = ['support'];
      }
      initSemantics({ actors: { customer: Customer } });
    `;

    expect(readActorRoles([source]).get('customer')).toEqual(['support']);
  });

  it('reads several default roles', () => {
    const source = `
      class Staff extends HumanActor {
        roles = ['support', 'warehouse'];
      }
      initSemantics({ actors: { staff: Staff } });
    `;

    expect(readActorRoles([source]).get('staff')).toEqual(['support', 'warehouse']);
  });

  it('tolerates a type annotation on the field', () => {
    const source = `
      class Customer extends HumanActor {
        roles: string[] = ['support'];
      }
      initSemantics({ actors: { customer: Customer } });
    `;

    expect(readActorRoles([source]).get('customer')).toEqual(['support']);
  });

  it('inherits the default of an intermediate base when the class declares none', () => {
    const source = `
      abstract class BasicCustomer extends HumanActor {
        roles = ['support'];
      }
      class Customer extends BasicCustomer {}
      initSemantics({ actors: { customer: Customer } });
    `;

    expect(readActorRoles([source]).get('customer')).toEqual(['support']);
  });

  // A forced `[]` would read as « no role » when nothing is known.
  it('gives nothing to an actor that declares no role', () => {
    const source = `
      class Customer extends HumanActor {}
      initSemantics({ actors: { customer: Customer } });
    `;

    expect(readActorRoles([source]).has('customer')).toBe(false);
  });

  it('reads the default role of an actor declared with the namespace form Actors.Human', () => {
    const source = `
      class Customer extends Actors.Human {
        roles = ['support'];
      }
      initSemantics({ actors: { customer: Customer } });
    `;

    expect(readActorRoles([source]).get('customer')).toEqual(['support']);
  });

  it('reads the default role of a class that also implements an interface', () => {
    const source = `
      class Customer extends Actors.Human implements Auditable {
        roles = ['support'];
      }
      initSemantics({ actors: { customer: Customer } });
    `;

    expect(readActorRoles([source]).get('customer')).toEqual(['support']);
  });

  it('does not mistake a neighbouring field for the actor’s default', () => {
    const source = `
      const stub = { customerRoles: ['emailUnconfirmed'] };
      class Customer extends HumanActor {
        roles = ['support'];
      }
      initSemantics({ actors: { customer: Customer } });
    `;

    expect(readActorRoles([source]).get('customer')).toEqual(['support']);
  });
});

describe('readActorTypeByClass', () => {
  it('ties the class to the type name used in sentences', () => {
    const source = `
      class Customer extends Actors.Human {}
      defineActors({ customer: Customer });
    `;

    expect([...readActorTypeByClass([source])]).toEqual([['Customer', 'customer']]);
  });

  it('reads an actor type with a space', () => {
    const source = `defineActors({ 'guest customer': GuestCustomer });`;

    expect(readActorTypeByClass([source]).get('GuestCustomer')).toBe('guest customer');
  });

  it('does not know an unregistered class', () => {
    expect(readActorTypeByClass([`class Ghost extends Actors.Human {}`]).get('Ghost')).toBeUndefined();
  });
});

