import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import ts from 'typescript';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { TypedProjects } from './typed-projects';

let shop: string;

function written(relative: string, text: string): string {
  const full = path.join(shop, relative);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, text);
  return full;
}

beforeEach(() => {
  shop = fs.mkdtempSync(path.join(os.tmpdir(), 'shop-'));
  written('tsconfig.json', JSON.stringify({ compilerOptions: { strict: true, noEmit: true }, include: ['orders/steps/**/*.ts'] }));
  written('orders/tsconfig.json', JSON.stringify({ compilerOptions: { strict: true, noEmit: true }, include: ['test/**/*.ts'] }));
});

afterEach(() => fs.rmSync(shop, { recursive: true, force: true }));

describe('the project that checks the types of a file', () => {
  it('is the nearest one whose program includes the file', () => {
    const steps = written('orders/test/orders.steps.ts', 'export const total: number = 1;\n');
    const checked = new TypedProjects().checkedFile(steps)!;

    expect(checked.file.fileName).toBe(steps);
    expect(checked.checker.typeToString(checked.checker.getTypeAtLocation((checked.file.statements[0] as ts.VariableStatement).declarationList.declarations[0]!.name))).toContain('number');
  });

  it('is looked for further up when the nearest one leaves the file out', () => {
    const steps = written('orders/steps/cart.steps.ts', 'export const cart = [];\n');

    expect(new TypedProjects().checkedFile(steps)?.file.fileName).toBe(steps);
  });

  it('is none when no project includes the file', () => {
    expect(new TypedProjects().checkedFile(written('orders/scripts/seed.ts', 'export const seeded = true;\n'))).toBeUndefined();
  });
});
