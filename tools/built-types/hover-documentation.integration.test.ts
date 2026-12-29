import path from 'node:path';
import ts from 'typescript';
import { beforeAll, describe, expect, it } from 'vitest';

const SUITE = path.join(import.meta.dirname, 'suite-of-hovers.ts');

const HEAD = `
import { Actors, Browser, Given, immediately, Messages, Then, throughout, UI, UseCases, ValueIs, When, within } from '@semantic-cucumber/cucumber';
import type { Credentials, UIActor } from '@semantic-cucumber/cucumber';
import { Actors as FrontActors } from '@semantic-cucumber/cucumber/front';
import { Operation, storageKey, Systems, topic } from '@semantic-cucumber/system';
import * as system from '@semantic-cucumber/system';
declare module '@semantic-cucumber/cucumber' { interface SemanticTypesLoaded { loaded: true } }
const catalog = Systems.ExternalApi.create({
  name: 'catalog',
  operations: {
    reserve: Operation.command({ description: 'Reserve', match: { method: 'POST', path: '/reservations/:sku' } }),
    stock: Operation.query({ description: 'Stock', match: { method: 'GET', path: '/stock/:sku' } }),
  },
});
const events = Systems.MessageBus.create({ name: 'events', topics: { shipped: topic('shipped') } });
const carts = Systems.Cache.create({ name: 'carts', keys: {} });
const storage = Systems.BrowserStorage.create({ name: 'storage', area: 'localStorage', keys: { cart: storageKey<{ sku: string } | undefined>('cart') } });
const Cart = UI.page({ route: '/cart', scope: UI.wholeScreen, description: 'Cart', access: 'public', elements: { buy: UI.components.button('Buy') } });
declare const visitor: UIActor;
declare const credentials: Credentials;
`;

const SYSTEM_FAMILIES = ['Mailbox', 'MessageBus', 'PushChannel', 'BrowserStorage', 'BrowserDatabase', 'Cache', 'SqlDatabase', 'DocumentDatabase', 'ExternalApi'];
const COMPONENTS = ['toaster', 'dialog', 'list', 'table', 'alert', 'tooltip', 'section', 'element', 'dropdown', 'tabs', 'menu', 'disclosure', 'button', 'link', 'textbox', 'checkbox', 'radioGroup'];
const LOCATORS = ['role', 'label', 'text', 'testId', 'css'];
const ACTOR_NATURES = ['Human', 'Anonymous', 'System', 'Cron', 'Consumer', 'Webhook', 'Service', 'create'];
const ENTRY_OBJECTS = ['Given', 'When', 'Then', 'Actors', 'UseCases', 'Messages', 'UI', 'Browser', 'ValueIs'];
const GESTURES = ['navigate', 'open', 'click', 'fill', 'press', 'check', 'uncheck', 'hover', 'focus', 'waitFor', 'clear', 'dragTo', 'choose', 'confirm', 'dismiss', 'expand', 'collapse'];
const COMPARISONS = ['present', 'absent', 'null', 'greaterThan', 'lessThan', 'atLeast', 'atMost', 'between', 'after', 'before', 'oneOf', 'ofLength', 'noneOf'];
const LIST_CHECKS = ['contain', 'containExactly', 'containExactlyInOrder', 'allMatch', 'haveCount', 'haveAtLeast', 'beEmpty', 'satisfy'];

/** A statement, and the name hovered in it, written right after the bar. */
type Hover = readonly [item: number, label: string, statement: string];

const hovered = (item: number, owner: string, names: readonly string[]): Hover[] => names.map((name) => [item, `${owner}.${name}`, `${owner}.|${name};`]);

const inCheck = (item: number, label: string, subject: string, call: string): Hover => [item, label, `Then.Fact('the cart').${subject}, (read) => { read.should.|${call}; });`];

const HOVERS: readonly Hover[] = [
  ...hovered(61, 'Systems', SYSTEM_FAMILIES),
  ...SYSTEM_FAMILIES.flatMap((family) => hovered(61, `Systems.${family}`, ['with', 'create'])),
  [61, 'the create of a declared view', "Systems.Cache.with({ name: 'carts', keys: {} }).|create();"],
  [61, 'the create of declared operations', "Systems.ExternalApi.with({ name: 'payments', operations: {} }).|create();"],
  [62, 'UseCases.create', 'UseCases.|create;'],
  [62, 'UseCases.create, called', "UseCases.|create({ description: 'Order', http: { route: { method: 'POST', path: '/orders' }, access: 'public', exec: (http) => http.call() } });"],
  [62, 'Messages.create', 'Messages.|create;'],
  ...hovered(62, 'Operation', ['command', 'query']),
  ...LIST_CHECKS.map((check): Hover => [63, `a list, should.${check}`, `Then.Fact('the cart').requested(catalog.reserve, (calls) => { calls.should.|${check}; });`]),
  ...['match', 'equal', 'satisfy'].map((check) => inCheck(63, `an object, should.${check}`, 'holdsIn(carts, () => ({ sku: "a" })', check)),
  ...['equal', 'match', 'satisfy'].map((check) => inCheck(63, `a value, should.${check}`, 'holdsIn(carts, () => 1', check)),
  ...['beEnabled', 'beDisabled'].map((check): Hover => [63, `a button, should.${check}`, `Then.Fact('the cart').shown(Cart.buy, (button) => { button.should.|${check}; });`]),
  [63, 'a kept value, should.beAbsent', "Then.Fact('the cart').holdsIn(storage.keys.cart!, (kept) => { kept.should.|beAbsent; });"],
  ...hovered(64, 'UI', ['page', 'layout']),
  ...hovered(64, 'UI.components', COMPONENTS),
  ...hovered(64, 'UI.by', LOCATORS),
  ...hovered(65, 'Actors', ACTOR_NATURES),
  ...hovered(65, 'FrontActors', ['Human', 'Anonymous', 'create']),
  ...hovered(65, 'credentials', ['headers', 'query']),
  ...ENTRY_OBJECTS.map((name): Hover => [66, name, `|${name};`]),
  [66, 'Systems', '|Systems;'],
  [66, 'Operation', '|Operation;'],
  [66, 'immediately', '|immediately();'],
  [66, 'within', "|within('1s');"],
  [66, 'throughout', "|throughout('1s');"],
  ...['immediately', 'within', 'throughout'].map((name): Hover => [66, `${name} of system`, `system.|${name};`]),
  [66, 'removedFrom', "Then.Fact('the cart').|removedFrom;"],
  [66, 'removedFrom, within a delay', "declare const lines: Parameters<ReturnType<typeof Then.Fact>['removedFrom']>[0]; Then.Fact('the cart').|removedFrom(lines, within('1s'), () => undefined);"],
  [66, 'not.removedFrom', "Then.Fact('the cart').not.|removedFrom;"],
  ...['reserve', 'stock', 'reserve.whenParams({ sku: "a" })', 'reserve.whenBody.equals({})'].flatMap((target) => hovered(67, `catalog.${target}`, ['failsWith', 'unavailable', 'unknownResource'])),
  ...hovered(67, 'catalog', ['failsWith', 'unavailable']),
  ...hovered(68, 'visitor', GESTURES),
  ...hovered(68, 'ValueIs', COMPARISONS),
];

function documentationAt(): readonly string[] {
  const source = HEAD + HOVERS.map(([, , statement]) => `{ ${statement.replace('|', '/*hover*/')} }`).join('\n');
  const options: ts.CompilerOptions = {
    strict: true,
    noEmit: true,
    skipLibCheck: true,
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    types: ['node'],
  };
  const read = (file: string): string | undefined => (file === SUITE ? source : ts.sys.readFile(file));
  const service = ts.createLanguageService({
    getScriptFileNames: () => [SUITE],
    getScriptVersion: () => '1',
    getScriptSnapshot: (file) => {
      const content = read(file);
      return content === undefined ? undefined : ts.ScriptSnapshot.fromString(content);
    },
    getCurrentDirectory: () => import.meta.dirname,
    getCompilationSettings: () => options,
    getDefaultLibFileName: ts.getDefaultLibFilePath,
    fileExists: (file) => file === SUITE || ts.sys.fileExists(file),
    readFile: read,
    readDirectory: ts.sys.readDirectory,
    directoryExists: ts.sys.directoryExists,
    getDirectories: ts.sys.getDirectories,
    realpath: ts.sys.realpath,
  });
  let from = 0;
  return HOVERS.map(() => {
    const name = source.indexOf('/*hover*/', from) + '/*hover*/'.length;
    from = name;
    return ts.displayPartsToString(service.getQuickInfoAtPosition(SUITE, name)?.documentation).trim();
  });
}

describe('what an editor shows on a name of the public API', () => {
  let documentation: readonly string[];

  beforeAll(() => {
    documentation = documentationAt();
  }, 60_000);

  it.each(HOVERS.map(([item, label], index) => [item, label, index] as const))('has a tooltip (item %i): %s', (_item, _label, index) => {
    expect(documentation[index]).not.toBe('');
  });
});
