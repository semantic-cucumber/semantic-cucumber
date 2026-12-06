import { CATALOGS, createTranslator } from '../../../../../src/i18n';
import { describe, expect, it } from 'vitest';
import { storedProjectPath } from '../../../../../src/workspace/history/run-repository';
import { projectRail } from '../../../../../src/report/pages/shared/rail/project-rail';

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
