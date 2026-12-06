import { render } from 'preact-render-to-string';
import { FAVICON_LINK } from './logo';
import { RawMarkup, withRawMarkup } from './raw-markup';

/** What every page says of itself in its head. */
export interface DocumentHeadInput {
  readonly locale: string;
  readonly title: string;
  readonly style: string;
}

function DocumentHead({ title, style }: Omit<DocumentHeadInput, 'locale'>) {
  return (
    <head>
      <meta charset="utf-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1" />
      <RawMarkup name="favicon" />
      <title>{title}</title>
      <style dangerouslySetInnerHTML={{ __html: `\n${style}` }} />
    </head>
  );
}

/** A whole page: its head, written the same for every page, then its body as the page wrote it. */
export function htmlDocumentOf(head: DocumentHeadInput, body: string): string {
  return [
    '<!doctype html>',
    `<html lang="${head.locale}">`,
    withRawMarkup(render(<DocumentHead title={head.title} style={head.style} />), { favicon: FAVICON_LINK }),
    body,
    '</html>',
  ].join('\n');
}
