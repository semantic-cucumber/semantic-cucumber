import { CATALOGS } from '../../../../src/i18n';
import { Window } from '../../page-window';
import { describe, expect, it } from 'vitest';
import { clientScript, inlinedScript } from '../../../../src/report/shell/served/client-script';

describe('a script written into the page', () => {
  it('cannot end its element early', () => {
    expect(inlinedScript('a = "</script>"; b = "</SCRIPT>"')).toBe('a = "<\\/script>"; b = "<\\/SCRIPT>"');
  });

  it('spells an entity so that no HTML reader decodes it, and leaves the operators alone', () => {
    expect(inlinedScript('x = "&quot;" + "&#39;" + "&gt"; y = a && b & c')).toBe('x = "\\u0026quot;" + "\\u0026#39;" + "\\u0026gt"; y = a && b & c');
  });
});

describe('the script of the report components', () => {
  it('is one inline script, which the page cannot end early', () => {
    const script = clientScript();

    expect(script.startsWith('<script>')).toBe(true);
    expect(script.endsWith('</script>')).toBe(true);
    expect(script.slice('<script>'.length, -'</script>'.length)).not.toMatch(/<\/script/i);
  });

  it('reads, in a page parsed by happy-dom, exactly as it is written', async () => {
    const window = new Window({ settings: { enableJavaScriptEvaluation: false } });
    const written = clientScript().slice('<script>'.length, -'</script>'.length);
    window.document.write(`<!doctype html><html><body><script>${written}</script></body></html>`);

    expect(window.document.querySelector('script')!.textContent).toBe(written);
    await window.happyDOM.close();
  });

  it('carries no catalog: the page already holds them, and lends them through its bridge', () => {
    const wordings = [
      CATALOGS.en['blind.useCases.fix'],
      CATALOGS.fr['blind.useCases.fix'],
      (CATALOGS.en['common.scenarios'] as { readonly other: string }).other,
    ];

    for (const wording of wordings) expect(clientScript()).not.toContain(wording);
  });

  it('runs in a page without a bridge, as in a page no template script prepared, and changes nothing', async () => {
    const window = new Window();
    const errors: unknown[] = [];
    window.addEventListener('error', (event) => errors.push((event as unknown as { error: unknown }).error));
    window.document.write(`<!doctype html><html><body><section id="p-home" data-screen="home"><b>kept</b></section>${clientScript()}</body></html>`);
    await window.happyDOM.waitUntilComplete();

    expect(errors).toEqual([]);
    expect(window.document.getElementById('p-home')!.innerHTML).toBe('<b>kept</b>');
    await window.happyDOM.close();
  });
});
