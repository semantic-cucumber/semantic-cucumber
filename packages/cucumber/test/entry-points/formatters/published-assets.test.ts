import { describe, expect, it } from 'vitest';
import type { Adapters } from '@semantic-cucumber/system/adapters';
import { publishedAssets } from '../../../src/entry-points/formatters/published-assets';
import { publishedRun } from '../../../src/entry-points/formatters/published-run';
import type { ScenarioRun } from '../../../src/model/facts/run/execution';
import { ReplayProjector } from '../../../src/model/facts/run/replay-view';
import { withoutMachineFolders } from '../../../src/support/text/machine-folders';

const withoutFolders = withoutMachineFolders({ project: '/home/alice/shop', home: '/home/alice' });
const PAGE = 'http://localhost:4200/orders';
const image = (bytes: string) => ({ contentType: 'image/png', base64: Buffer.from(bytes).toString('base64') });
const assets = (byUrl: Record<string, string>, contents: Adapters.ReplayAssets['contents'] = { h1: image('one'), h2: image('two') }): Adapters.ReplayAssets => ({ byUrl, contents, missing: [] });

type Element = { readonly tagName: string; readonly attributes: Readonly<Record<string, string>> };
const images = (...sources: string[]): Element[] => sources.map((src) => ({ tagName: 'img', attributes: { src } }));

function missingAtReplay(elements: readonly Element[], captured: Adapters.ReplayAssets): { readonly missing: readonly string[]; readonly shown: readonly string[] } {
  const snapshot = { type: 0, id: 1, childNodes: elements.map((element, index) => ({ type: 2, id: index + 2, ...element, childNodes: [] })) };
  const run = { feature: 'f', scenario: 's', line: 1, status: 'passed', durationMs: 1, keyframes: [{ url: PAGE, snapshot }] } as unknown as ScenarioRun;
  const { keyframes } = publishedRun(run, withoutFolders) as unknown as { keyframes: Parameters<ReplayProjector['view']>[0] };
  const projector = new ReplayProjector(publishedAssets(captured, withoutFolders));
  const { missing } = projector.view(keyframes);
  return { missing, shown: Object.keys(projector.assetTable()) };
}

describe('the images of a capture, once published', () => {
  it.each([
    ['a secret', '/photo.png?token=t-123', 'http://localhost:4200/photo.png?token=t-123'],
    ['a folder of the machine', '/@fs/home/alice/shop/photo.png', 'http://localhost:4200/@fs/home/alice/shop/photo.png'],
  ])('are found again when their address held %s', (_what, source, served) => {
    expect(missingAtReplay(images(source), assets({ [served]: 'h1' }))).toEqual({ missing: [], shown: ['h1'] });
  });

  it('are said missing when a secret alone told two of them apart, rather than shown one for the other', () => {
    const { missing, shown } = missingAtReplay(images('/photo?token=t-1', '/photo?token=t-2'), assets({ 'http://localhost:4200/photo?token=t-1': 'h1', 'http://localhost:4200/photo?token=t-2': 'h2' }));

    expect(shown).toEqual([]);
    expect(missing).toHaveLength(1);
  });

  it('are found again when a stylesheet names them, and the stylesheet tells neither secret nor folder', () => {
    const sheet = { contentType: 'text/css', base64: Buffer.from('a{background:url("/@fs/home/alice/shop/a.png?token=t-123")}').toString('base64') };
    const published = publishedAssets(assets({ 'http://localhost:4200/a.css': 'sheet', 'http://localhost:4200/@fs/home/alice/shop/a.png?token=t-123': 'h1' }, { sheet, h1: image('one') }), withoutFolders);
    const projector = new ReplayProjector(published);
    projector.view([{ url: PAGE, snapshot: { type: 2, id: 1, tagName: 'link', attributes: { rel: 'stylesheet', href: '/a.css' }, childNodes: [] } }] as unknown as Parameters<ReplayProjector['view']>[0]);

    expect(Object.keys(projector.assetTable()).sort()).toEqual(['h1', 'sheet']);
    expect(JSON.stringify(projector.assetTable()['sheet'])).not.toMatch(/alice|t-123/);
  });

  it.each([
    ['the style of an element', { tagName: 'div', attributes: { style: 'background:url("/photo.png?token=t-123");color:red' } }],
    ['a stylesheet the page holds', { tagName: 'style', attributes: { _cssText: '.a{background:url("/photo.png?token=t-123")}.b{color:red}' } }],
    ['a list of images', { tagName: 'img', attributes: { srcset: '/photo.png?token=t-123, /other.png 2x' } }],
  ])('are found again when %s names them, the rest of its text kept', (_what, element) => {
    const served = assets({ 'http://localhost:4200/photo.png?token=t-123': 'h1', 'http://localhost:4200/other.png': 'h2' });

    expect(missingAtReplay([element], served)).toMatchObject({ missing: [], shown: expect.arrayContaining(['h1']) });
  });

  it('are kept missing in the file, their address as published, and so are those a secret alone told apart', () => {
    const captured = { ...assets({ 'http://localhost:4200/photo?token=t-1': 'h1', 'http://localhost:4200/photo?token=t-2': 'h2' }), missing: ['http://localhost:4200/@fs/home/alice/shop/gone.png'] };

    expect(publishedAssets(captured, withoutFolders).missing).toEqual(['http://localhost:4200/@fs/gone.png', 'http://localhost:4200/photo?token=%3Credacted%3E']);
  });

  it('leave a stylesheet that names a folder outside of any address without it', () => {
    const sheet = { contentType: 'text/css', base64: Buffer.from('/* from /home/alice/shop/src/a.css */').toString('base64') };

    expect(Buffer.from(publishedAssets(assets({}, { sheet }), withoutFolders).contents['sheet']!.base64, 'base64').toString()).toBe('/* from src/a.css */');
  });
});
