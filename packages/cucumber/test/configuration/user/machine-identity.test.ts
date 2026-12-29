import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { machineIdIn } from '../../../src/configuration/user/machine-identity';
import { REPOSITORY_ROOT } from '../../package-paths';

const UUID = /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/;

let folder: string;
beforeEach(() => {
  folder = fs.mkdtempSync(path.join(os.tmpdir(), 'machine-identity-'));
});
afterEach(() => fs.rmSync(folder, { recursive: true, force: true }));

describe('the identity of a machine', () => {
  it('is drawn once and read again, and differs from one machine to another', () => {
    const drawn = machineIdIn(path.join(folder, 'one'));

    expect(drawn).toMatch(UUID);
    expect(machineIdIn(path.join(folder, 'one'))).toBe(drawn);
    expect(machineIdIn(path.join(folder, 'other'))).not.toBe(drawn);
  });

  it.each([['empty', ''], ['written by hand', 'alice-laptop\n']])('is drawn again from a file %s', (_how, content) => {
    fs.writeFileSync(path.join(folder, 'machine-id'), content);

    const drawn = machineIdIn(folder);

    expect(drawn).toMatch(UUID);
    expect(machineIdIn(folder)).toBe(drawn);
  });

  it('is never drawn anew over a file that cannot be read', () => {
    const file = path.join(folder, 'machine-id');
    const drawn = machineIdIn(folder);
    fs.chmodSync(file, 0o000);

    expect(() => machineIdIn(folder)).toThrow(/EACCES/);
    fs.chmodSync(file, 0o600);
    expect(machineIdIn(folder)).toBe(drawn);
  });

  it('is one for processes that ask for it together the first time', async () => {
    const source = `import { machineIdIn } from ${JSON.stringify(path.join(REPOSITORY_ROOT, 'packages/cucumber/src/configuration/user/machine-identity.ts'))}; while (Date.now() < ${Date.now() + 1_500}) {} process.stdout.write(machineIdIn(${JSON.stringify(folder)}));`;
    const script = path.join(folder, 'ask.ts');
    fs.writeFileSync(script, source);
    const asked = (): Promise<string> =>
      new Promise((answer) => {
        const child = spawn(process.execPath, ['--import', 'tsx', script], { cwd: REPOSITORY_ROOT });
        let said = '';
        child.stdout.on('data', (data) => (said += String(data)));
        child.on('close', () => answer(said));
      });

    const answers = await Promise.all([asked(), asked(), asked()]);

    expect(answers[0]).toMatch(UUID);
    expect(new Set(answers).size).toBe(1);
  }, 30_000);
});
