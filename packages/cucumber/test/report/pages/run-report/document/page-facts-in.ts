import type { PageFacts } from '../../../../../src/report/pages/run-report/document/page-facts';

/** What Node wrote of a page's facts, as the page's script reads them (13·3). */
export function pageFactsIn(html: string): PageFacts {
  const written = /<script id="pageFacts" type="application\/json">([\s\S]*?)<\/script>/.exec(html);
  if (written === null) throw new Error('The page carries no facts.');
  return JSON.parse(written[1]!) as PageFacts;
}
