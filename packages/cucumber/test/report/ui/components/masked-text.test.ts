import { CATALOGS, createTranslator } from '../../../../src/i18n';
import { h, type VNode } from 'preact';
import { render } from 'preact-render-to-string';
import { describe, expect, it } from 'vitest';
import { PageContextRoot, pageContextOf } from '../../../../src/report/shell/start/page-context';
import { MaskedText } from '../../../../src/report/ui/components/MaskedText';

const context = pageContextOf('en', createTranslator(CATALOGS.en, 'en') as never);
function rendered<Props>(node: VNode<Props>): string {
  return render(h(PageContextRoot.Provider, { value: context }, node));
}

describe('a text the run wrote, on a page of the report', () => {
  it('says over each value the run masked why it is masked, and how to have it shown', () => {
    const shown = rendered(h(MaskedText, { text: '{"email":"alice@demo-shop.test","password":"<redacted>"}' }));

    expect(shown).toBe(
      '{&quot;email&quot;:&quot;alice@demo-shop.test&quot;,&quot;password&quot;:&quot;<span class="masked-value" title="The run masked this value because its name or its shape is that of a secret. To show it, add its name to secrets.show in semantic-cucumber.json and run again. A value shaped as a token stays masked.">&lt;redacted></span>&quot;}',
    );
  });

  it('is written as it stands when the run masked nothing in it', () => {
    expect(rendered(h(MaskedText, { text: 'page=2&sort=price' }))).toBe('page=2&amp;sort=price');
  });
});
