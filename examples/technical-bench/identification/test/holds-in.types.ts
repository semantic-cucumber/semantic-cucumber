import { Then } from '@semantic-cucumber/cucumber';
import type { Observable } from '@semantic-cucumber/system';

import { shopDb } from './integration/semantics/systems/shop.db';

// Checked by tsc alone, never run: what `.holdsIn` reads is a system or an observable, never an object that only has a name.
const lastAnswer = { name: 'api:last-answer' };
declare const projectObservable: Observable<number, number>;

export function acceptedReadings(): void {
  Then.Fact('a declared database is read').holdsIn(shopDb, (db) => db.orderedSkus(), (skus) => skus.should.beEmpty());
  Then.Fact('an observable of the project is read').holdsIn(projectObservable, (observable) => observable.mark(), (mark) => mark.should.equal(0));
}

export function refusedReadings(): void {
  // @ts-expect-error an object with a name and nothing else is no system
  Then.Fact('a hand-made object is read').holdsIn(lastAnswer, () => 'kept', (answer) => answer.should.equal('kept'));
}
