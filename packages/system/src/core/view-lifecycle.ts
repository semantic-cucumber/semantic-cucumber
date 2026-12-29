// Symbols: a method of a view under the same name would silently replace what the library calls.
export const WATCH_VIEW: unique symbol = Symbol.for('@semantic-cucumber/view-watch');
export const VIEW_REFUSAL: unique symbol = Symbol.for('@semantic-cucumber/view-refusal');
export const END_VIEW_SCENARIO: unique symbol = Symbol.for('@semantic-cucumber/view-end-scenario');
