import { Given, Then } from '../../src/index';
import type { AnyPage } from '../../src/runtime/front/pages';

/** Compiled, never run: every phrase with a `{type}` nobody declares is refused, whatever chain it is written in. */

// @ts-expect-error — {custmer} is not a declared type.
Given.ActorSignedIn('{custmer} is signed in');
// @ts-expect-error
Given.ActorSignedOut('{custmer} is signed out');
// @ts-expect-error
Then.HttpStatus('{custmer} receives {int}');
// @ts-expect-error
Given.ActorHasRoles('{custmer} is an admin', ['admin']);
// @ts-expect-error
Given.ActorHasProperty('{custmer} has a badge', { name: 'badge', establish: () => undefined });
// @ts-expect-error
Then.UI.RouteIs('{custmer} lands on {route:string}');
// @ts-expect-error
Then.UI.RouteIs('{custmer} lands on the home page', {} as AnyPage);
// @ts-expect-error
Then.UI.AccessDenied('{custmer} cannot open it');
// @ts-expect-error
Then.UI.BusinessRefusal('{custmer} is told no');

Given.ActorSignedIn('{actor} is signed in');
Then.HttpStatus('the answer is {int}');
Given.ActorHasProperty('{actor} has a badge', { name: 'badge', establish: () => undefined });
Then.UI.RouteIs('{actor} lands on {route:string}');
Then.UI.AccessDenied('{actor} cannot open it');
Then.UI.BusinessRefusal('{actor} is told no');
