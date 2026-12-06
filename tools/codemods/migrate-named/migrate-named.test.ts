import { describe, expect, it } from 'vitest';
import { migrateNamed } from './migrate-named';

const migrated = (source: string) => migrateNamed(source).content;

describe('migrateNamed', () => {
  it('nomme chaque capture d’après son paramètre, garde {actor}, et passe le callback à l’objet', () => {
    expect(
      migrated(`When.ActorPerforms('(an ){actor} reads order {string}', (actor: Customer, orderId: string) =>
    actor.performs(readOrderDetail, orderId),
);`),
    ).toBe(`When.ActorPerforms('(an ){actor} reads order {orderId:string}', ({ actor, orderId }) =>
    actor.performs(readOrderDetail, orderId),
);`);
  });

  it('range le paramètre après les captures sous docString ou table, sans toucher au corps', () => {
    expect(migrated(`When.ActorPerforms('{actor} shares order {string}', (actor: Customer, orderId: string, payload: string) => go(orderId, payload));`)).toBe(
      `When.ActorPerforms('{actor} shares order {orderId:string}', ({ actor, orderId, docString: payload }) => go(orderId, payload));`,
    );
    expect(migrated(`Given.State('the rows', db, (rows: DataTable) => seed(rows));`)).toBe(`Given.State('the rows', db, ({ table: rows }) => seed(rows));`);
  });

  it('garde un nom qui porte du sens, et le reçoit sous le nom du paramètre', () => {
    expect(migrated(`When.ActorPerforms('the {actor} calls {verb}', (customer: Customer, method: string) => customer.performs(call, method));`)).toBe(
      `When.ActorPerforms('the {actor} calls {verb}', ({ actor: customer, verb: method }) => customer.performs(call, method));`,
    );
  });

  it('écrit le raccourci quand le paramètre porte le nom du type de la suite', () => {
    expect(migrated(`Given.State('opened {ago}', db, (ago: Date) => seed(ago));`)).toBe(`Given.State('opened {ago}', db, ({ ago }) => seed(ago));`);
  });

  it('donne le delta et le broker en premier, puis l’objet', () => {
    expect(migrated(`Then.SideEffect('a mail to {string}', mailbox, (mails: Mail[], to: string) => check(mails, to));`)).toBe(
      `Then.SideEffect('a mail to {to:string}', mailbox, (mails: Mail[], { to }) => check(mails, to));`,
    );
    expect(migrated(`When.EventReceived('a change is notified to {handler} for {string}', (broker: Broker, user: string) => broker.send(e, user));`)).toBe(
      `When.EventReceived('a change is notified to {handler} for {user:string}', (broker: Broker, { user }) => broker.send(e, user));`,
    );
  });

  it('nomme {} en texte, et les captures que le callback ignore d’après leur type, sans doublon', () => {
    expect(migrated(`Then.Result('{} and {string} then {string}', (all: string) => all);`)).toBe(
      `Then.Result('{all:text} and {string} then {string2:string}', ({ all }) => all);`,
    );
  });

  it('nomme les captures d’un OperationRequested sans callback d’après params() et body()', () => {
    expect(migrated(`Then.OperationRequested('order {string} reserves {int}', op, params('orderNumber'), body('order.quantity'));`)).toBe(
      `Then.OperationRequested('order {orderNumber:string} reserves {quantity:int}', op, params('orderNumber'), body('order.quantity'));`,
    );
  });

  it('migre les façons de faire avec le même objet', () => {
    expect(migrated(`When.ActorPerforms('the {actor} opens task {int}', 'the URL', (actor: A, id: number) => a(actor, id)).via('the list', (actor: A, id: number) => b(actor, id));`)).toBe(
      `When.ActorPerforms('the {actor} opens task {id:int}', 'the URL', ({ actor, id }) => a(actor, id)).via('the list', ({ actor, id }) => b(actor, id));`,
    );
  });

  it('garde this, et ajoute les parenthèses d’une flèche à paramètre nu', () => {
    expect(migrated(`Given.State('order {string}', db, function (this: World, orderId: string) { return orderId; });`)).toBe(
      `Given.State('order {orderId:string}', db, function (this: World, { orderId }) { return orderId; });`,
    );
    expect(migrated(`Given.State('order {string}', db, orderId => orderId);`)).toBe(`Given.State('order {orderId:string}', db, ({ orderId }) => orderId);`);
  });

  it('retire le soulignement d’un paramètre ignoré pour nommer la capture', () => {
    expect(migrated(`Given.State('pin {string}', db, (_pin: string) => ok());`)).toBe(`Given.State('pin {pin:string}', db, ({ pin: _pin }) => ok());`);
  });

  it('laisse un fait dont le callback reçoit déjà son système', () => {
    const source = `Given.State('order {orderId:string}', db, (db, { orderId }) => db.seed(orderId));`;
    expect(migrated(source)).toBe(source);
  });

  it('laisse une étape déjà migrée, et signale ce qu’il ne devine pas', () => {
    const done = `When.ActorPerforms('{customer} opens {id:word}', ({ customer, id }) => customer.performs(open, id));`;
    expect(migrateNamed(done)).toEqual({ content: done, migrated: 0, manual: [] });

    const defaulted = migrateNamed(`When.ActorPerforms('the user visits {string}', (user: User, path: string) => user.performs(visit, path));`, 'ui.steps.ts');
    expect(defaulted.manual).toEqual(['ui.steps.ts:1  ActorPerforms without {actor} relied on the default actor: write the actor in the phrase']);
  });

  it('écrit l’ancien acteur par défaut dans la phrase, là où elle le nomme en toutes lettres', () => {
    const source = `When.ActorPerforms('the member types {string} in the title', (actor, value: string) => actor.type(value));`;

    expect(migrateNamed(source, 'tasks.steps.ts', { defaultActor: 'member' }).content).toBe(
      `When.ActorPerforms('the {member} types {value:string} in the title', ({ member: actor, value }) => actor.type(value));`,
    );
    expect(migrateNamed(`When.ActorPerforms('someone types', (actor) => actor.type());`, 'x.ts', { defaultActor: 'member' }).manual).toHaveLength(1);
  });

  it('type en mot un emplacement libre d’une suite sous freePlaceholders, et garde les types fournis et les noms qui portent du sens', () => {
    const source = `Given.State('order {orderNumber} on {int} warehouses for {actor} and {orderNumber}', db, (orderId: string, count: number, actor: A, other: string) => seed(orderId, count, actor, other));`;

    expect(migrateNamed(source, 'x.ts', { freePlaceholders: true }).content).toBe(
      `Given.State('order {orderId:word} on {count:int} warehouses for {actor} and {other:word}', db, ({ orderId, count, actor, other }) => seed(orderId, count, actor, other));`,
    );
    expect(migrateNamed(`Then.SideEffect('cached for order {orderNumber}', cache, (rows: R[]) => rows);`, 'x.ts', { freePlaceholders: true }).content).toBe(
      `Then.SideEffect('cached for order {orderNumber:word}', cache, (rows: R[]) => rows);`,
    );
  });

  it('retire un import que seule une annotation retirée employait, et aucun autre', () => {
    const source = `import { When } from '@semantic-cucumber/cucumber';
import type { Customer } from './actors';
import { unused } from './elsewhere';
When.ActorPerforms('{actor} lists', (customer: Customer) => customer.performs(list));
`;
    expect(migrated(source)).toBe(`import { When } from '@semantic-cucumber/cucumber';
import { unused } from './elsewhere';
When.ActorPerforms('{actor} lists', ({ actor: customer }) => customer.performs(list));
`);
  });

  it('ne touche ni aux steps Cucumber nus ni aux opérations sans emplacement', () => {
    const source = `When('a {string} step', (value: string) => value);\nGiven.ActorSignedIn('the {actor} is signed in');`;
    expect(migrated(source)).toBe(source);
  });
});
