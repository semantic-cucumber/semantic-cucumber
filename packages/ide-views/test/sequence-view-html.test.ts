import { describe, expect, it } from 'vitest';

import { renderSequenceView } from '../src/sequence-view-html';

import { SEQUENCE } from './run-views.fixture';

describe('the sequence of a scenario', () => {
  const html = renderSequenceView(SEQUENCE);

  it('draws a lifeline per participant, headed by its name and the icon of what it is, the application set apart', () => {
    expect(html.match(/<line class="seq-life"/g)).toHaveLength(3);
    expect(html).toContain('<g class="seq-head seq-head-sut">');
    expect(html).toContain('<text x="325" y="52" text-anchor="middle">shipping<title>shipping</title></text>');
    expect(html).toMatch(/<g class="seq-icon" transform="translate\(535,29\)"[^>]*><ellipse/);
  });

  it('draws each arrow in order, coloured by what it carries, a return dashed back to the caller', () => {
    expect(html).toMatch(/<g class="seq-hit seq-c-http-in" data-detail="0">[\s\S]*?<line class="seq-message" x1="115" y1="110" x2="325" y2="110"\/>/);
    expect(html).toMatch(/<g class="seq-hit seq-c-db" data-detail="1">/);
    expect(html).toMatch(/<g class="seq-hit seq-c-http-in" data-detail="2">[\s\S]*?<line class="seq-return" x1="325" y1="218" x2="115" y2="218"\/>[\s\S]*?↳ GET \/orders/);
  });

  it('keeps the detail of each arrow, its payloads as written, the rows a write carried as a table', () => {
    expect(html).toContain('<template id="seq-detail-0" data-title="GET /orders — GET /orders/o-2"><div class="muted">Request received by shipping</div><pre>—</pre><div class="muted">Response of shipping</div><pre>{&#34;id&#34;:1}</pre></template>');
    expect(html).toContain('<template id="seq-detail-1" data-title="INSERT shipments"><div class="muted">1 row written</div><div class="seq-table"><table><tr><th>id</th><th>status</th></tr><tr><td>s-1</td><td>DONE</td></tr></table></div></template>');
  });

  it('says how to read it, and folds the technical calls apart', () => {
    expect(html).toContain('<p class="seq-foot">2 exchanges of the use case. Click an arrow for its details.</p>');
    expect(html).toContain('<details class="seq-technical"><summary>1 technical call (auth, infra) — outside the use case</summary><ul><li>token POST /auth</li></ul></details>');
  });

  it('says why there is nothing to draw', () => {
    expect(renderSequenceView({ unavailable: 'No sequence for this scenario.' })).toBe('<div class="seq-empty">No sequence for this scenario.</div>');
  });
});
