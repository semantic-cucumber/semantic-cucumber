import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { cleanLeftovers, copyToTheRootForOneRun, featureFileOf, replaceForOneRun, twinForOneRun, writePairBeside } from './mutation-files';

let features: string;

beforeEach(() => {
  features = fs.mkdtempSync(path.join(os.tmpdir(), 'report-mutations-'));
  fs.mkdirSync(path.join(features, 'accounts'));
  fs.writeFileSync(path.join(features, 'accounts', 'sign-in.feature'), 'Feature: Sign in\n\n  Scenario: A wrong password (is) refused\n    When x\n');
  fs.writeFileSync(path.join(features, 'accounts', 'sign-up.feature'), 'Feature: Sign up\n\n  Scenario: A visitor creates an account\n    When y\n');
});

afterEach(() => fs.rmSync(features, { recursive: true, force: true }));

describe('the files of a mutation', () => {
  it('finds the feature that declares a scenario, its name read literally', () => {
    expect(featureFileOf(features, 'A wrong password (is) refused')).toBe(path.join(features, 'accounts', 'sign-in.feature'));
    expect(() => featureFileOf(features, 'Nobody')).toThrow(/No feature declares the scenario "Nobody"/);
  });

  it('writes a pair beside its feature, where the original keeps being the only one found', () => {
    const original = path.join(features, 'accounts', 'sign-up.feature');
    const pair = writePairBeside(original, 'm1', 'Feature: Sign up\n\n  Scenario: A visitor creates an account\n');

    expect(pair).toBe(path.join(features, 'accounts', '__mutation-m1.feature'));
    expect(featureFileOf(features, 'A visitor creates an account')).toBe(original);
  });

  it('puts a replaced feature back as it was', () => {
    const file = path.join(features, 'accounts', 'sign-up.feature');
    const before = fs.readFileSync(file, 'utf8');

    const replaced = replaceForOneRun(file, 'mutated');
    expect(fs.readFileSync(file, 'utf8')).toBe('mutated');
    replaced.restore();

    expect(fs.readFileSync(file, 'utf8')).toBe(before);
    expect(fs.readdirSync(path.join(features, 'accounts'))).toEqual(['sign-in.feature', 'sign-up.feature']);
  });

  it('cleans what a killed play left: pairs removed, replaced features put back', () => {
    const file = path.join(features, 'accounts', 'sign-up.feature');
    const before = fs.readFileSync(file, 'utf8');
    writePairBeside(file, 'm1', 'pair');
    replaceForOneRun(file, 'mutated');

    expect(cleanLeftovers(features)).toHaveLength(2);
    expect(fs.readFileSync(file, 'utf8')).toBe(before);
    expect(fs.readdirSync(path.join(features, 'accounts'))).toEqual(['sign-in.feature', 'sign-up.feature']);
  });

  it('twins a feature under the same name in a folder of its own, then removes the folder', () => {
    const original = path.join(features, 'accounts', 'sign-up.feature');

    const twin = twinForOneRun(original, 't1');
    expect(fs.readFileSync(path.join(features, 'accounts', '__mutation-t1', 'sign-up.feature'), 'utf8')).toBe(fs.readFileSync(original, 'utf8'));
    expect(featureFileOf(features, 'A visitor creates an account')).toBe(original);
    twin.restore();

    expect(fs.readdirSync(path.join(features, 'accounts'))).toEqual(['sign-in.feature', 'sign-up.feature']);
  });

  // A feature at the root of features/ falls in the domain named after the project, beside the domains of the folders.
  it('copies a feature to the root of the features for one run, leaves it out of the scenarios found, then removes it', () => {
    const original = path.join(features, 'accounts', 'sign-up.feature');

    const copy = copyToTheRootForOneRun(original, features, 'r1');
    expect(fs.readFileSync(path.join(features, '__mutation-r1-sign-up.feature'), 'utf8')).toBe(fs.readFileSync(original, 'utf8'));
    expect(featureFileOf(features, 'A visitor creates an account')).toBe(original);
    copy.restore();

    expect(fs.readdirSync(features)).toEqual(['accounts']);
  });

  it('cleans the copy at the root a killed play left', () => {
    copyToTheRootForOneRun(path.join(features, 'accounts', 'sign-up.feature'), features, 'r1');

    expect(cleanLeftovers(features)).toEqual([path.join(features, '__mutation-r1-sign-up.feature')]);
  });

  it('cleans the twin a killed play left', () => {
    twinForOneRun(path.join(features, 'accounts', 'sign-up.feature'), 't1');

    expect(cleanLeftovers(features)).toEqual([path.join(features, 'accounts', '__mutation-t1')]);
    expect(fs.readdirSync(path.join(features, 'accounts'))).toEqual(['sign-in.feature', 'sign-up.feature']);
  });

  it('puts back a backup a killed run left before replacing again, so the original is never lost', () => {
    const file = path.join(features, 'accounts', 'sign-up.feature');
    const original = fs.readFileSync(file, 'utf8');
    replaceForOneRun(file, 'first replacement');

    replaceForOneRun(file, 'second replacement').restore();

    expect(fs.readFileSync(file, 'utf8')).toBe(original);
  });
});
