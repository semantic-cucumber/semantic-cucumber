import type { PathDefects } from './path-checks';
import type { RoundTripVerdict } from './round-trip';

export const GAP_CAUSES = {
  projectParameterType: 'the assistant starts from the words of the step, and offers no parameter type the project declares',
  actorInClear: 'the assistant makes a slot of an actor type the author wrote in clear',
  anyChangeNotOffered: 'the assistant offers a row created, updated or deleted, never a change of any kind',
  operationNotOffered: 'the assistant never offers this operation',
  secondWayNotWritten: 'the assistant writes one way of performing, never a second one',
  widenedPhrase: 'the author widened the phrase to other actors, and the assistant takes the type the step names',
  exampleRow: 'the example row the assistant shows for any table, which the bench types as it is, is no row of the table chosen',
  exampleStepReadAlready: 'the step the assistant shows as an example of a rewriting, which the bench types as it is, is read by another definition already',
  beforeInit: 'the project is not set up yet, and the editor serves no project before init',
} as const;

export type GapCause = keyof typeof GAP_CAUSES;

export interface RoundTripGap {
  readonly verdict: Exclude<RoundTripVerdict, 'written again' | 'inconclusive'>;
  readonly cause: GapCause;
}

export interface PathsGap {
  readonly cause: GapCause;
  readonly unfinished?: readonly string[];
  readonly remarks?: readonly string[];
  /** The cases of a step change with the systems its project declares: a gap is told by what a path shows, never by a list of cases. */
  readonly unsound?: (defects: PathDefects) => boolean;
}

export function showsOneOf(gaps: readonly PathsGap[], defects: PathDefects): boolean {
  return gaps.some((gap) => gap.unsound?.(defects) === true);
}

function compilingApartFrom(error: RegExp): (defects: PathDefects) => boolean {
  return (defects) =>
    defects.editShowsOtherwise.length === 0 &&
    defects.stepRead === 'semantic' &&
    defects.ambiguous.length === 0 &&
    defects.compileErrors.length > 0 &&
    defects.compileErrors.every((message) => error.test(message));
}

function readTwiceOnceRewrittenAs(step: string): (defects: PathDefects) => boolean {
  return (defects) =>
    defects.editShowsOtherwise.length === 0 && defects.compileErrors.length === 0 && defects.stepRead === 'ambiguous' && defects.ambiguous.every((text) => text === step);
}

/** A definition is named by its phrase, never by its line: a line moves with every edit of its file. */
export function roundTripKey(definition: { readonly project: string; readonly file: string; readonly pattern: string }): string {
  return `${definition.project}/${definition.file} — ${definition.pattern}`;
}

export function pathsKey(project: string, step: string): string {
  return `${project} — ${step}`;
}

const notReached = (cause: GapCause): RoundTripGap => ({ verdict: 'not reached', cause });

export const ROUND_TRIP_GAPS: Readonly<Record<string, RoundTripGap>> = {
  'storefront/steps/catalog.steps.ts — a/the {actor} opens the product {sku:string}': { verdict: 'reads fewer steps', cause: 'widenedPhrase' },
  'storefront/steps/catalog-management.steps.ts — the {customer} takes {name:string} off sale': notReached('secondWayNotWritten'),
  'storefront/steps/offline.steps.ts — the customer has no network': notReached('operationNotOffered'),
  'storefront/steps/delivery-promise.steps.ts — it is {time:string} for the customer': notReached('operationNotOffered'),
  'storefront/steps/access.steps.ts — the page is not found': notReached('operationNotOffered'),
  'storefront/steps/access.steps.ts — the visitor/customer lands on {string}': notReached('operationNotOffered'),
  'storefront/steps/access.steps.ts — the visitor/customer must sign in first': notReached('actorInClear'),
  'storefront/steps/review-drafts.steps.ts — the customer started a review of {sku:string} saying {comment:string}': notReached('actorInClear'),
  'storefront/steps/cart.steps.ts — the customer has previously put in their cart:': notReached('actorInClear'),
  'storefront/steps/cart.steps.ts — the customer has previously put {quantity:int} {name:string} at {price:string} in their cart': notReached('actorInClear'),
  'inventory/steps/stock.steps.ts — (an )(the ){actor} releases {quantity:int} {sku} of the order {orderId:string}': notReached('projectParameterType'),
  'inventory/steps/stock.steps.ts — inventory announces that {sku} is back in stock with {available:int} unit(s)': notReached('projectParameterType'),
  'inventory/steps/stock.steps.ts — the stock of {sku} drops from {from:int} to {to:int}': notReached('projectParameterType'),
  'inventory/steps/stock.steps.ts — (the ){actor} is shown {units:int} unit(s) of {sku}': notReached('projectParameterType'),
  'inventory/steps/stock.steps.ts — the warehouse holds {units:int} unit(s) of {sku}': notReached('projectParameterType'),
  'orders/steps/ordering.steps.ts — (the ){actor} hides the order {orderId:resource}': notReached('projectParameterType'),
  'orders/steps/ordering.steps.ts — (the ){actor} orders {quantity:int} unit(s) of {sku:string}': notReached('secondWayNotWritten'),
  'orders/steps/ordering.steps.ts — no order is changed': notReached('anyChangeNotOffered'),
  'orders/steps/ordering.steps.ts — (the ){actor} receives {int}': notReached('operationNotOffered'),
  'shipping/steps/shipping.steps.ts — the carrier is asked for a label for the order {reference:string}': notReached('actorInClear'),
  'notifications/steps/stock-alerts.steps.ts — no alert is recorded': notReached('anyChangeNotOffered'),
  'catalog/steps/catalog.steps.ts — no review is recorded': notReached('anyChangeNotOffered'),
  "catalog/steps/catalog.steps.ts — the customer's account no longer exists": notReached('actorInClear'),
};

const EXAMPLE_ROW_TYPED: PathsGap = {
  cause: 'exampleRow',
  unsound: compilingApartFrom(/Object literal may only specify known properties, and '(id|name)' does not exist in type/),
};

const EXAMPLE_STEP_TYPED: PathsGap = {
  cause: 'exampleStepReadAlready',
  unsound: readTwiceOnceRewrittenAs('the customer cancels the order "42"'),
};

const NO_SCREEN_BEFORE_INIT: PathsGap = {
  cause: 'beforeInit',
  unfinished: ['deadEnd: operation=appears occurrence=present', 'deadEnd: operation=appears occurrence=absent'],
  remarks: ['system: a choice without any option', 'system: a choice without any option'],
};

export const PATHS_GAPS: Readonly<Record<string, readonly PathsGap[]>> = {
  'orders — Given the gift wrapping service is unavailable': [EXAMPLE_ROW_TYPED],
  'orders — Given Alice has an order "o-9" that is archived': [EXAMPLE_ROW_TYPED],
  'orders — Given the catalog sells these products:': [EXAMPLE_ROW_TYPED],
  'orders — Given Dave is a cashier': [EXAMPLE_ROW_TYPED, EXAMPLE_STEP_TYPED],
  'orders — Given Carol is a warehouse keeper': [EXAMPLE_ROW_TYPED, EXAMPLE_STEP_TYPED],
  'from-scratch — Then the order is recorded': [NO_SCREEN_BEFORE_INIT],
  'to-migrate — Then the response status is 201': [NO_SCREEN_BEFORE_INIT],
  'to-migrate — Then the orders table contains 2 "mug-blue" with status "CONFIRMED"': [NO_SCREEN_BEFORE_INIT],
  'to-migrate — Then inventory received a reservation of 2 "mug-blue"': [NO_SCREEN_BEFORE_INIT],
  'to-migrate — Then the orders table is empty': [NO_SCREEN_BEFORE_INIT],
};
