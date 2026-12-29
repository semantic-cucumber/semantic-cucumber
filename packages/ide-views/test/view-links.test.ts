import { describe, expect, it } from 'vitest';
import type { Command } from '@semantic-cucumber/cucumber/lsp-protocol';

import { ViewLinks } from '../src/view-links';

const reveal = (line: number): Command<'semanticCucumber.reveal'> => ({ title: '', command: 'semanticCucumber.reveal', arguments: [{ location: { uri: 'file:///p/a.ts', range: { start: { line, character: 0 }, end: { line, character: 0 } } } }] });

describe('the links of a view', () => {
  it('draw a text leading somewhere as a link to the command it runs, the page knowing only its index', () => {
    const links = new ViewLinks();

    expect(links.text({ text: 'ordersDb <db>', link: reveal(3) })).toBe('<a href="#" data-command="0">ordersDb &#60;db&#62;</a>');
    expect(links.text({ text: 'Archive', link: reveal(8) })).toBe('<a href="#" data-command="1">Archive</a>');
    expect(links.commandAt(1)).toEqual(reveal(8));
  });

  it('draw a text leading nowhere as text', () => {
    const links = new ViewLinks();

    expect(links.text({ text: 'a & b' })).toBe('a &#38; b');
    expect(links.commandAt(0)).toBeUndefined();
  });
});

describe('the links of a view drawn again', () => {
  it('still name the command of a link clicked before the page showed the new view', () => {
    const before = new ViewLinks();
    const refund = before.register(reveal(3));
    const after = before.redrawn();
    const ship = after.register(reveal(8));

    expect(after.commandAt(refund)).toEqual(reveal(3));
    expect(after.commandAt(ship)).toEqual(reveal(8));
  });

  it('forget the view before the last, which no page shows any more', () => {
    const first = new ViewLinks();
    const refund = first.register(reveal(3));

    expect(first.redrawn().redrawn().commandAt(refund)).toBeUndefined();
  });
});
