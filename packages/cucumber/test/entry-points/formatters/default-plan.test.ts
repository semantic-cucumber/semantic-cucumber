import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { suitePlayedUnderTheProjectCommand } from '../../../src/entry-points/formatters/default-plan';

let project: string;

function write(relative: string, content: string): void {
  fs.mkdirSync(path.dirname(path.join(project, relative)), { recursive: true });
  fs.writeFileSync(path.join(project, relative), content);
}

const ORDERS = `Feature: Orders

  Scenario: A customer places an order
    Given a step

  @later
  Scenario: A customer cancels an order
    Given a step
`;

const placed = { feature: 'features/orders.feature', scenario: 'A customer places an order', line: 3 };
const cancelled = { feature: 'features/orders.feature', scenario: 'A customer cancels an order', line: 7 };

beforeEach(() => {
  project = fs.mkdtempSync(path.join(os.tmpdir(), 'default-plan-'));
  write('features/orders.feature', ORDERS);
});

afterEach(() => {
  fs.rmSync(project, { recursive: true, force: true });
});

describe('what a run played of the suite, under the project’s own command', () => {
  it('is the whole suite when every scenario of features/ was played, the project having no configuration', async () => {
    expect(await suitePlayedUnderTheProjectCommand({ cwd: project, root: project }, [placed, cancelled])).toBe('whole');
  });

  it('is a part when a scenario of features/ was left out', async () => {
    expect(await suitePlayedUnderTheProjectCommand({ cwd: project, root: project }, [placed])).toBe('part');
  });

  it('is the whole suite when the scenario left out is one the configuration always leaves out', async () => {
    write('cucumber.json', JSON.stringify({ default: { paths: ['features'], tags: 'not @later' } }));

    expect(await suitePlayedUnderTheProjectCommand({ cwd: project, root: project }, [placed])).toBe('whole');
  });

  it('is the whole suite when the project keeps its features in a folder of its own, which its command names', async () => {
    fs.renameSync(path.join(project, 'features'), path.join(project, 'specifications'));

    const played = [placed, cancelled].map((scenario) => ({ ...scenario, feature: 'specifications/orders.feature' }));

    expect(await suitePlayedUnderTheProjectCommand({ cwd: project, root: project }, played)).toBe('whole');
  });

  it('is a part when a feature left out cannot be read: nothing tells what it holds', async () => {
    write('features/broken.feature', 'Feature: Broken\n\n  Scenario: no step keyword\n    this line is no step\n');

    expect(await suitePlayedUnderTheProjectCommand({ cwd: project, root: project }, [placed, cancelled])).toBe('part');
  });

  it('is a part when the configuration cannot be read: nothing tells the run played the whole suite', async () => {
    write('cucumber.json', '{ not json');

    expect(await suitePlayedUnderTheProjectCommand({ cwd: project, root: project }, [placed, cancelled])).toBe('part');
  });
});
