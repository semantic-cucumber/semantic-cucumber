import * as fs from 'node:fs';
import * as path from 'node:path';
import { defineConfig, type Plugin } from 'vitest/config';
import { reportClientBundleVitePlugin } from './packages/cucumber/build/report-client-text.ts';
import { pageScriptVitePlugin } from './packages/ide-views/build/page-script-text.ts';
import { rrwebBundleVitePlugin } from './packages/replay/build/rrweb-bundle-text.ts';

// The comparisons load a library from before the template left, whose page is an .html import: read
// as text, as its build did, rather than as a page.
const htmlAsText = (): Plugin => ({
  name: 'html-as-text',
  enforce: 'pre',
  load(id) {
    if (id.endsWith('.html')) return `export default ${JSON.stringify(fs.readFileSync(id, 'utf8'))};`;
  },
});

// The same contract for the report's stylesheet and the style sheets of the editor views, which Vite would otherwise take for the page's CSS, emptied under
// Vitest: resolved under a name no CSS plugin claims, then read as text.
const CSS_AS_TEXT = '\0css-as-text:';
const cssAsText = (): Plugin => ({
  name: 'css-as-text',
  enforce: 'pre',
  resolveId(id, importer) {
    if (id.endsWith('.css') && (importer?.includes('/packages/cucumber/') || importer?.includes('/packages/ide-views/'))) return `${CSS_AS_TEXT}${path.resolve(path.dirname(importer), id)}-text`;
  },
  load(id) {
    if (id.startsWith(CSS_AS_TEXT)) return `export default ${JSON.stringify(fs.readFileSync(id.slice(CSS_AS_TEXT.length, -'-text'.length), 'utf8'))};`;
  },
});

// Vitest keeps on disk what a module became, under a key made of its own text: a bundle made here, of files the key does
// not know, would be served as it was before one of them changed.
const virtualModulesNeverKept: Plugin = {
  name: 'virtual-modules-never-kept',
  configureVitest({ defineCacheKeyGenerator }) {
    defineCacheKeyGenerator(({ id }) => (id.startsWith('\0') ? false : undefined));
  },
};

// Since Node 25 a `localStorage` stands in every process, undefined without a file to keep it in, and Vitest leaves it
// before the one of happy-dom.
const WITHOUT_NODE_STORAGE = Number(process.versions.node.split('.')[0]) >= 25 ? ['--no-experimental-webstorage'] : [];

export default defineConfig({
  plugins: [virtualModulesNeverKept, htmlAsText(), cssAsText(), rrwebBundleVitePlugin, reportClientBundleVitePlugin, pageScriptVitePlugin],
  test: {
    reporters: ['dot'],
    // The heaviest tests compute for two seconds alone, and three times that among the others.
    testTimeout: 15_000,
    execArgv: WITHOUT_NODE_STORAGE,
    // A capture is rebuilt in an iframe, which happy-dom leaves without a page unless asked. Its stylesheets are not
    // loaded, and happy-dom would write an error for each.
    environmentOptions: { happyDOM: { settings: { enableIframePageLoading: true, handleDisabledFileLoadingAsSuccess: true } } },
    // A test that plays the CLI must never write into the developer's own registry of projects, nor read their
    // own settings: a preferred language would change every message a test expects.
    env: { SEMANTIC_CUCUMBER_NO_REGISTRY: '1', SEMANTIC_CUCUMBER_CONFIG_FILE: '/nonexistent/semantic-cucumber-tests/config.json' },
    include: ['packages/*/test/**/*.test.ts', 'tools/**/*.test.ts', 'apps/demo-shop/*/test/unit/**/*.test.ts', 'examples/*/test/integration/semantics/systems/engines/**/*.test.ts'],
  },
});
