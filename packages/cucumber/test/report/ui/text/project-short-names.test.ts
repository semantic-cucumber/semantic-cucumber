import { describe, expect, it } from 'vitest';
import { shortNamesOf } from '../../../../src/report/ui/text/project-short-names';

const project = (name: string, path = `/work/${name}`) => ({ name, path });

describe('the name the rail shows of a project', () => {
  it('drops the npm scope its group repeats on every line', () => {
    expect([...shortNamesOf([project('@demo-shop/orders'), project('@demo-shop/catalog'), project('access-requests')]).values()]).toEqual(['orders', 'catalog', 'access-requests']);
  });

  it('keeps the scope where two different names would read the same once cut', () => {
    expect([...shortNamesOf([project('@demo-shop/orders'), project('@examples/orders'), project('@demo-shop/catalog')]).values()]).toEqual([
      '@demo-shop/orders',
      '@examples/orders',
      'catalog',
    ]);
  });

  it('cuts alike two clones of one project, which their folders tell apart', () => {
    expect([...shortNamesOf([project('@demo-shop/orders', '/a/orders'), project('@demo-shop/orders', '/b/orders')]).values()]).toEqual(['orders', 'orders']);
  });
});
