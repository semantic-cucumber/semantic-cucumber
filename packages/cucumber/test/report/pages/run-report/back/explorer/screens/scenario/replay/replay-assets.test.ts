import { describe, expect, it } from 'vitest';
import { replayDocumentsOf } from '../../../../../../../../../src/report/pages/run-report/back/explorer/screens/scenario/replay/replay-assets';

// The page of a replay's frame, as the rebuild reads it: its shared nodes restored, its assets inlined.

describe('the page of a frame', () => {
  it('names each captured file by a data URI, a stylesheet with what it names inlined in turn', () => {
    const { documentOf } = replayDocumentsOf({
      replayAssets: {
        logo: { contentType: 'image/png', base64: 'AAAA' },
        font: { contentType: 'font/woff2', base64: 'BBBB' },
        theme: { css: '@font-face { src: url(replay-asset:font) }' },
      },
    });

    const page = documentOf({ snapshot: { type: 0, src: 'replay-asset:logo', href: 'replay-asset:theme' } as never }) as Record<string, string>;

    expect(page['src']).toBe('data:image/png;base64,AAAA');
    expect(decodeURIComponent(page['href']!)).toBe('data:text/css;charset=utf-8,@font-face { src: url(data:font/woff2;base64,BBBB) }');
  });

  it('gives a stylesheet kept once for the run its text back where a frame names it', () => {
    const { documentOf } = replayDocumentsOf({ replayAssets: { main: { css: 'body { color: red }' } } });

    expect(documentOf({ snapshot: { style: 'replay-css:main' } as never })).toEqual({ style: 'body { color: red }' });
  });

  it('leaves empty what the run did not capture', () => {
    const { documentOf } = replayDocumentsOf({});

    expect(documentOf({ snapshot: { src: 'replay-asset:gone', style: 'replay-css:gone' } as never })).toEqual({ src: '', style: '' });
  });

  it('restores a snapshot shared between frames from the run node table, its nodes numbered in order', () => {
    const { snapshotOf } = replayDocumentsOf({ replayNodes: { root: { type: 0, c: ['body'] }, body: { type: 2, tagName: 'body' } } });

    expect(snapshotOf({ snapshot: { shared: 'root' } })).toEqual({ id: 1, type: 0, childNodes: [{ id: 2, type: 2, tagName: 'body' }] });
  });

  it('keeps a frame of an older report, which embedded its whole tree, and a frame not yet arrived', () => {
    const { snapshotOf } = replayDocumentsOf(null);
    const tree = { id: 1, type: 0 };

    expect([snapshotOf({ snapshot: tree as never }), snapshotOf({ snapshot: null })]).toEqual([tree, null]);
  });
});
