import { describe, expect, it } from 'vitest';
import { CATALOGS, createTranslator } from '../../../../src/i18n';
import type { CheckResult } from '../../../../src/model/check';
import { reportCheck } from '../../../../src/entry-points/cli/check/check-report';
import { refusedByCheck } from '../../../../src/entry-points/cli/check/check-refusals';

const en = createTranslator(CATALOGS.en, 'en');

const clean = {
  models: [{ semanticSteps: 3 }],
  steps: 12,
  declarations: 4,
  featureFiles: 2,
  unmatched: [],
  findings: [],
  parameterTypeCoincidences: [],
  placeholders: { unknown: [], malformed: [], known: [] },
  unusedLegacyBodies: [],
  unreadValues: [],
  unresolvedMocks: [],
  accessProblems: [],
  shapeProblems: [],
  uiStartsUnread: [],
  uiWiderThanPage: [],
  refusalsByRoute: [],
  misplacedActs: [],
  misplacedActorsImports: [],
  publicIdentityMembers: [],
  duplicateEvents: [],
  sharedMessageNames: [],
  unknownFactories: [],
  missingFactories: [],
  unnamedFactories: [],
  unreadEventAddresses: [],
  miswrittenPageRoutes: [],
  useCaseTagProblems: [],
  triggerProblems: [],
  orphanDomains: [],
  scenarioCollisions: [],
  routeOverlaps: [],
  mountPointProblems: [],
  unknownMountBackends: { unknown: [], declared: [] },
  sharedPhraseCollisions: [],
  editor: { declarations: [] },
} as unknown as CheckResult;

const semanticDefinition = { operation: 'State' };
const classicDefinition = {};
const initCalled = { initFile: '/repository/tests/semantics/init.ts' };

describe('reportCheck', () => {
  it('says the roles hold first, being what the analysis is for, and ends on where the details are', () => {
    const report = reportCheck(clean, en).text;

    expect(report.split('\n')[0]).toBe('Checked 2 .feature files: 12 steps, 4 definitions.');
    expect(report.split('\n')[2]).toBe('✔ Roles: every Given sets up, every When acts, every Then checks.');
    expect(report.split('\n').at(-1)).toBe('Details in the report: semantic-cucumber report');
    expect(report).not.toMatch(/\b(?:matrix|branches)\b/);
  });

  it('refuses an HTTP action that does not say who may call it, at its line, with what to write', () => {
    const accessProblems = [
      { file: 'semantics/domains/orders/actions.ts', line: 3, action: 'Place an order', cause: 'missing' },
      { file: 'semantics/domains/orders/actions.ts', line: 9, action: 'Browse', expression: 'accessOf()', cause: 'call' },
    ];
    const report = reportCheck({ ...clean, accessProblems } as unknown as CheckResult, en);

    expect(report.problems).toBe(1);
    expect(report.text).toContain('✖ 2 HTTP use cases do not say who may call them.');
    expect(report.text).toContain('semantics/domains/orders/actions.ts:3   Place an order');
    expect(report.text).toContain('semantics/domains/orders/actions.ts:9   Browse: accessOf()');
    expect(report.text).toContain("→ Write access: 'authenticated', 'restricted', 'public' or 'login', in plain or through a constant.");
  });

  it('says a public member of an actor identity at its line, with the word to write', () => {
    const member = { file: 'semantics/actors/customer.actor.ts', line: 6, actor: 'Customer', member: 'credentials' };
    const report = reportCheck({ ...clean, publicIdentityMembers: [member] } as unknown as CheckResult, en);

    expect(report.problems).toBe(1);
    expect(report.text).toContain('semantics/actors/customer.actor.ts:6   Customer.credentials');
    expect(report.text).toContain('→ Write protected in front of it.');
    expect(report.text).not.toContain('✖');
  });

  it('refuses Actors imported from the other kind of suite, at its line, with the module to import from', () => {
    const front = { file: 'semantics/init.ts', line: 1, names: ['Actors', 'HumanActor'], shape: 'front', expected: '@semantic-cucumber/cucumber/front' };
    const report = reportCheck({ ...clean, misplacedActorsImports: [front] } as unknown as CheckResult, en);

    expect(report.problems).toBe(1);
    expect(report.text).toContain('1 file of a front imports the Actors of a back.');
    expect(report.text).toContain('semantics/init.ts:1   Actors, HumanActor');
    expect(report.text).toContain("→ Import them from '@semantic-cucumber/cucumber/front'.");
  });

  it('counts apart, in its verdict, the values computed by a function and those the analysis cannot follow', () => {
    const unreadValues = [
      { file: 'semantics/actors/customer.actor.ts', line: 4, expression: 'roleOf()', cause: 'call' },
      { file: 'semantics/actors/customer.actor.ts', line: 7, expression: 'scopeOf()', cause: 'call' },
      { file: 'semantics/actors/support.actor.ts', line: 3, expression: 'role', cause: 'unfollowed' },
    ];
    const report = reportCheck({ ...clean, unreadValues } as unknown as CheckResult, en);
    expect(report.text.split('\n')).toContain('✖ 2 problems: 2 values computed by a function, 1 value the analysis cannot follow.');
  });

  it('refuses an access the analysis cannot follow, and a screen whose entries declare different accesses, at their line', () => {
    const accessProblems = [
      { file: 'semantics/domains/orders/actions.ts', line: 3, action: 'Place an order', expression: 'access', cause: 'unfollowed' },
      { file: 'semantics/domains/storefront/use-cases.ts', line: 9, action: 'Add to the cart', expression: 'fromProduct public, fromAccount authenticated', cause: 'mixed' },
    ];
    const report = reportCheck({ ...clean, accessProblems } as unknown as CheckResult, en);

    expect(report.problems).toBe(2);
    expect(report.text).toContain('✖ 1 use case declares an access the analysis cannot follow (a let, a package, a parameter).');
    expect(report.text).toContain('semantics/domains/orders/actions.ts:3   Place an order: access');
    expect(report.text).toContain('→ Write the access in plain, or through a const of the project that holds it in plain.');
    expect(report.text).toContain('✖ 1 screen use case gives its entries different accesses.');
    expect(report.text).toContain('semantics/domains/storefront/use-cases.ts:9   Add to the cart: fromProduct public, fromAccount authenticated');
    expect(report.text).toContain('→ Give every entry the same access, since a gesture has one whichever way the actor reaches it.');
  });

  it('refuses an action nothing triggers, and a route without its method or path, at their line', () => {
    const shapeProblems = [
      { file: 'semantics/domains/orders/actions.ts', line: 3, action: 'Ping', cause: 'noEntry' },
      { file: 'semantics/domains/orders/actions.ts', line: 9, action: 'Place an order', cause: 'routeIncomplete' },
    ];
    const report = reportCheck({ ...clean, shapeProblems } as unknown as CheckResult, en);

    expect(report.problems).toBe(2);
    expect(report.text).toContain('✖ 1 use case says no way to trigger it.');
    expect(report.text).toContain('semantics/domains/orders/actions.ts:3   Ping');
    expect(report.text).toContain('→ Give it an http section (route, access, exec), a ui section (access, exec) or a message (declared with Messages.create).');
    expect(report.text).toContain('✖ 1 use case declares a route without its method or its path.');
    expect(report.text).toContain('semantics/domains/orders/actions.ts:9   Place an order');
    expect(report.text).toContain("→ Write route: { method: 'GET', path: '/…' }, or one such object per variant.");
  });

  it('warns of a use case of the screen whose exec opens no page the analysis can name, at its line', () => {
    const uiStartsUnread = [{ file: 'semantics/domains/orders/use-cases.ts', line: 4, action: 'Check out' }];
    const report = reportCheck({ ...clean, uiStartsUnread } as unknown as CheckResult, en);

    expect(report.problems).toBe(1);
    expect(report.text).toContain('⚠ 1 use case of the screen does not say on which page it starts.');
    expect(report.text).toContain('semantics/domains/orders/use-cases.ts:4   Check out');
    expect(report.text).toContain('→ Start its exec with actor.open(<page>), the page written as its declared constant.');
  });

  it('warns of a use case of the screen more open than the page it starts on, naming the page', () => {
    const uiWiderThanPage = [{ file: 'semantics/domains/account/use-cases.ts', line: 8, action: 'Look at the account', expression: 'AccountPage' }];
    const report = reportCheck({ ...clean, uiWiderThanPage } as unknown as CheckResult, en);

    expect(report.problems).toBe(1);
    expect(report.text).toContain('⚠ 1 use case of the screen opens a page only a signed-in user sees, though a visitor may play it.');
    expect(report.text).toContain('semantics/domains/account/use-cases.ts:8   Look at the account: AccountPage');
    expect(report.text).toContain("→ Declare the use case access: 'authenticated', or start it on a public page.");
  });

  it('warns of a refusal checked by the route of its page alone, naming the page and the form that stops the When at it', () => {
    const refusalsByRoute = [{ file: 'steps/access.steps.ts', line: 18, action: 'the visitor must sign in first', expression: 'UnauthorizedPage' }];
    const report = reportCheck({ ...clean, refusalsByRoute } as unknown as CheckResult, en);

    expect(report.problems).toBe(1);
    expect(report.text).toContain('⚠ 1 phrase checks a refusal by the route of its page alone, and its scenario stays the nominal case of its use case.');
    expect(report.text).toContain('steps/access.steps.ts:18   the visitor must sign in first: UnauthorizedPage');
    expect(report.text).toContain("→ Write it with Then.UI.AccessDenied('…').notifiedBy(page). The When then stops at the refusal, and the refusal counts among the cases of its use case.");
    expect(refusedByCheck({ ...clean, refusalsByRoute } as unknown as CheckResult)).toBe(false);
  });

  it('refuses a phrase an old definition also matches, which the run refuses as ambiguous', () => {
    const sharedPhraseCollisions = [{ text: 'the customer is not enabled' }];

    expect(refusedByCheck({ ...clean, sharedPhraseCollisions } as unknown as CheckResult)).toBe(true);
  });

  it('refuses a page whose route is not written from its first /, at its line, with the route to write', () => {
    const miswrittenPageRoutes = [
      { file: 'semantics/pages/order.page.ts', line: 4, page: 'OrderPage', route: 'orders/:orderId', corrected: '/orders/:orderId' },
      { file: 'semantics/pages/home.page.ts', line: 4, page: 'HomePage', route: 'http://localhost/home' },
    ];
    const report = reportCheck({ ...clean, miswrittenPageRoutes } as unknown as CheckResult, en);

    expect(report.text).toContain('✖ 2 page routes are written wrong.');
    expect(report.text).toContain("semantics/pages/order.page.ts:4   OrderPage: 'orders/:orderId', write '/orders/:orderId'");
    expect(report.text).toContain("semantics/pages/home.page.ts:4   HomePage: 'http://localhost/home'");
    expect(report.text).toContain('→ Write each route from its first /, as in the address of the browser, and without a query, since a page is known by its path and its query is given when opening it. The run refuses the page otherwise.');
    expect(refusedByCheck({ ...clean, miswrittenPageRoutes } as unknown as CheckResult)).toBe(true);
  });

  it('warns of a locator of a page the analysis cannot read, with what the report then loses', () => {
    const unreadLocators = [{ file: 'semantics/pages/orders.page.ts', element: 'OrdersPage.notices', expression: 'UI.by.css(noticeRow)' }];
    const report = reportCheck({ ...clean, unreadLocators } as unknown as CheckResult, en);

    expect(report.problems).toBe(1);
    expect(report.text).toContain('semantics/pages/orders.page.ts   OrdersPage.notices: UI.by.css(noticeRow)');
    expect(report.text).toContain(en('check.unreadLocators', { count: 1 }));
    expect(report.text).toContain(en('check.unreadLocators.remedy'));
  });

  it('warns of a mock a semantic step sets on what no declared system bears, with what the report then loses', () => {
    const unresolvedMocks = [{ file: 'steps/ordering.steps.ts', line: 62, expression: 'lookup' }];
    const report = reportCheck({ ...clean, unresolvedMocks } as unknown as CheckResult, en);

    expect(report.problems).toBe(1);
    expect(report.text).toContain('steps/ordering.steps.ts:62   lookup');
    expect(report.text).toContain(en('check.unresolvedMocks', { count: 1 }));
    expect(report.text).toContain(en('check.unresolvedMocks.remedy'));
  });

  it('warns of a name two addresses share, as a limit of the library that counts as no problem', () => {
    const sharedMessageNames = [
      {
        name: 'Cancelled',
        sites: [
          { topic: 'billing', bus: 'ledger', file: 'semantics/messages/billing.ts', line: 3 },
          { topic: 'orders', file: 'semantics/messages/sales.ts', line: 5 },
        ],
      },
    ];
    const report = reportCheck({ ...clean, sharedMessageNames } as unknown as CheckResult, en, [], { strict: true });

    expect(report.problems).toBe(0);
    expect(report.text).toContain('⚠ 1 message name is shared by several addresses. Since the report cannot tell these messages apart');
    expect(report.text).toContain('    Cancelled   ledger · billing semantics/messages/billing.ts:3, orders semantics/messages/sales.ts:5');
    expect(report.text).toContain('A current limit of the library, to be lifted in a next version.');
  });

  it('refuses a message declared twice, with both places', () => {
    const duplicateEvents = [
      {
        topic: 'inventory',
        event: 'OrderConfirmed',
        sites: [
          { file: 'semantics/domains/shipping/actions.ts', line: 4 },
          { file: 'semantics/domains/notification/actions.ts', line: 9 },
        ],
      },
    ];
    const report = reportCheck({ ...clean, duplicateEvents } as unknown as CheckResult, en);

    expect(report.problems).toBe(1);
    expect(report.text).toContain('✖ 1 message is declared twice.');
    expect(report.text).toContain('    inventory · OrderConfirmed   semantics/domains/shipping/actions.ts:4, semantics/domains/notification/actions.ts:9');
    expect(report.text).toContain('→ Declare it once in semantics/messages/<producer>.ts and import it in each use case.');
  });

  it('refuses a message naming a message factory no channel declares', () => {
    const unknownFactories = [{ file: 'semantics/messages/inventory.ts', line: 3, event: 'OrderConfirmed', factory: 'customers', declared: ['json', 'carrier'] }];
    const report = reportCheck({ ...clean, unknownFactories } as unknown as CheckResult, en);

    expect(report.problems).toBe(1);
    expect(report.text).toContain('✖ 1 message names a message factory no channel declares.');
    expect(report.text).toContain('    semantics/messages/inventory.ts:3   OrderConfirmed: customers');
    expect(report.text).toContain('→ Name one the channel declares (json, carrier), or declare it in messageFactories, where the channel is declared.');
  });

  it('refuses the messages delivered to the service while no channel declares a message factory', () => {
    const missingFactories = [
      { file: 'semantics/messages/inventory.ts', line: 3, event: 'OrderConfirmed' },
      { file: 'semantics/messages/orders.ts', line: 8, event: 'OrderCancelled' },
    ];
    const report = reportCheck({ ...clean, missingFactories } as unknown as CheckResult, en);

    expect(report.problems).toBe(1);
    expect(report.text).toContain('✖ 2 messages are delivered to the service, and no channel declares a message factory.');
    expect(report.text).toContain('    semantics/messages/inventory.ts:3   OrderConfirmed');
    expect(report.text).toContain('    semantics/messages/orders.ts:8   OrderCancelled');
    expect(report.text).toContain(
      '→ Declare messageFactories where the channel is declared, e.g. messageFactories: { json: (messageName, payload) => ({ type: messageName, payload }) }.',
    );
  });

  it('refuses a message naming no message factory while its channel declares several', () => {
    const unnamedFactories = [{ file: 'semantics/messages/inventory.ts', line: 3, event: 'OrderConfirmed', declared: ['json', 'carrier'] }];
    const report = reportCheck({ ...clean, unnamedFactories } as unknown as CheckResult, en);

    expect(report.problems).toBe(1);
    expect(report.text).toContain('✖ 1 message names no message factory, and its channel declares several.');
    expect(report.text).toContain('    semantics/messages/inventory.ts:3   OrderConfirmed');
    expect(report.text).toContain("→ Write factory: '<name>' in its declaration, among json, carrier.");
  });

  it('refuses a message whose address is not written in plain', () => {
    const unreadEventAddresses = [{ file: 'semantics/messages/inventory.ts', line: 7, name: 'stockMoved' }];
    const report = reportCheck({ ...clean, unreadEventAddresses } as unknown as CheckResult, en);

    expect(report.problems).toBe(1);
    expect(report.text).toContain('✖ 1 message does not write its address (bus, topic, name) in plain.');
    expect(report.text).toContain('    semantics/messages/inventory.ts:7   stockMoved');
    expect(report.text).toContain('→ Write them as literals: the report, the map between services and check read them without running.');
  });

  it('refuses a domain of semantics/ that features/ has not, with its folder and the remedy', () => {
    const orphanDomains = [{ domain: 'housekeeping', directory: 'test/integration/semantics/domains/housekeeping' }];
    const report = reportCheck({ ...clean, orphanDomains } as unknown as CheckResult, en);

    expect(report.problems).toBe(1);
    expect(report.text).toContain('✖ 1 domain of semantics/ has no folder in features/: the report puts its use cases with the transverse ones.');
    expect(report.text).toContain('    test/integration/semantics/domains/housekeeping   housekeeping');
    expect(report.text).toContain('→ The domains are the folders of features/: rename one of the two folders so that they match.');
  });

  it('refuses two scenarios the report could not tell apart, with their files and the remedy', () => {
    const scenarioCollisions = [{ key: 'orders/list.feature:3|List', features: ['features/merchandiser/orders/list.feature', 'features/customer/orders/list.feature'] }];
    const report = reportCheck({ ...clean, scenarioCollisions } as unknown as CheckResult, en);

    expect(report.problems).toBe(1);
    expect(report.text).toContain('✖ 1 scenario cannot be told from another: same folder, same file name, same line, same name.');
    expect(report.text).toContain('    features/merchandiser/orders/list.feature   features/customer/orders/list.feature   List');
    expect(report.text).toContain('→ The library recognises a scenario by its folder, its file, its line and its name: rename one of the folders or one of the files.');
  });

  it('refuses a route two external APIs share on one mock server, with the systems and the remedy', () => {
    const routeOverlaps = [{ method: 'POST', path: '/oauth/token', routes: [{ system: 'catalog:products', backend: 'catalog', operation: 'getToken', method: 'POST', path: '/oauth/token', distinguishedByBody: false }, { system: 'payments:refunds', backend: 'payments', operation: 'getToken', method: 'POST', path: '/oauth/token', distinguishedByBody: false }] }];
    const report = reportCheck({ ...clean, routeOverlaps } as unknown as CheckResult, en);

    expect(report.problems).toBe(1);
    expect(report.text).toContain('✖ 1 route of two external APIs cannot be told apart on the mock server they share');
    expect(report.text).toContain('    POST /oauth/token   catalog:products.getToken · payments:refunds.getToken');
    expect(report.text).toContain('→ Give one of their backends a mount point of its own in semantic-cucumber.json');
  });

  it('refuses a mount point it cannot use, with what is wrong with it', () => {
    const mountPointProblems = [{ kind: 'neitherPathNorUrl', backend: 'catalog', at: 'catalog' }];
    const report = reportCheck({ ...clean, mountPointProblems } as unknown as CheckResult, en);

    expect(report.problems).toBe(1);
    expect(report.text).toContain('✖ 1 mount point of semantic-cucumber.json cannot be used');
    expect(report.text).toContain('    mocks.mountPoints.catalog: "catalog" is neither a path (/catalog) nor a URL (http://localhost:9092).');
  });

  it('refuses a mount point that names no backend of a declared external API, with the backends there are', () => {
    const report = reportCheck({ ...clean, unknownMountBackends: { unknown: ['catlog'], declared: ['catalog', 'payments'] } } as unknown as CheckResult, en);

    expect(report.problems).toBe(1);
    expect(report.text).toContain('✖ 1 mount point of semantic-cucumber.json names no backend of a declared external API.');
    expect(report.text).toContain('    mocks.mountPoints.catlog');
    expect(report.text).toContain('→ Write the backend of a declared external API (catalog, payments), or remove the mount point.');
  });

  it('warns of a scenario of a message that does not say which use case it tests: it counts outside their coverage', () => {
    const useCaseTagProblems = [
      { file: 'features/shipping/left.feature', line: 3, scenario: 'Live', cause: 'missing', written: [], candidates: ['mailParcelLeft', 'tellParcelLeft'] },
    ];
    const report = reportCheck({ ...clean, useCaseTagProblems } as unknown as CheckResult, en);

    expect(report.problems).toBe(1);
    expect(report.text).toContain('⚠ 1 message scenario has no @use-case tag: it is therefore attached to no use case and does not count in the coverage of your use cases\' cases.');
    expect(report.text).toContain('    features/shipping/left.feature:3   Live   (its message triggers mailParcelLeft, tellParcelLeft)');
    expect(report.text).toContain('→ Tag the scenario, or its feature, with @use-case:<the constant of the use case>.');
  });

  it('refuses a tag that names two use cases, an unknown one, one of two domains, or one the message does not trigger', () => {
    const useCaseTagProblems = [
      { file: 'f.feature', line: 2, scenario: 'Both', cause: 'conflict', written: ['a', 'b'], candidates: ['a', 'b'] },
      { file: 'f.feature', line: 6, scenario: 'Typo', cause: 'unknown', written: ['tellCustomr'], candidates: ['tellCustomer'] },
      { file: 'f.feature', line: 9, scenario: 'Twice', cause: 'ambiguous', written: ['prepare'], candidates: ['notification.prepare', 'shipping.prepare'] },
      { file: 'f.feature', line: 12, scenario: 'Other', cause: 'notTriggered', written: ['stopShipment'], candidates: ['tellCustomer'] },
    ];
    const report = reportCheck({ ...clean, useCaseTagProblems } as unknown as CheckResult, en);

    expect(report.problems).toBe(4);
    expect(report.text).toContain('✖ 1 scenario names two use cases at one level.');
    expect(report.text).toContain('    f.feature:2   Both   @use-case:a, @use-case:b');
    expect(report.text).toContain('→ A scenario tests one use case: keep one, or write a scenario per use case.');
    expect(report.text).toContain('✖ 1 scenario names a use case nothing declares.');
    expect(report.text).toContain('    f.feature:6   Typo   @use-case:tellCustomr   (its message triggers tellCustomer)');
    expect(report.text).toContain('✖ 1 scenario names a use case two domains hold.');
    expect(report.text).toContain('    f.feature:9   Twice   @use-case:prepare   (write notification.prepare or shipping.prepare)');
    expect(report.text).toContain('✖ 1 scenario names a use case its message does not trigger.');
    expect(report.text).toContain('    f.feature:12   Other   @use-case:stopShipment   (its message triggers tellCustomer)');
  });

  it('refuses a step that plays a use case of several triggers without saying which, or by a name it cannot read', () => {
    const triggerProblems = [
      { file: 'steps/orders.steps.ts', line: 3, useCase: 'listOrders', cause: 'missing', triggers: ['v1', 'v2'] },
      { file: 'steps/orders.steps.ts', line: 5, useCase: 'listOrders', cause: 'unread', written: "api === 'new' ? 'v2' : 'v1'", triggers: ['v1', 'v2'] },
      { file: 'features/list-orders.feature', line: 9, useCase: 'listOrders', cause: 'unknown', written: 'V3', triggers: ['v1', 'v2'] },
    ];
    const report = reportCheck({ ...clean, triggerProblems } as unknown as CheckResult, en);

    expect(report.problems).toBe(3);
    expect(report.text).toContain('✖ 1 step plays a use case of several triggers without saying which.');
    expect(report.text).toContain('    steps/orders.steps.ts:3   listOrders   (v1, v2)');
    expect(report.text).toContain("→ Write .by('<trigger>'), or .by(<placeholder>) to take it from the phrase.");
    expect(report.text).toContain('✖ 1 step chooses its trigger by an expression the analysis cannot read.');
    expect(report.text).toContain("    steps/orders.steps.ts:5   listOrders   .by(api === 'new' ? 'v2' : 'v1')");
    expect(report.text).toContain('✖ 1 trigger is not one the use case declares.');
    expect(report.text).toContain('    features/list-orders.feature:9   listOrders   V3   (v1, v2)');
  });

  it('says what a step without definition leads to, and what to do', () => {
    const unmatched = [{ occurrence: { text: 'a mail is sent', feature: 'features/stock.feature', line: 14 }, unknownTypes: [] }];
    const report = reportCheck({ ...clean, unmatched } as unknown as CheckResult, en).text;

    expect(report).toContain(
      ['⚠ 1 step has no definition: Cucumber will report it undefined.', '    features/stock.feature:14   a mail is sent', '  → Write the missing step definitions.'].join('\n'),
    );
  });

  // 064: what only a run shows, said by check too, dated; never counted as a problem.
  it('adds the last run and the notes of the model, without counting them as problems', () => {
    const report = reportCheck(clean, en, [], {
      unmeasuredSystems: ['stockCache'],
      toMigrate: { count: 3, total: 10, byReason: [{ reason: 'classicStep', count: 2 }, { reason: 'severalActs', count: 1 }] },
      lastRun: ['From the last run (today, 10 scenarios)', '', '⚠ 1 scenario mocks an API call that never happens: …'],
    });

    expect(report.problems).toBe(0);
    expect(report.text).toContain('ℹ 1 declared system no Then measures: stockCache');
    expect(report.text).toContain('ℹ 3 of 10 scenarios to migrate:\n  - 2 with classic steps: the library cannot tell what they do\n  - 1 with several Whens');
    expect(report.text).toContain('From the last run (today, 10 scenarios)');
    expect(report.text).not.toContain('No run yet');
  });

  // 155: the scenarios of several acts run and count in the verdict, never in a coverage; check names them.
  it('names the scenarios that play several acts, at the act too many, without counting them as problems', () => {
    const report = reportCheck(clean, en, [], {
      severalActs: [{ place: 'features/orders.feature:14', text: 'the customer lists their orders' }],
    });

    expect(report.problems).toBe(0);
    expect(report.text).toContain(
      [
        'ℹ 1 scenario has several Whens: the library cannot attribute its effects to a single When, and it enters no coverage statistic.',
        '    features/orders.feature:14   the customer lists their orders',
        '  → Keep a single When and turn what the Whens before it set up into a Given.',
      ].join('\n'),
    );
  });

  it('gives a front the remedies of a front for the gestures it plays beside a use case', () => {
    const report = reportCheck(clean, en, [], { severalActs: [{ place: 'features/cart.feature:9', text: 'the customer removes Desk lamp from the cart' }], severalActsOnAFront: true });

    expect(report.text).toContain(
      '  → Put in the use case the gestures that complete it, check what the gestures went to see by reading the screen in a Then, or make a scenario of each When.',
    );
  });

  it('says that a run would show more when none was played', () => {
    expect(reportCheck(clean, en).text).toContain('ℹ No run yet. After a semantic-cucumber run, check also reports');
  });

  it('names each former body no scenario plays any more, and says to remove it', () => {
    const report = reportCheck(
      { ...clean, unusedLegacyBodies: [{ source: 'the {customer} email is unconfirmed', file: 'steps/user.steps.ts', line: 135 }] } as CheckResult,
      en,
    ).text;

    expect(report).toContain('steps/user.steps.ts:135  the {customer} email is unconfirmed');
    expect(report).toContain('Remove the .forLegacyScenarios(…) call');
  });

  // « no mismatch » after two lists of problems read as all clear.
  it('ends on a line that counts what it printed, and says when there is nothing', () => {
    const unmatched = [{ occurrence: { text: 'a stock alert mail is sent', feature: 'features/stock.feature', line: 14 }, unknownTypes: [] }];
    const report = reportCheck({ ...clean, unmatched } as unknown as CheckResult, en, [{ text: '⚠ generated types are stale', summary: 'generated types out of date' }]);

    expect(report.problems).toBe(2);
    expect(report.text.split('\n').at(-2)).toBe('⚠ 2 problems: 1 step without definition, generated types out of date.');
    expect(reportCheck(clean, en).text.split('\n').at(-2)).toBe('✔ No problem in the analysis.');
  });

  // A suite not migrated yet is not a clean one.
  it('says a suite has no semantic step yet, rather than that nothing is wrong', () => {
    const report = reportCheck({ ...clean, models: [{ semanticSteps: 0 }, { semanticSteps: 0 }] } as unknown as CheckResult, en);

    expect(report.text).toBe(['Checked 2 .feature files: 12 steps, 4 definitions.', 'No semantic step yet: nothing to analyse.', 'Start with semantic-cucumber init.'].join('\n'));
  });

  it('sends to no init a suite that already has one, and says to write a first semantic step', () => {
    const report = reportCheck({ ...clean, models: [{ semanticSteps: 0 }], editor: { declarations: [classicDefinition], infra: initCalled } } as unknown as CheckResult, en, [], { initFile: 'semantics/init.ts' });

    expect(report.text).toBe(
      ['Checked 2 .feature files: 12 steps, 4 definitions.', 'No semantic step yet: nothing to analyse.', 'semantics/init.ts is ready. Write a first step definition with an operation of the library, such as When.ActorPerforms.'].join('\n'),
    );
  });

  // A phrase shared through .forLegacyScenarios plays its former body until its scenario is migrated: zero steps played is then the start of a migration.
  it('says the semantic definitions written when no scenario plays one yet, with the scenarios left to migrate', () => {
    const midMigration = { ...clean, models: [{ semanticSteps: 0 }], editor: { declarations: [semanticDefinition, semanticDefinition, semanticDefinition, classicDefinition], infra: initCalled } } as unknown as CheckResult;
    const toMigrate = { count: 13, total: 13, byReason: [{ reason: 'classicStep' as const, count: 13 }] };

    const report = reportCheck(midMigration, en, [], { toMigrate });

    expect(report.text.split('\n')).toEqual([
      'Checked 2 .feature files: 12 steps, 4 definitions.',
      '',
      'ℹ 3 semantic definitions are written, and no scenario plays one yet.',
      '  → The library counts a step as semantic when a scenario uses the phrase of one of these definitions. In a scenario that keeps a classic step, it plays the former body of a phrase shared through .forLegacyScenarios.',
      '',
      'ℹ 13 of 13 scenarios to migrate:',
      '  - 13 with classic steps: the library cannot tell what they do',
      '',
      'ℹ No run yet. After a semantic-cucumber run, check also reports the changes no effect phrase checks and the stubs never called.',
      '',
      '✔ No problem in the analysis.',
      'Details in the report: semantic-cucumber report',
    ]);
    expect(report.problems).toBe(0);
  });

  // The stubs a run left uncalled do not wait for a scenario to be migrated: the end of the run sends here for them.
  it('still shows what the last run found, and the problems of the analysis, while no scenario plays a semantic step', () => {
    const midMigration = { ...clean, models: [{ semanticSteps: 0 }], unmatched: [{ occurrence: { text: 'the order is shipped', feature: 'features/orders.feature', line: 7 }, unknownTypes: [] }], editor: { declarations: [semanticDefinition], infra: initCalled } } as unknown as CheckResult;

    const report = reportCheck(midMigration, en, [], { lastRun: ['⚠ 1 scenario sets up a stub the service never called, from its setup to the end of the scenario.'] });

    expect(report.text).toContain('ℹ 1 semantic definition is written, and no scenario plays it yet.');
    expect(report.text).toContain('⚠ 1 scenario sets up a stub the service never called, from its setup to the end of the scenario.');
    expect(report.text).toContain('⚠ 1 problem: 1 step without definition.');
    expect(report.text).not.toContain('✔ Roles');
  });

  it('shows what it refuses in a suite with no semantic step yet, since the refusal fails the command', () => {
    const orphanDomains = [{ domain: 'billing', directory: 'semantics/domains/billing' }];
    const report = reportCheck({ ...clean, models: [{ semanticSteps: 0 }], orphanDomains } as unknown as CheckResult, en);

    expect(report.text).toContain('semantics/domains/billing   billing');
    expect(report.text).not.toContain('No semantic step yet');
  });
});

// The reader of a CI log sorts its lines by their mark: a cross on what lets check through sent them after a failure.
describe('the cross of check', () => {
  const undefinedStep = { ...clean, unmatched: [{ occurrence: { text: 'a mail is sent', feature: 'features/stock.feature', line: 14 }, unknownTypes: [] }] } as unknown as CheckResult;
  const orphanDomain = { ...clean, orphanDomains: [{ domain: 'billing', directory: 'test/integration/semantics/domains/billing' }] } as unknown as CheckResult;

  it('marks no line while check lets the suite through, its verdict a warning as its problems are', () => {
    const report = reportCheck(undefinedStep, en);

    expect(refusedByCheck(undefinedStep)).toBe(false);
    expect(report.text).not.toContain('✖');
    expect(report.text.split('\n').at(-2)).toBe('⚠ 1 problem: 1 step without definition.');
  });

  it('marks the verdict of the same problems under --strict, where any of them makes check fail', () => {
    expect(reportCheck(undefinedStep, en, [], { strict: true }).text.split('\n').at(-2)).toBe('✖ 1 problem: 1 step without definition.');
  });

  it('marks the problem check refuses and its verdict, strict or not', () => {
    const report = reportCheck(orphanDomain, en);

    expect(refusedByCheck(orphanDomain)).toBe(true);
    expect(report.text).toMatch(/^✖ 1 domain of semantics\//m);
    expect(report.text.split('\n').at(-2)).toMatch(/^✖ 1 problem: /);
  });
});
