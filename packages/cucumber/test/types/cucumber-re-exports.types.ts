import type * as Cucumber from '@cucumber/cucumber';
import type * as Library from '../../src/index';
import type { Same } from './same';

/** Compiled, never run: a file of a Cucumber project changes its import, and each type it reads stays Cucumber's own. */
type ReplacedValue = 'Given' | 'When' | 'Then';
type KeptValue = Exclude<keyof typeof Cucumber, ReplacedValue>;

export const valuesKeepTheirTypes: { readonly [Name in KeptValue]: Same<(typeof Library)[Name], (typeof Cucumber)[Name]> } extends Record<KeptValue, true> ? true : false = true;

export const typesAreCucumbers: readonly [
  Same<Library.IConfiguration, Cucumber.IConfiguration>,
  Same<Library.IContext, Cucumber.IContext>,
  Same<Library.IFormatterOptions, Cucumber.IFormatterOptions>,
  Same<Library.IProfiles, Cucumber.IProfiles>,
  Same<Library.ITestCaseHookParameter, Cucumber.ITestCaseHookParameter>,
  Same<Library.ITestStepHookParameter, Cucumber.ITestStepHookParameter>,
  Same<Library.IWorld, Cucumber.IWorld>,
  Same<Library.IWorldOptions, Cucumber.IWorldOptions>,
] = [true, true, true, true, true, true, true, true];

declare const Given: typeof Library.Given;
declare const After: typeof Library.After;

Given('a cart of {int} products', function (this: Library.IWorld, products: number, table: Library.DataTable) {
  this.log(`${products} of ${table.hashes().length}`);
});
Given('a slow cart', { timeout: 10_000 }, () => undefined);
// @ts-expect-error — a step is declared with its code.
Given('a cart of {int} products');
// @ts-expect-error — the scenario a hook is given has no field of that name.
After((scenario: Library.ITestCaseHookParameter) => scenario.cart);
