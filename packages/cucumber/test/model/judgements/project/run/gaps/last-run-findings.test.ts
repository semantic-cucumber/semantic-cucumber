import { describe, expect, it } from 'vitest';
import type { ScenarioRun } from '../../../../../../src/model/facts/run/execution';
import type { ScopeFinding } from '../../../../../../src/model/judgements/project/cases/scope-reading';
import { lastRunFindings } from '../../../../../../src/model/judgements/project/run/gaps/last-run-findings';

const run = (scenario: string, extra: Partial<ScenarioRun> = {}): ScenarioRun => ({ feature: 'orders.feature', line: 1, scenario, status: 'passed', ...extra }) as unknown as ScenarioRun;
const defaultWayOfTheCart = (): string => 'the address';
const effectOnTheCart = { silentEffects: [{ system: 'db:shop.cart' }] as never };
const productsNeverRead = { uncalledStubs: ['catalog:products:read'] };

describe('what the last run found, for check to repeat it', () => {
  it('keeps the unchecked changes of passed scenarios only, each system once, and the stubs never called', () => {
    const findings = lastRunFindings(
      [
        run('Create a shipment', { silentEffects: [{ system: 'db:shipment' }, { system: 'db:shipment' }] as never }),
        run('Cancel an order', { status: 'failed', silentEffects: [{ system: 'db:orders' }] as never }),
        run('Remind the customer', { uncalledStubs: ['customers:profiles:readCustomer'] }),
      ],
      [{ scenario: 'Approve another order', feature: 'f', reading: 'possibleLeak' } as ScopeFinding],
      defaultWayOfTheCart,
    );

    expect(findings.unverifiedEffects).toEqual([{ scenario: 'Create a shipment', names: ['db:shipment'] }]);
    expect(findings.uncalledStubs).toEqual([{ scenario: 'Remind the customer', names: ['customers:profiles:readCustomer'] }]);
    expect(findings.leaks).toEqual(['Approve another order']);
  });


  it('counts the scenarios, each once whatever its ways, and those that did not pass, a skipped one among them', () => {
    const played = (scenario: string, line: number, status: string) => ({ feature: 'orders.feature', line, scenario, status }) as unknown as ScenarioRun;
    const findings = lastRunFindings(
      [played('Place an order', 3, 'passed'), played('Place an order · via the legacy route', 3, 'passed'), played('Cancel an order', 9, 'failed'), played('Hide an order', 14, 'skipped')],
      [],
      defaultWayOfTheCart,
    );

    expect(findings).toMatchObject({ scenarios: 3, notPassed: 2 });
  });

  // The default plan replays a way in one scenario only: the others ran once, and that one twice.
  it('names a scenario once when each of its ways left the same gap, and the others played once as they are', () => {
    const findings = lastRunFindings(
      [
        run('Add a product to the cart', { line: 3, ...effectOnTheCart }),
        run('Add a product to the cart · via the Cart tab', { line: 3, ...effectOnTheCart }),
        run('Empty the cart', { line: 9, ...effectOnTheCart }),
        run('Remove a product from the cart', { line: 14 }),
      ],
      [],
      defaultWayOfTheCart,
    );

    expect(findings.unverifiedEffects).toEqual([
      { scenario: 'Add a product to the cart', names: ['db:shop.cart'] },
      { scenario: 'Empty the cart', names: ['db:shop.cart'] },
    ]);
  });

  it('names the ways a gap showed in when the other ways of the scenario did not leave it, its default way by its name', () => {
    const onlyThroughTheTab = lastRunFindings(
      [run('Add a product to the cart', { line: 3 }), run('Add a product to the cart · via the Cart tab', { line: 3, ...productsNeverRead })],
      [],
      defaultWayOfTheCart,
    );
    const onlyByDefault = lastRunFindings(
      [run('Add a product to the cart', { line: 3, ...productsNeverRead }), run('Add a product to the cart · via the Cart tab', { line: 3 })],
      [],
      defaultWayOfTheCart,
    );

    expect(onlyThroughTheTab.uncalledStubs).toEqual([
      { scenario: 'Add a product to the cart', names: ['catalog:products:read'], ways: ['the Cart tab'], waysOfNames: { 'catalog:products:read': ['the Cart tab'] } },
    ]);
    expect(onlyByDefault.uncalledStubs).toEqual([
      { scenario: 'Add a product to the cart', names: ['catalog:products:read'], ways: ['the address'], waysOfNames: { 'catalog:products:read': ['the address'] } },
    ]);
  });

  // A way that failed stopped before its checks: it says nothing of the gap, and names no way apart.
  it('names no way when the other way of the scenario failed before its gap could be read', () => {
    const findings = lastRunFindings(
      [run('Add a product to the cart', { line: 3, ...effectOnTheCart }), run('Add a product to the cart · via the Cart tab', { line: 3, status: 'failed', ...effectOnTheCart })],
      [],
      defaultWayOfTheCart,
    );

    expect(findings.unverifiedEffects).toEqual([{ scenario: 'Add a product to the cart', names: ['db:shop.cart'] }]);
  });

  it('names the ways of each system left unchecked, while the scenario left one in each of its ways', () => {
    const findings = lastRunFindings(
      [
        run('Add a product to the cart', { line: 3, silentEffects: [{ system: 'db:shop.cart' }, { system: 'db:shop.stock' }] as never }),
        run('Add a product to the cart · via the Cart tab', { line: 3, silentEffects: [{ system: 'db:shop.cart' }, { system: 'dom:layout::toasts' }] as never }),
      ],
      [],
      defaultWayOfTheCart,
    );

    expect(findings.unverifiedEffects).toEqual([
      {
        scenario: 'Add a product to the cart',
        names: ['db:shop.cart', 'db:shop.stock', 'dom:layout::toasts'],
        waysOfNames: { 'db:shop.stock': ['the address'], 'dom:layout::toasts': ['the Cart tab'] },
      },
    ]);
  });

  // The report details the reference stack only: the end of the run and check read the same runs.
  it('reads the reference stack only, as the report does, and names no way for a gap of another stack', () => {
    const findings = lastRunFindings(
      [run('Add a product to the cart', { line: 3, stack: 'postgres' }), run('Add a product to the cart', { line: 3, stack: 'mongo', ...productsNeverRead })],
      [],
      defaultWayOfTheCart,
    );

    expect(findings.uncalledStubs).toEqual([]);
  });
});
