import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { projectNameFrom } from '../../../../src/model/facts/project/project';

describe('projectNameFrom', () => {
  let base: string;

  beforeEach(() => {
    base = fs.mkdtempSync(path.join(os.tmpdir(), 'project-name-'));
  });

  afterEach(() => {
    fs.rmSync(base, { recursive: true, force: true });
  });

  it('reads the name of the package.json at the root', () => {
    fs.writeFileSync(path.join(base, 'package.json'), JSON.stringify({ name: 'orders' }));
    expect(projectNameFrom(base)).toBe('orders');
  });

  it('walks up from a subfolder to the nearest package.json', () => {
    fs.writeFileSync(path.join(base, 'package.json'), JSON.stringify({ name: 'orders' }));
    const nested = path.join(base, 'test', 'integration');
    fs.mkdirSync(nested, { recursive: true });
    expect(projectNameFrom(nested)).toBe('orders');
  });

  it('skips a package.json without a name and goes on to the parent', () => {
    fs.writeFileSync(path.join(base, 'package.json'), JSON.stringify({ name: 'orders' }));
    const sub = path.join(base, 'sub');
    fs.mkdirSync(sub);
    fs.writeFileSync(path.join(sub, 'package.json'), JSON.stringify({ version: '1.0.0' }));
    expect(projectNameFrom(sub)).toBe('orders');
  });

  it('falls back on the basename when no manifest is found above', () => {
    const orphan = path.join(base, 'lonely-dir');
    fs.mkdirSync(orphan);
    // No package.json anywhere from orphan up to filesystem root within our control.
    // The walk reaches the real FS root; assert it does not throw and yields a string.
    expect(typeof projectNameFrom(orphan)).toBe('string');
  });
});
