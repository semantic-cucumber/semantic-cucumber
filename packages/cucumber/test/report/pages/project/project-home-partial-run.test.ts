import { Window } from '../../page-window';
import { afterEach, describe, expect, it } from 'vitest';
import type { ProjectGlance } from '../../../../src/model/judgements/project/project-glance';
import { projectAddresses, renderProjectHome, type ProjectHomePage } from '../../../../src/report/pages/project/project-home-page';
import { withServedScriptsInlined } from '../../shell/served/served-scripts-inlined';

let window: Window;

afterEach(async () => {
  await window.happyDOM.close();
});

const glance = (passed: number, total: number, at: Date): ProjectGlance => ({
  run: { passed, failingTheRun: 0, failingByStatus: [], total, executions: total, variants: 0, durationMs: 1000, at, failing: [] },
  gauges: [{ key: 'cases', percent: 45, covered: 9, total: 20 }],
});
const complete = new Date('2026-10-24T17:28:00Z');
const partialAt = new Date('2026-10-24T19:05:00Z');

async function home(page: Partial<ProjectHomePage>): Promise<Document> {
  window = new Window({ url: 'http://localhost/projects/shop/home' });
  Object.assign(window, { fetch: () => new Promise(() => undefined) });
  window.document.write(withServedScriptsInlined(renderProjectHome({ hasRun: true, project: 'shop', canRun: true, locale: 'fr', addresses: projectAddresses('shop'), ...page })));
  await window.happyDOM.waitUntilComplete();
  return window.document as unknown as Document;
}

const text = (document: Document, selector: string): string => (document.querySelector(selector)?.textContent ?? '').replace(/\s+/g, ' ').trim();

describe("a project's home after a partial run", () => {
  it('reads its last complete run, and offers the partial one played since in its first sentence', async () => {
    const document = await home({ glance: glance(206, 211, complete), partialRun: { played: 3, total: 211, at: partialAt, alone: false } });

    expect(text(document, '.glance-run')).toMatch(/^Dernier run complet /);
    expect(text(document, '.glance-partial')).toMatch(/^Un run partiel plus récent : 3 scénarios sur 211, .+ · ouvrir son rapport$/);
    expect(document.querySelector('.glance-partial a')?.getAttribute('href')).toBe('/projects/shop/partial');
  });

  it('says on the report tile that it opens the last complete run', async () => {
    const document = await home({ glance: glance(206, 211, complete), partialRun: { played: 3, total: 211, at: partialAt, alone: false } });

    expect(text(document, '#execTile .tile-run')).toMatch(/^Dernier run complet · /);
  });

  it('says so on the tile and in its sentence when it never had a complete run', async () => {
    const document = await home({ glance: glance(3, 3, partialAt), partialRun: { played: 3, total: 211, at: partialAt, alone: true } });

    expect(text(document, '#execTile .tile-run')).toBe('Run partiel · 3 scénarios sur 211');
    expect(text(document, '.glance-run')).toMatch(/^Run partiel /);
    expect(document.querySelector('.glance-partial')).toBeNull();
  });

  it('says nothing of a partial run when the last one played the whole suite', async () => {
    const document = await home({ glance: glance(206, 211, complete) });

    expect(text(document, '.glance-run')).toMatch(/^Dernier run /);
    expect(text(document, '.glance-run')).not.toMatch(/complet/);
    expect(document.querySelector('.glance-partial')).toBeNull();
    expect(text(document, '#execTile .tile-run')).toMatch(/^Dernier run complet · /);
  });
});
