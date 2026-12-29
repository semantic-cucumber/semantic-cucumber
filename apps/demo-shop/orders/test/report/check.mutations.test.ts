import * as fs from 'node:fs';
import * as path from 'node:path';

import { describe, expect, it } from 'vitest';

import { replaceForOneRun } from '../../../../../tools/report-mutations/mutation-files';
import { checkAlone } from '../../../../../tools/report-mutations/suite-run';

// `check` reads the sources without a run: each mutant is checked alone, its files back as they were right after.
const orders = path.resolve(__dirname, '../..');
const integration = path.join(orders, 'test/integration');

function checkedWith(file: string, from: string, to: string): ReturnType<typeof checkAlone> {
  const changed = path.join(integration, file);
  const text = fs.readFileSync(changed, 'utf8');
  if (!text.includes(from)) throw new Error(`The mutant no longer finds ${from} in ${file}.`);
  const mutant = replaceForOneRun(changed, text.replace(from, to));
  try {
    return checkAlone(orders);
  } finally {
    mutant.restore();
  }
}

const lineOf = (file: string, written: string) => fs.readFileSync(path.join(integration, file), 'utf8').split('\n').findIndex((line) => line.includes(written)) + 1;

describe('check, on what it refuses', () => {
  it('lets the suite as written through', () => {
    expect(checkAlone(orders).refused).toBe(false);
  });

  // Read in orders' semantics: payments mocks POST /refunds, inventory POST /reservations, both on the shared mock
  // server; the mutant moves the refund onto the reservation's route.
  it('refuses two external APIs on one route, naming the route and both operations, with how to tell them apart', () => {
    const { output, refused } = checkedWith('semantics/systems/payments.ts', "path: '/refunds'", "path: '/reservations'");

    expect(refused).toBe(true);
    expect(output).toMatch(/POST \/reservations\s+inventory:reservations\.reserveStock · payments:refunds\.refundPayment/);
    expect(output).toMatch(/^✖ \d+ problems?: /m);
    expect(output).toContain('mocks.mountPoints');
  });

  // Read in orders' steps: the legacy way of ordering plays placeOrder.by('legacy'); the use case declares `current`
  // and `legacy`.
  it('refuses a way of doing that plays a trigger the use case has not, at the line of that way, with the triggers it has', () => {
    const steps = 'steps/ordering.steps.ts';
    const { output, refused } = checkedWith(steps, "placeOrder.by('legacy')", "placeOrder.by('old')");

    expect(refused).toBe(true);
    expect(output).toMatch(new RegExp(`${steps}:${lineOf(steps, "placeOrder.by('legacy')")}\\s+placeOrder\\s+old\\s+\\(current, legacy\\)`));
  });

  it('refuses a phrase whose placeholder names a type nobody declared, with the types it could mean', () => {
    const steps = 'steps/ordering.steps.ts';
    const { output, refused } = checkedWith(steps, '{customer} has an order {orderId:string}', '{customer} has an order {orderId:identifier}');

    expect(refused).toBe(true);
    expect(output).toContain('No type named "identifier", in placeholder {orderId:identifier}');
    expect(output).toContain(`${steps}:${lineOf(steps, '{customer} has an order {orderId:string}')}`);
    for (const proposed of ['{orderId:word}', '{orderId:string}', '{orderId:text}']) expect(output).toContain(proposed);
  });

  // Read in orders' folders: the use cases live in semantics/domains/ordering, the scenarios in features/ordering.
  it('refuses a domain of semantics/ that features/ no longer has, with its folder', () => {
    const features = path.join(integration, 'features/ordering');
    const renamed = path.join(integration, 'features/orders');
    // No backup can bring a folder back: the rename is undone however the check ends.
    fs.renameSync(features, renamed);
    let checked: ReturnType<typeof checkAlone>;
    try {
      checked = checkAlone(orders);
    } finally {
      fs.renameSync(renamed, features);
    }

    expect(checked.refused).toBe(true);
    expect(checked.output).toMatch(/(?:^|\s)semantics\/domains\/ordering\s+ordering/m);
  });
});

describe('check, on how the steps are written', () => {
  it('finds the steps above a query that holds a comment on a line of its own', () => {
    const lastStep = "Then.Fact('orders announces that the order {orderId:string} is cancelled')";
    const query = 'const REFUNDED_ORDERS = `\n/* the orders paid back */\nSELECT * FROM orders\n`;';
    const { output, refused } = checkedWith('steps/ordering.steps.ts', lastStep, `${query}\n${lastStep}`);

    expect(refused).toBe(false);
    expect(output).toMatch(/^✔ No problem in the analysis\./m);
  });
});

describe('check, on what it warns of without refusing', () => {
  // ordering/cancel-order.feature:13: the Given reworded, no definition matches it; Cucumber would report it undefined.
  it('warns of a step without definition, its verdict a warning too: a cross is what makes check fail', () => {
    const { output, refused } = checkedWith('features/ordering/cancel-order.feature', 'Given inventory can release the stock', 'Given inventory can release the stock at last');

    expect(refused).toBe(false);
    expect(output).toMatch(/^⚠ 1 step has no definition/m);
    expect(output).toMatch(/^⚠ 1 problem: /m);
    expect(output).not.toContain('✖');
  });
});
