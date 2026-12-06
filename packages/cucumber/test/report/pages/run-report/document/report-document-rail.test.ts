import { CATALOGS, createTranslator } from '../../../../../src/i18n';
import { describe, expect, it } from 'vitest';
import { reportDocumentOf, type ReportDocumentInput } from '../../../../../src/report/pages/run-report/document/ReportDocument';

const translate = createTranslator(CATALOGS.en, 'en');

const input = (rail: ReportDocumentInput['rail']): ReportDocumentInput => ({
  locale: 'en',
  translate: translate as ReportDocumentInput['translate'],
  logoMark: '<svg class="mark"></svg>',
  frameTitle: '',
  rail,
  style: '.report { color: red; }',
  screens: {},
  data: {},
  scripts: { rrweb: '', client: '', presence: '' },
});

const headOf = (html: string) => html.slice(html.indexOf('<head>'), html.indexOf('</head>'));
const bodyOf = (html: string) => html.slice(html.indexOf('<body'));

describe('the document of a report beside the rail', () => {
  it('carries the style of the rail in its head, read before the page first shows: the transition from a home asks for it there', () => {
    const html = reportDocumentOf(input({ markup: '<aside class="rail"></aside>', style: '@view-transition { navigation: auto; } .rail { color: green; }' }));

    expect(headOf(html)).toContain('@view-transition { navigation: auto; }');
    expect(headOf(html).indexOf('.report { color: red; }')).toBeLessThan(headOf(html).indexOf('.rail { color: green; }'));
    expect(bodyOf(html)).not.toContain('<style>');
    expect(bodyOf(html)).toContain('<aside class="rail"></aside>');
  });

  it('carries the report style alone without the rail', () => {
    const html = reportDocumentOf(input(null));

    expect(headOf(html)).toContain('.report { color: red; }');
    expect(html).not.toContain('<aside class="rail"');
  });
});
