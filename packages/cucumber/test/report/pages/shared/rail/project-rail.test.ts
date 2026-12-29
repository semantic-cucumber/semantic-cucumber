import { Window } from 'happy-dom';
import { CATALOGS, createTranslator } from '../../../../../src/i18n';
import { describe, expect, it } from 'vitest';
import { storedProjectPath } from '../../../../../src/workspace/registry/identity/project-identity';
import { projectRail } from '../../../../../src/report/pages/shared/rail/project-rail';

describe('the clones of a project in the rail', () => {
  it('are links under its name, the one shown marked as the page, and it alone', () => {
    const clone = (folder: string, current: boolean) => ({ id: `orders-${folder}`, name: 'Orders', path: `/${folder}/orders`, current, live: true });
    const { document } = new Window();
    document.body.innerHTML = projectRail([clone('work', false), clone('trial', true)], createTranslator(CATALOGS.en, 'en'), 'en');

    const [entry, ...others] = [...document.querySelectorAll('.rail-list > li')];
    expect(others).toEqual([]);
    expect([...entry!.querySelectorAll('.rail-clones a')].map((link) => [link.querySelector('.rail-where')?.textContent, link.getAttribute('href')])).toEqual([
      ['work', '/projects/orders-work/home'],
      ['trial', '/projects/orders-trial/home'],
    ]);
    expect([...document.querySelectorAll('[aria-current="page"]')].map((link) => link.getAttribute('href'))).toEqual(['/projects/orders-trial/home']);
  });
});

describe('a project of the rail, hovered', () => {
  const translate = createTranslator(CATALOGS.en, 'en');
  const choice = (path: string) => ({ id: 'demo-shop-orders', name: '@demo-shop/orders', path, current: false, stored: true });

  it('names its folder', () => {
    expect(projectRail([choice('/work/shop/orders')], translate, 'en')).toContain('title="@demo-shop/orders — /work/shop/orders"');
  });

  it('names the project alone when it is kept in the store alone', () => {
    expect(projectRail([choice(storedProjectPath('demo-shop-orders'))], translate, 'en')).toContain('title="@demo-shop/orders"');
  });
});
