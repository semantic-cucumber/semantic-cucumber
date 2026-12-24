import { Window } from '../../page-window';
import { describe, expect, it } from 'vitest';
import { SERVED_BY_SERVER, SERVER_PAGE_MARK, STATIC_SITE_MARK, withPageMark } from '../../../../src/report/shell/served/served-page';

/** Whether a page at that address, holding that markup, believes the server is behind it. */
async function believesServed(address: string, html: string): Promise<boolean> {
  const window = new Window({ url: address });
  window.document.write(`${html}<script>window.verdict = ${SERVED_BY_SERVER};</script>`);
  await window.happyDOM.waitUntilComplete();
  const verdict = (window as unknown as { verdict: boolean }).verdict;
  await window.happyDOM.close();
  return verdict;
}

describe('the mark of a page', () => {
  it('goes at the top of the head', () => {
    expect(withPageMark('<html><head><title>t</title></head></html>', SERVER_PAGE_MARK)).toBe(`<html><head>${SERVER_PAGE_MARK}<title>t</title></head></html>`);
  });

  it('goes after the doctype of a page without a head, where the parser opens one', () => {
    expect(withPageMark('<!doctype html><p>x</p>', SERVER_PAGE_MARK)).toBe(`<!doctype html>${SERVER_PAGE_MARK}<p>x</p>`);
  });

  it('goes before a fragment that has neither', () => {
    expect(withPageMark('<p>x</p>', STATIC_SITE_MARK)).toBe(`${STATIC_SITE_MARK}<p>x</p>`);
  });
});

describe('whether a page has the server behind it', () => {
  it('is so for a page bearing the server mark', async () => {
    expect(await believesServed('http://localhost:4242/projects/api/', withPageMark('<html><head></head><body>', SERVER_PAGE_MARK))).toBe(true);
  });

  it('is not so for a report file another web server answers over http', async () => {
    expect(await believesServed('http://localhost:8766/semantic-report.html', '<html><head></head><body>')).toBe(false);
  });

  it('is not so for a report opened as a file, nor for a page exported for Pages', async () => {
    expect(await believesServed('file:///work/reports/semantic-report.html', '<html><head></head><body>')).toBe(false);
    expect(await believesServed('https://team.gitlab.io/site/projects/api/', withPageMark('<html><head></head><body>', STATIC_SITE_MARK))).toBe(false);
  });
});
