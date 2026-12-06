/** How a check of a `Then.Fact` reads its system, its verb following the family of the target. */
export type CheckVerb =
  | 'changedIn'
  | 'unchangedIn'
  | 'holdsIn'
  | 'createdIn'
  | 'notCreatedIn'
  | 'updatedIn'
  | 'notUpdatedIn'
  | 'removedFrom'
  | 'notRemovedFrom'
  | 'requested'
  | 'notRequested'
  | 'sent'
  | 'notSent'
  | 'shown'
  | 'notShown'
  | 'appears'
  | 'notAppears'
  | 'disappears'
  | 'notDisappears';

/** Each verb `.not` can precede, and the negation the library checks for it. */
const NEGATION: Readonly<Partial<Record<CheckVerb, CheckVerb>>> = {
  changedIn: 'unchangedIn',
  createdIn: 'notCreatedIn',
  updatedIn: 'notUpdatedIn',
  removedFrom: 'notRemovedFrom',
  requested: 'notRequested',
  sent: 'notSent',
  appears: 'notAppears',
  disappears: 'notDisappears',
  shown: 'notShown',
};

/** Every verb the analysis reads, the negations being those `.not` before a verb stands for. */
export const CHECK_VERBS: readonly CheckVerb[] = [
  'changedIn',
  'unchangedIn',
  'holdsIn',
  'createdIn',
  'notCreatedIn',
  'updatedIn',
  'notUpdatedIn',
  'removedFrom',
  'notRemovedFrom',
  'requested',
  'notRequested',
  'sent',
  'notSent',
  'shown',
  'notShown',
  'appears',
  'notAppears',
  'disappears',
  'notDisappears',
];

/** The negations the library checks: written `.not` before their verb, never as a method of their own. */
export const NEGATIONS: readonly CheckVerb[] = Object.values(NEGATION);

export const NEGATABLE_VERBS: readonly CheckVerb[] = Object.keys(NEGATION) as CheckVerb[];

export function negationOf(verb: CheckVerb): CheckVerb | undefined {
  return NEGATION[verb];
}

/** The facet a verb of change reads in the table it names: the report knows the facet by its runtime name. */
export const FACET_OF_VERB: Readonly<Partial<Record<CheckVerb, string>>> = {
  createdIn: 'created',
  notCreatedIn: 'created',
  updatedIn: 'updated',
  notUpdatedIn: 'updated',
  removedFrom: 'removed',
  notRemovedFrom: 'removed',
};
