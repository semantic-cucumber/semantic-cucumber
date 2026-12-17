import { describe, expect, it } from 'vitest';
import type { CheckResult } from '../../../../../src/model/check';
import type { ScenarioRun } from '../../../../../src/model/facts/run/execution';
import { actorSetting } from '../../../actor-setting';
import { buildReportModel } from '../../../../../src/model/judgements/project/model';
import type { ScenarioModel } from '../../../../../src/model/scenario-model';
import { scenarioKey } from '../../../../../src/vocabulary/scenario-identity';

const FEATURE = 'test/integration/features/order/x.feature';

function scenario(over: Partial<ScenarioModel> & { readonly scenario: string; readonly line: number }): ScenarioModel {
  return {
    feature: FEATURE,
    actors: [],
    actions: [],
    outcomes: [],
    entities: [],
    actorSettings: [],
    resourceScope: [],
    resourceScopeExplicit: false,
    writes: [],
    dependencies: [],
    ...over,
    key: scenarioKey(FEATURE, over.line, over.scenario),
  };
}

const refusing = [{ text: 'they are refused', role: 'outcome', semantic: true, operation: 'Result', expectsRefusal: true }] as never;
const cancelOrder = { name: 'cancelOrder', description: 'Cancel an order', routes: [], ui: { access: 'authenticated', pages: ['OrderPage'] } };
const browseProducts = { name: 'browseProducts', description: 'Browse the products', routes: [], ui: { access: 'public', pages: ['CatalogPage'] } };
const signIn = { name: 'signIn', description: 'Sign in', routes: [], ui: { access: 'login', pages: ['SignInPage'] } };
const ACTOR_KINDS = { customer: 'human', visitor: 'anonymous' } as const;

function reportOf(models: ScenarioModel[], actions: unknown[], runs?: ScenarioRun[]) {
  const result = { models, actions, featureFiles: 0, stepFiles: 0, actorKinds: ACTOR_KINDS } as unknown as CheckResult;
  return buildReportModel(result, runs === undefined ? {} : { runs });
}

function runOf(model: ScenarioModel, over: Partial<ScenarioRun> = {}): ScenarioRun {
  return { feature: model.feature, scenario: model.scenario, line: model.line, status: 'passed', durationMs: 1, ...over };
}

// The images of a screen place each act within the use case playing; the scenario's acts do not.
function imagesOf(useCase: string, act: { actor: string; authenticated: boolean; throughSignIn?: true }): ScenarioRun['replay'] {
  return [{ step: 1, url: 'http://localhost/app', useCase, act }] as never;
}

function entryOf(report: ReturnType<typeof buildReportModel>, description: string) {
  return report.actions.find((action) => action.name === description);
}

describe('the rights of a use case of the screen', () => {
  it('allows the actor who played it through and passed, a screen having no status code to tell it', () => {
    const nominal = scenario({ scenario: 'cancels', line: 1, actors: ['customer'], actions: ['Cancel an order'] });

    const report = reportOf([nominal], [cancelOrder], [runOf(nominal)]);

    expect(entryOf(report, 'Cancel an order')?.rights).toEqual([{ actor: 'customer', grant: 'allowed', reason: null }]);
  });

  it('concludes nothing of the actor whose only play met a business refusal, which a back answers with a 422', () => {
    const refusedOnBusinessGrounds = [{ text: 'the cancellation is refused', role: 'outcome', semantic: true, operation: 'Fact', businessRefusal: true }] as never;
    const refused = scenario({ scenario: 'too late', line: 1, actors: ['customer'], actions: ['Cancel an order'], gherkin: refusedOnBusinessGrounds });

    const report = reportOf([refused], [cancelOrder], [runOf(refused)]);

    expect(entryOf(report, 'Cancel an order')?.rights).toEqual([{ actor: 'customer', grant: 'inconclusive', reason: null }]);
  });

  it('refuses on authentication grounds the actor a passed refusal sent away signed out', () => {
    const refused = scenario({ scenario: 'signed out', line: 1, actors: ['visitor'], actions: ['Cancel an order'], gherkin: refusing });

    const report = reportOf([refused], [cancelOrder], [runOf(refused, { refusal: { kind: 'unauthenticated' } })]);

    expect(entryOf(report, 'Cancel an order')?.rights).toEqual([{ actor: 'visitor', grant: 'refused', reason: 'auth' }]);
  });

  it('puts a forbidden refusal down to the role only when the scenario set the roles on purpose', () => {
    const bare = scenario({ scenario: 'no role', line: 1, actors: ['customer'], actions: ['Cancel an order'], gherkin: refusing });
    const withRoles = scenario({ scenario: 'reader', line: 2, actors: ['clerk'], actions: ['Cancel an order'], gherkin: refusing, actorSettings: [actorSetting('clerk', { roles: ['reader'], rolesExplicit: true })] });
    const forbidden = { refusal: { kind: 'forbidden' as const } };

    const report = reportOf([bare, withRoles], [cancelOrder], [runOf(bare, forbidden), runOf(withRoles, forbidden)]);

    expect(entryOf(report, 'Cancel an order')?.rights).toEqual([
      { actor: 'clerk', grant: 'refused', reason: 'role' },
      { actor: 'customer', grant: 'refused', reason: null },
    ]);
  });

  it('stays allowed despite a refusal when another state of the same actor got through, and keeps the refusal beside the right', () => {
    const nominal = scenario({ scenario: 'cancels', line: 1, actors: ['customer'], actions: ['Cancel an order'] });
    const refused = scenario({ scenario: 'shipped', line: 2, actors: ['customer'], actions: ['Cancel an order'], gherkin: refusing, actorSettings: [actorSetting('customer', { facts: ['shipped'] })] });

    const report = reportOf([nominal, refused], [cancelOrder], [runOf(nominal), runOf(refused, { refusal: { kind: 'forbidden' } })]);

    expect(entryOf(report, 'Cancel an order')?.rights).toEqual([{ actor: 'customer', grant: 'allowed', reason: null, refusedElsewhere: [{ code: '403', reason: null }] }]);
  });

  it('keeps beside an allowed right no refusal a scenario wrote and no run proved', () => {
    const nominal = scenario({ scenario: 'cancels', line: 1, actors: ['customer'], actions: ['Cancel an order'] });
    const refused = scenario({ scenario: 'shipped', line: 2, actors: ['customer'], actions: ['Cancel an order'], gherkin: refusing, actorSettings: [actorSetting('customer', { facts: ['shipped'] })] });

    const report = reportOf([nominal, refused], [cancelOrder], [runOf(nominal), runOf(refused, { status: 'failed' })]);

    expect(entryOf(report, 'Cancel an order')?.rights?.[0]?.refusedElsewhere).toBeUndefined();
  });

  it('proves no right by a scenario that failed or did not play, and keeps the right it expects as not proven', () => {
    const failed = scenario({ scenario: 'cancels', line: 1, actors: ['customer'], actions: ['Cancel an order'] });
    const skipped = scenario({ scenario: 'signed out', line: 2, actors: ['visitor'], actions: ['Cancel an order'], gherkin: refusing });

    const report = reportOf([failed, skipped], [cancelOrder], [runOf(failed, { status: 'failed' }), runOf(skipped, { status: 'skipped' })]);

    expect(entryOf(report, 'Cancel an order')?.rights).toEqual([
      { actor: 'customer', grant: 'unproven', reason: null, expected: { grant: 'allowed', reason: null }, unproven: 'failed' },
      { actor: 'visitor', grant: 'unproven', reason: null, expected: { grant: 'refused', reason: 'auth' }, unproven: 'notPlayed' },
    ]);
  });

  it('raises no access signal for a visitor on a reserved screen whose scenario failed: nothing passed', () => {
    const visitorCancels = scenario({ scenario: 'visitor cancels', line: 1, actors: ['visitor'], actions: ['Cancel an order'] });

    const report = reportOf([visitorCancels], [cancelOrder], [runOf(visitorCancels, { status: 'failed' })]);

    expect(entryOf(report, 'Cancel an order')?.accessSignal).toBeUndefined();
  });

  it('tells an outage never met apart, the grid and the right reading one rule even when the scenario failed', () => {
    const neverMet = scenario({
      scenario: 'orders down',
      line: 1,
      actors: ['customer'],
      actions: ['Cancel an order'],
      dependencies: [{ name: 'orders.cancel', system: 'orders', failing: true, family: 'partner' }],
    });

    const report = reportOf([neverMet], [cancelOrder], [runOf(neverMet, { status: 'failed' })]);

    expect(entryOf(report, 'Cancel an order')?.uiCases?.find((entry) => entry.kind === 'outage')?.proof).toBe('notPlayed');
    expect(entryOf(report, 'Cancel an order')?.rights[0]).toMatchObject({ grant: 'unproven', unproven: 'outageNeverMet' });
  });

  it('reads what is written when no run judges it, as the cases of the use case do', () => {
    const nominal = scenario({ scenario: 'cancels', line: 1, actors: ['customer'], actions: ['Cancel an order'] });

    const report = reportOf([nominal], [cancelOrder]);

    expect(entryOf(report, 'Cancel an order')?.rights).toEqual([{ actor: 'customer', grant: 'allowed', reason: null }]);
  });

  it('refuses on authentication grounds a sign-in whose credentials were refused', () => {
    const wrongPassword = scenario({ scenario: 'wrong password', line: 1, actors: ['customer'], actions: ['Sign in'], gherkin: refusing });

    const report = reportOf([wrongPassword], [signIn], [runOf(wrongPassword)]);

    expect(entryOf(report, 'Sign in')?.rights).toEqual([{ actor: 'customer', grant: 'refused', reason: 'auth' }]);
  });

  it('concludes nothing of the right from an API put down alone', () => {
    const ordersDown = scenario({
      scenario: 'orders down',
      line: 1,
      actors: ['customer'],
      actions: ['Cancel an order'],
      dependencies: [{ name: 'orders.cancel', system: 'orders', failing: true, family: 'partner', key: 'orders:cancel' }],
    });
    const metTheOutage = { outages: [{ system: 'orders', met: ['orders:cancel'] }] };

    const report = reportOf([ordersDown], [cancelOrder], [runOf(ordersDown, metTheOutage)]);

    expect(entryOf(report, 'Cancel an order')?.rights).toEqual([{ actor: 'customer', grant: 'inconclusive', reason: null }]);
  });

  it('counts no outage the run never met, as the cases of the use case do not, and says the outage was never met', () => {
    const neverMet = scenario({
      scenario: 'orders down',
      line: 1,
      actors: ['customer'],
      actions: ['Cancel an order'],
      dependencies: [{ name: 'orders.cancel', system: 'orders', failing: true, family: 'partner' }],
    });

    const report = reportOf([neverMet], [cancelOrder], [runOf(neverMet)]);

    expect(entryOf(report, 'Cancel an order')?.rights).toEqual([
      { actor: 'customer', grant: 'unproven', reason: null, expected: { grant: 'inconclusive', reason: null }, unproven: 'outageNeverMet' },
    ]);
  });

  it('reads an outage written when no run judges it, as the cases of the use case do', () => {
    const ordersDown = scenario({
      scenario: 'orders down',
      line: 1,
      actors: ['customer'],
      actions: ['Cancel an order'],
      dependencies: [{ name: 'orders.cancel', system: 'orders', failing: true, family: 'partner' }],
    });

    const report = reportOf([ordersDown], [cancelOrder]);

    expect(entryOf(report, 'Cancel an order')?.uiCases?.find((entry) => entry.kind === 'outage')?.covered).toBe(true);
    expect(entryOf(report, 'Cancel an order')?.rights).toEqual([{ actor: 'customer', grant: 'inconclusive', reason: null }]);
  });

  it('tells on the sheet what the cases of the use case prove: a refusal proven, a nominal play that failed', () => {
    const failed = scenario({ scenario: 'cancels', line: 1, actors: ['customer'], actions: ['Cancel an order'] });
    const refused = scenario({ scenario: 'shipped', line: 2, actors: ['customer'], actions: ['Cancel an order'], gherkin: refusing, actorSettings: [actorSetting('customer', { facts: ['shipped'] })] });

    const report = reportOf([failed, refused], [cancelOrder], [runOf(failed, { status: 'failed' }), runOf(refused, { refusal: { kind: 'forbidden' } })]);
    const covered = (kind: string) => entryOf(report, 'Cancel an order')?.uiCases?.find((entry) => entry.kind === kind)?.covered;

    expect([covered('nominal'), covered('forbidden')]).toEqual([false, true]);
    expect(entryOf(report, 'Cancel an order')?.rights).toEqual([{ actor: 'customer', grant: 'refused', reason: null }]);
  });

  it('asks about a reserved screen a visitor without credentials got through', () => {
    const visitorCancels = scenario({ scenario: 'visitor cancels', line: 1, actors: ['visitor'], actions: ['Cancel an order'] });

    const report = reportOf([visitorCancels], [cancelOrder], [runOf(visitorCancels)]);

    expect(entryOf(report, 'Cancel an order')?.accessSignal).toBe('openWithoutToken');
  });

  it('takes a screen that declares no access for a reserved one, and asks about a visitor it let through', () => {
    const undeclared = { name: 'cancelOrder', description: 'Cancel an order', routes: [], ui: { pages: ['OrderPage'] } };
    const visitorCancels = scenario({ scenario: 'visitor cancels', line: 1, actors: ['visitor'], actions: ['Cancel an order'] });

    const report = reportOf([visitorCancels], [undeclared], [runOf(visitorCancels)]);

    expect(entryOf(report, 'Cancel an order')?.accessSignal).toBe('openWithoutToken');
  });

  it('asks nothing about a visitor who got in through the sign-in under test', () => {
    const signedInByTheForm = scenario({ scenario: 'signs in then cancels', line: 1, actors: ['visitor'], actions: ['Cancel an order'] });
    const replay = imagesOf('Cancel an order', { actor: 'visitor', authenticated: true, throughSignIn: true });

    const report = reportOf([signedInByTheForm], [cancelOrder], [runOf(signedInByTheForm, { acts: [{ actor: 'visitor', authenticated: false }], replay })]);

    expect(entryOf(report, 'Cancel an order')?.accessSignal).toBeUndefined();
  });

  it('credits no right to an actor who got in through a sign-in under test, an identity nobody declared', () => {
    const signedInByTheForm = scenario({ scenario: 'signs in then cancels', line: 1, actors: ['visitor'], actions: ['Cancel an order'] });
    const replay = imagesOf('Cancel an order', { actor: 'visitor', authenticated: true, throughSignIn: true });

    const report = reportOf([signedInByTheForm], [cancelOrder], [runOf(signedInByTheForm, { acts: [{ actor: 'visitor', authenticated: false }], replay })]);

    expect(entryOf(report, 'Cancel an order')?.rights).toEqual([{ actor: 'visitor', grant: 'unknown', reason: null }]);
  });

  it('credits no right to a human actor whose images of the use case presented nothing, and asks about the reserved screen', () => {
    const presentsNothing = scenario({ scenario: 'cancels without credentials', line: 1, actors: ['customer'], actions: ['Cancel an order'] });
    const replay = imagesOf('Cancel an order', { actor: 'customer', authenticated: false });

    const report = reportOf([presentsNothing], [cancelOrder], [runOf(presentsNothing, { acts: [{ actor: 'customer', authenticated: false }], replay })]);

    expect(entryOf(report, 'Cancel an order')?.rights).toEqual([{ actor: 'customer', grant: 'unknown', reason: null }]);
    expect(entryOf(report, 'Cancel an order')?.accessSignal).toBe('openWithoutToken');
  });

  it('keeps the refusal a human actor presenting nothing was sent away with, a reserved screen proving what it declares', () => {
    const signedOut = scenario({ scenario: 'signed out', line: 1, actors: ['customer'], actions: ['Cancel an order'], gherkin: refusing });

    const report = reportOf([signedOut], [cancelOrder], [runOf(signedOut, { acts: [{ actor: 'customer', authenticated: false }], refusal: { kind: 'unauthenticated' } })]);

    expect(entryOf(report, 'Cancel an order')?.rights).toEqual([{ actor: 'customer', grant: 'refused', reason: 'auth' }]);
  });

  it('reads the acts of the scenario when no image was kept, a run without replay measuring them all the same', () => {
    const presentsNothing = scenario({ scenario: 'cancels without credentials', line: 1, actors: ['customer'], actions: ['Cancel an order'] });

    const report = reportOf([presentsNothing], [cancelOrder], [runOf(presentsNothing, { acts: [{ actor: 'customer', authenticated: false }] })]);

    expect(entryOf(report, 'Cancel an order')?.rights).toEqual([{ actor: 'customer', grant: 'unknown', reason: null }]);
    expect(entryOf(report, 'Cancel an order')?.accessSignal).toBe('openWithoutToken');
  });

  it('keeps the right of a human actor who presented credentials while the use case played, whatever it presented before', () => {
    const signedInLater = scenario({ scenario: 'cancels signed in', line: 1, actors: ['customer'], actions: ['Cancel an order'] });
    const acts = [{ actor: 'customer', authenticated: false }, { actor: 'customer', authenticated: true }];
    const replay = imagesOf('Cancel an order', { actor: 'customer', authenticated: true });

    const report = reportOf([signedInLater], [cancelOrder], [runOf(signedInLater, { acts, replay })]);

    expect(entryOf(report, 'Cancel an order')?.rights).toEqual([{ actor: 'customer', grant: 'allowed', reason: null }]);
    expect(entryOf(report, 'Cancel an order')?.accessSignal).toBeUndefined();
  });

  it('keeps the right of a human actor on a public screen, where presenting nothing is what it declares', () => {
    const presentsNothing = scenario({ scenario: 'browses without credentials', line: 1, actors: ['customer'], actions: ['Browse the products'] });

    const report = reportOf([presentsNothing], [browseProducts], [runOf(presentsNothing, { acts: [{ actor: 'customer', authenticated: false }] })]);

    expect(entryOf(report, 'Browse the products')?.rights).toEqual([{ actor: 'customer', grant: 'allowed', reason: null }]);
    expect(entryOf(report, 'Browse the products')?.accessSignal).toBeUndefined();
  });

  it('credits only the actor who played the use case, not the others of the scenario', () => {
    const twoActors = scenario({
      scenario: 'the clerk cancels',
      line: 1,
      actors: ['customer', 'clerk'],
      actions: ['Cancel an order'],
      performances: [{ actor: 'clerk', action: 'Cancel an order' }],
    });

    const report = reportOf([twoActors], [cancelOrder], [runOf(twoActors)]);

    expect(entryOf(report, 'Cancel an order')?.rights.map((right) => [right.actor, right.grant])).toEqual([['clerk', 'allowed']]);
  });

  it('raises no access question for a visitor who gets through a public use case or a sign-in', () => {
    const browses = scenario({ scenario: 'browses', line: 1, actors: ['visitor'], actions: ['Browse the products'] });
    const signsIn = scenario({ scenario: 'signs in', line: 2, actors: ['visitor'], actions: ['Sign in'] });

    const report = reportOf([browses, signsIn], [browseProducts, signIn], [runOf(browses), runOf(signsIn)]);

    expect(entryOf(report, 'Browse the products')?.rights).toEqual([{ actor: 'visitor', grant: 'allowed', reason: null }]);
    expect(entryOf(report, 'Browse the products')?.accessSignal).toBeUndefined();
    expect(entryOf(report, 'Sign in')?.accessSignal).toBeUndefined();
    expect(report.synthesis.questions).toEqual([]);
  });

  it('keeps the rights of a use case answered by HTTP read from its status codes', () => {
    const placeOrder = { name: 'placeOrder', description: 'Place an order', routes: [{ method: 'POST', path: '/orders' }], access: 'authenticated' };
    const refused = scenario({ scenario: 'refused', line: 1, actors: ['customer'], actions: ['Place an order'], outcomes: ['403'], gherkin: refusing });

    const report = reportOf([refused], [placeOrder], [runOf(refused)]);

    expect(entryOf(report, 'Place an order')?.rights).toEqual([{ actor: 'customer', grant: 'refused', reason: null }]);
  });
});
