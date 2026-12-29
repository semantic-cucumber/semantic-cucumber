import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import { hostTheme, THEME_VARIABLES } from '../src/page-host';
import { wizardPage } from '../src/wizard-page';
import { TEST_HOST } from './test-host';

const STYLES = new URL('../src/styles/', import.meta.url);
const variablesRead = readdirSync(STYLES)
  .filter((file) => file.endsWith('.css'))
  .flatMap((file) => [...readFileSync(new URL(file, STYLES), 'utf8').matchAll(/var\(--sc-([\w-]+)/g)].map((found) => found[1]!));

describe('the theme an IDE gives the pages', () => {
  it('fills each variable a page reads from the value the IDE gives it', () => {
    const theme = hostTheme((variable) => `var(--vscode-${variable})`);

    expect(theme.startsWith(':root { --sc-badge-background: var(--vscode-badge-background);')).toBe(true);
    expect(theme).toContain('--sc-toolbar-hoverBackground: var(--vscode-toolbar-hoverBackground);');
  });

  it('names every variable the style sheets of the pages read', () => {
    expect([...new Set(variablesRead)].filter((variable) => !(THEME_VARIABLES as readonly string[]).includes(variable))).toEqual([]);
  });

  it('is carried by the page before its own style sheets', () => {
    const page = wizardPage({ ...TEST_HOST, theme: ':root { --sc-foreground: #222; }' });

    expect(page.indexOf(':root { --sc-foreground: #222; }')).toBeLessThan(page.indexOf('var(--sc-foreground)'));
  });
});
