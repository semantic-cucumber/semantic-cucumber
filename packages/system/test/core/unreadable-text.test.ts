import { describe, expect, it } from 'vitest';
import { publishedSentText } from '../../src/core/unreadable-text';

describe('a text an error shows as it was sent', () => {
  it('is shown whole when it parses or does not open like JSON', () => {
    expect(publishedSentText('{"sku":"mug"}')).toBe('{"sku":"mug"}');
    expect(publishedSentText('sku=mug&quantity=2')).toBe('sku=mug&quantity=2');
  });

  it('is not quoted when it opens like JSON and does not parse', () => {
    expect(publishedSentText('{"password":hunter2}')).not.toContain('hunter2');
  });

  it('is quoted only up to the JSON a broken body carries after other text', () => {
    for (const broken of ['data: {"password":"hunter2', 'payload={"password":"hunter2', `)]}'{"token":"hunter2`]) {
      expect(publishedSentText(broken)).not.toContain('hunter2');
    }
    expect(publishedSentText('payload={"password":')).toBe('It starts with "payload=…".');
  });

  it('is shown whole when it holds a quote or a bracket without being shaped like JSON', () => {
    for (const sent of ['<order id="7"><total>42</total></order>', 'note=say "hi"&total=42', 'filter[id]=1&total=42', '--b\r\nContent-Disposition: form-data; name="note"\r\n\r\nhi']) {
      expect(publishedSentText(sent)).toBe(sent);
    }
  });

  it('masks the secrets of such a body', () => {
    const shown = publishedSentText('<login user="ada" password="hunter2"/>');

    expect(shown).not.toContain('hunter2');
    expect(shown).toContain('ada');
    expect(publishedSentText('password=hun"ter2&total=42')).toBe('password=<redacted>&total=42');
  });

  it('does not quote a broken body shaped like JSON, whatever opens it', () => {
    for (const broken of ['  ["hunter2"', '"hunter2', '{ "password": "hunter2', 'data: { "password":"hunter2', 'error: [ "hunter2",']) {
      expect(publishedSentText(broken)).not.toContain('hunter2');
    }
  });
});
