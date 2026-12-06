import { describe, expect, it } from 'vitest';
import { filled, handlingOf, namesUsed, procedureOf, stepsOf, type Step } from './procedure';

const procedure = procedureOf();
const steps = stepsOf(procedure);
const step = (fields: Partial<Step>): Step => ({ id: 's', title: 't', why: 'w', kind: 'auto', where: 'lib', pace: 'free', commands: [], ...fields });

describe('the release procedure', () => {
  it('names each step once', () => {
    const ids = steps.map(({ id }) => id);
    expect(ids.filter((id, index) => ids.indexOf(id) !== index)).toEqual([]);
  });

  it('gives a value to every name its texts use: the places, the version, and what a step asks the author', () => {
    const asked = steps.flatMap(({ asks }) => (asks ?? []).map(({ key }) => key));
    const given = new Set(['version', 'lib', 'extension', 'site', 'publicRepository', 'publicExtension', 'tutorials', 'website', ...asked]);
    expect([...namesUsed(procedure)].filter((name) => !given.has(name))).toEqual([]);
  });

  it('asks a value before the steps that use it', () => {
    const late = steps.flatMap((current, index) =>
      (current.asks ?? []).flatMap(({ key }) => steps.slice(0, index).filter((earlier) => earlier.commands.some((command) => command.includes(`{${key}}`))).map(() => `${key} used before ${current.id}`)),
    );
    expect(late).toEqual([]);
  });

  it('marks as irreversible every step that pushes, publishes, deletes or deploys', () => {
    const acting = steps.filter(({ commands }) => commands.some((command) => /git push|npm publish|vsce publish|firebase-tools deploy/.test(command)));
    expect(acting.filter((current) => current.irreversible !== true).map(({ id }) => id)).toEqual([]);
  });

  it('never lets an irreversible step run without the author: none is automatic', () => {
    expect(steps.filter((current) => current.irreversible === true && current.kind === 'auto').map(({ id }) => id)).toEqual([]);
  });

  it('points origin to the archive before the old repository is deleted, so no push sends the history to the public one', () => {
    const switched = steps.findIndex((current) => current.commands.some((command) => command.startsWith('git remote set-url origin {historyRemote}')));
    expect(switched).toBeGreaterThan(steps.findIndex((current) => current.id === 'history-check'));
    expect(switched).toBeLessThan(steps.findIndex((current) => current.id === 'recreate-public'));
  });

  it('builds the extension against the lib npm serves before publishing it', () => {
    const order = ['npm-check', 'extension-on-npm', 'extension-publish'].map((id) => steps.findIndex((current) => current.id === id));
    expect(order.every((index) => index >= 0)).toBe(true);
    expect(order).toEqual([...order].sort((left, right) => left - right));
  });

  it('publishes the lib before the extension, the extension before the tutorials, and the site last', () => {
    const order = ['npm-publish', 'extension-publish', 'tutorials-push', 'site-deploy'].map((id) => steps.findIndex((current) => current.id === id));
    expect(order).toEqual([...order].sort((left, right) => left - right));
    expect(order.every((index) => index >= 0)).toBe(true);
  });
});

describe('the public repositories', () => {
  const index = (id: string): number => steps.findIndex((current) => current.id === id);
  const switchedTo = (remote: string): number => steps.findIndex((current) => current.commands.some((command) => command.startsWith(`git remote set-url origin {${remote}}`)));

  it('archives the history of the extension, then points its origin to the archive before its repository is recreated', () => {
    expect(switchedTo('extensionHistoryRemote')).toBeGreaterThan(-1);
    expect(switchedTo('extensionHistoryRemote')).toBeLessThan(index('extension-recreate'));
  });

  it('pushes the extension and the tutorials from new folders holding one commit by the public author, never from the working repositories', () => {
    const pushing = steps.filter(({ commands }) => commands.some((command) => /git push (-u )?origin main/.test(command)));
    expect(pushing.map(({ id, where }) => `${id} ${where}`)).toEqual(['public-push public', 'extension-push publicExtension', 'tutorials-push tutorials']);
    expect(steps.find(({ id }) => id === 'extension-export')?.commands.join(' ')).toMatch(/export-repository\.ts \{extension\} \{publicExtension\} .*"\{authorEmail\}"/);
    expect(steps.find(({ id }) => id === 'tutorials-export')?.commands.join(' ')).toMatch(/GIT_AUTHOR_EMAIL="\{authorEmail\}".*GIT_COMMITTER_EMAIL="\{authorEmail\}"/);
  });
});

describe('the pace of the release', () => {
  const index = (id: string): number => steps.findIndex((current) => current.id === id);
  const between = (first: string, last: string): Step[] => steps.slice(index(first), index(last) + 1);

  it('says after each step whether the author may stop, and why when he may not', () => {
    expect(steps.filter((current) => !['free', 'hour', 'day'].includes(current.pace)).map(({ id }) => id)).toEqual([]);
    expect(steps.filter((current) => current.pace !== 'free' && (current.paceWhy ?? '') === '').map(({ id }) => id)).toEqual([]);
  });

  it('leaves no free pause from the deletion of the old repository to the deployment of the site', () => {
    expect(between('recreate-public', 'site-deploy').filter((current) => current.pace === 'free').map(({ id }) => id)).toEqual([]);
  });

  it('chains within the hour from the deletion of the old repository to the check of the npm packages', () => {
    expect(between('recreate-public', 'npm-check').filter((current) => current.pace !== 'hour').map(({ id }) => id)).toEqual([]);
  });

  it('lets the author stop after the accounts, after the frozen lib, and once the archive is checked', () => {
    const stops = [...procedure.phases[0]!.steps, ...procedure.phases[1]!.steps, ...between('history-check', 'history-check')];
    expect(stops.filter((current) => current.pace !== 'free').map(({ id }) => id)).toEqual([]);
  });
});

describe('what each mode does with a step', () => {
  it('plays nothing on the tour', () => {
    expect(['auto', 'confirm', 'manual'].map((kind) => handlingOf(step({ kind: kind as Step['kind'] }), 'tour'))).toEqual(['show', 'show', 'show']);
  });

  it('rehearses what stays on this machine only', () => {
    expect([
      handlingOf(step({ kind: 'auto' }), 'rehearsal'),
      handlingOf(step({ kind: 'auto', rehearse: false }), 'rehearsal'),
      handlingOf(step({ kind: 'confirm', irreversible: true }), 'rehearsal'),
      handlingOf(step({ kind: 'confirm' }), 'rehearsal'),
      handlingOf(step({ kind: 'manual' }), 'rehearsal'),
    ]).toEqual(['run', 'simulate', 'simulate', 'simulate', 'simulate']);
  });

  it('releases the automatic steps at once and waits for the author on the others', () => {
    expect(['auto', 'confirm', 'manual'].map((kind) => handlingOf(step({ kind: kind as Step['kind'] }), 'release'))).toEqual(['run', 'ask-author', 'ask-author']);
  });
});

describe('a text of the procedure filled in', () => {
  it('replaces each name given and leaves visible one nobody gave', () => {
    expect(filled('npm view @semantic-cucumber/cucumber@{version} in {folder}', { version: '0.1.0' })).toBe('npm view @semantic-cucumber/cucumber@0.1.0 in {folder}');
  });
});
