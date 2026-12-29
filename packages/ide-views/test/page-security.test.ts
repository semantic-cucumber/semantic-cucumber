import { describe, expect, it } from 'vitest';

import { actorPage } from '../src/actor-page';
import { composerPage } from '../src/composer-page';
import { loadingPage } from '../src/loading-html';
import type { ComposerTexts } from '../src/messages/composer-messages';
import type { ScenarioSearchTexts } from '../src/messages/search-messages';
import type { SettingsTexts } from '../src/messages/settings-messages';
import { scenarioPage } from '../src/scenario-page';
import { scenarioSearchPage } from '../src/scenario-search-page';
import { settingsPage } from '../src/settings-page';
import { wizardPage } from '../src/wizard-page';
import { TEST_HOST } from './test-host';

const HOST = { ...TEST_HOST, bridgeScript: 'window.ideBridge = bridge;' };

const WITH_ICONS = "default-src 'none'; font-src vscode-resource:; style-src vscode-resource: 'unsafe-inline'; script-src 'nonce-n0nce';";
const WITHOUT_ICONS = "default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-n0nce';";
const WITHOUT_SCRIPT = "default-src 'none'; style-src 'unsafe-inline';";

const EMPTY_TEXTS = new Proxy({}, { get: () => '' });

const policyOf = (page: string) => /<meta http-equiv="Content-Security-Policy" content="([^"]*)">/.exec(page)?.[1];
const linksIcons = (page: string) => page.includes('<link rel="stylesheet" href="codicon.css">');
const scriptsRun = (page: string) => [...page.matchAll(/<script nonce="n0nce">([\s\S]*?)<\/script>/g)].map(([, script]) => script);

const pages: readonly { readonly name: string; readonly page: string; readonly policy: string; readonly icons: boolean; readonly script: boolean }[] = [
  { name: 'assistant', page: wizardPage(HOST), policy: WITH_ICONS, icons: true, script: true },
  { name: 'composer', page: composerPage(HOST, EMPTY_TEXTS as ComposerTexts), policy: WITH_ICONS, icons: true, script: true },
  { name: 'settings', page: settingsPage(HOST, EMPTY_TEXTS as SettingsTexts), policy: WITH_ICONS, icons: true, script: true },
  { name: 'search', page: scenarioSearchPage(HOST, EMPTY_TEXTS as ScenarioSearchTexts), policy: WITH_ICONS, icons: true, script: true },
  { name: 'scenario', page: scenarioPage(HOST, { box: '', sequence: '' }, { labels: { box: '', sequence: '', close: '', closeDetail: '' }, run: '' }), policy: WITH_ICONS, icons: true, script: true },
  { name: 'actor', page: actorPage(HOST, ''), policy: WITHOUT_ICONS, icons: false, script: true },
  { name: 'loading', page: loadingPage(HOST, ''), policy: WITHOUT_SCRIPT, icons: false, script: false },
];

describe.each(pages)('the security of the $name page', ({ page, policy, icons, script }) => {
  it('lets in only what the page needs', () => {
    expect(policyOf(page)).toBe(policy);
  });

  it('links the icons only when it may load their font', () => {
    expect(linksIcons(page)).toBe(icons);
  });

  it("runs the IDE's bridge, then its own script, both under its nonce", () => {
    const run = scriptsRun(page);

    expect(run.length).toBe(script ? 2 : 0);
    if (script) expect(run[0]).toBe(HOST.bridgeScript);
  });

  it('runs only scripts that carry its nonce', () => {
    expect(page.match(/<script/g)?.length ?? 0).toBe(scriptsRun(page).length);
  });
});

describe('what an IDE gives a page', () => {
  it('is refused when it would close the tag it is written in, and leave the rest of it loose in the page', () => {
    expect(() => actorPage({ ...HOST, bridgeScript: 'log("</script>")' }, '')).toThrow('</script');
    expect(() => actorPage({ ...HOST, theme: ':root {} </style>' }, '')).toThrow('</style');
  });
});
