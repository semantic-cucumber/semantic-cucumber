import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import { CATALOGS, createTranslator } from '../../../src/i18n';
import { httpRoutesInput, routesNotice } from '../../../src/entry-points/cli/options';

const translate = createTranslator(CATALOGS.en, 'en');

interface Project {
  readonly front: boolean;
  readonly pageless?: boolean;
  readonly declaring?: boolean;
  readonly screenRouter?: boolean;
}

function inventoryOf({ front, pageless = false, declaring = false, screenRouter = false }: Project) {
  const lines: string[] = [];
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'notice-'));
  fs.writeFileSync(path.join(root, 'package.json'), '{}');
  if (screenRouter) {
    fs.mkdirSync(path.join(root, 'src'));
    fs.writeFileSync(path.join(root, 'src', 'routes.ts'), "export const routes = [{ path: '/orders', component: OrdersPage }];\n");
  }
  const routes = declaring ? { httpRoutes: path.join(root, 'openapi.json') } : {};
  const infraShape = front ? ('front' as const) : ('back' as const);
  const analysis = { pages: front && !pageless ? [{ kind: 'page', route: '/orders' }] : [], infraShape };
  const inventory = httpRoutesInput({ root }, routes, routesNotice({ out: () => undefined, err: (line) => lines.push(line) }, translate), analysis);
  return { lines, inventory };
}

describe('the route inventory a command reads', () => {
  it('is not looked for on a front that names none, nothing is said of it, and the report is told so', () => {
    expect(inventoryOf({ front: true })).toEqual({ lines: [], inventory: { unsought: true } });
  });

  it('is not looked for on a front init just started, which declares front() and no page yet', () => {
    expect(inventoryOf({ front: true, pageless: true })).toEqual({ lines: [], inventory: { unsought: true } });
  });

  it('leaves alone the router of a front screen, never read as the routes of a service', () => {
    expect(inventoryOf({ front: true, screenRouter: true })).toEqual({ lines: [], inventory: { unsought: true } });
  });

  it('is read on a front that names one, and its absence is told, the report waiting for it as on a back', () => {
    const named = inventoryOf({ front: true, declaring: true });

    expect(named.lines).toEqual([translate('run.routesAbsent')]);
    expect(named.inventory).toBeUndefined();
  });

  it('is looked for on a back, which is told how to give one when there is none', () => {
    expect(inventoryOf({ front: false }).lines).toEqual([translate('run.routesAbsent')]);
  });
});
