import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { HistoryDirectory } from '../../../../src/workspace/history/history-directory';
import { projectCurves, shownStackOf } from '../../../../src/workspace/history/trends/project-curves';
import { snapshot } from '../history-fixtures';

const at = (day: number): string => `2026-10-${String(day).padStart(2, '0')}T10:00:00.000Z`;
const history = (): HistoryDirectory => new HistoryDirectory(fs.mkdtempSync(path.join(os.tmpdir(), 'curves-')));
const noFork = (): undefined => undefined;

describe('the curves of a project', () => {
  it('draws one curve per stack, the shown stack named by its branch alone and first', () => {
    const directory = history();
    directory.record('inventory', snapshot({ at: at(1), played: { stack: 'mysql + kafka' } }, { commit: 'm1' }));
    directory.record('inventory', snapshot({ at: at(2), played: { stack: 'postgres + rabbit', tags: '@migrated' } }, { commit: 'm1' }));

    const curves = projectCurves(directory, 'inventory', 'main', 'mysql + kafka', noFork);

    expect(curves.map(({ name, stack, filter }) => ({ name, stack, filter }))).toEqual([
      { name: 'main', stack: 'mysql + kafka', filter: undefined },
      { name: 'main · postgres + rabbit', stack: 'postgres + rabbit', filter: '@migrated' },
    ]);
  });

  it('compares a branch with main on its own stack', () => {
    const directory = history();
    directory.record('inventory', snapshot({ at: at(1), played: { stack: 'mysql + kafka' } }, { commit: 'm1' }));
    directory.record('inventory', snapshot({ at: at(2), played: { stack: 'postgres + rabbit' } }, { commit: 'm1' }));
    directory.record('inventory', snapshot({ at: at(3), played: { stack: 'postgres + rabbit' } }, { commit: 'b1', branch: 'feat/x' }));

    const curves = projectCurves(directory, 'inventory', 'feat/x', 'mysql + kafka', noFork);

    expect(curves.map(({ name, main }) => ({ name, main }))).toEqual([
      { name: 'feat/x', main: 'main' },
      { name: 'feat/x · postgres + rabbit', main: 'main · postgres + rabbit' },
      { name: 'main', main: undefined },
      { name: 'main · postgres + rabbit', main: undefined },
    ]);
  });

  it('keeps the curve of the branch checked out on the shown stack, even before its first point', () => {
    const directory = history();
    directory.record('inventory', snapshot({ at: at(1), played: { stack: 'mysql + kafka' } }, { commit: 'm1' }));

    expect(projectCurves(directory, 'inventory', 'feat/y', 'mysql + kafka', noFork)[0]).toMatchObject({ name: 'feat/y', track: 'feat/y', stack: 'mysql + kafka' });
  });
});

describe('the stack a project shows first', () => {
  const project = (configuration: object): string => {
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'shown-stack-'));
    fs.writeFileSync(path.join(folder, 'semantic-cucumber.json'), JSON.stringify(configuration));
    return folder;
  };

  it('is the default stack its configuration declares', () => {
    const folder = project({ stacks: { mysql: { vars: {} }, kafka: { vars: {} }, postgres: { vars: {} } }, defaultStack: ['mysql', 'kafka'] });

    expect(shownStackOf(folder, [])).toBe('mysql + kafka');
  });

  it('is no stack for a project that declares none', () => {
    expect(shownStackOf(project({}), [snapshot({ played: { stack: '' } })])).toBe('');
  });

  it('is the stack last measured when the configuration cannot tell', () => {
    const elsewhere = path.join(os.tmpdir(), 'no-such-project');

    expect(shownStackOf(elsewhere, [snapshot({ at: at(1), played: { stack: 'a' } }), snapshot({ at: at(2), played: { stack: 'b' } })])).toBe('b');
  });
});
