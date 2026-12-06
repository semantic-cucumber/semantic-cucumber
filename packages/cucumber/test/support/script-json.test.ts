import { describe, expect, it } from 'vitest';
import { embedJsonInScript } from '../../src/support/script-json';
import { TRAPS_FOR_A_SCRIPT, scriptDataIn } from '../report/script-data-reading';

describe('JSON written into a script element', () => {
  it.each(TRAPS_FOR_A_SCRIPT)('reads back as it was written, even holding %s', (trap) => {
    const value = { scenario: trap, nested: [trap] };

    const page = `<script type="application/json" id="data">${embedJsonInScript(value)}</script><p>after</p>`;

    expect(JSON.parse(scriptDataIn(page, 'data'))).toEqual(value);
  });

  it('writes no "<" at all: no tag, no comment can open inside the script', () => {
    expect(embedJsonInScript({ text: TRAPS_FOR_A_SCRIPT.join(' ') })).not.toContain('<');
  });
});
