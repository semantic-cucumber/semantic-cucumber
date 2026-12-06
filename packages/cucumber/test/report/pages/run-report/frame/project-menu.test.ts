import { describe, expect, it } from 'vitest';
import { projectMenu } from '../../../../../src/report/pages/run-report/frame/project-menu';

const project = (id: string, path: string, application?: string, current = false) => ({ id, name: id.replace(/-\d$/, ''), path, current, ...(application !== undefined ? { application } : {}) });

describe('the projects of the title menu', () => {
  it('follow the rail: by application, the current one’s first, the projects of none last', () => {
    const menu = projectMenu([
      project('tool', '/work/tool'),
      project('orders', '/work/shop/orders', 'demo-shop'),
      project('acme-orders', '/work/back', 'Acme', true),
      project('inventory', '/work/shop/inventory', 'demo-shop'),
    ]);

    expect(menu.map((entry) => entry.id)).toEqual(['acme-orders', 'orders', 'inventory', 'tool']);
  });

  it('tell two projects of one name apart by the folder that holds them, and leave the others as they are', () => {
    const menu = projectMenu([project('orders-1', '/work/demo-shop/orders'), project('orders-2', '/work/demo-shop-gitlab/orders'), project('tool', '/work/tool')]);

    expect(menu.map((entry) => entry.where)).toEqual(['demo-shop', 'demo-shop-gitlab', undefined]);
  });
});
