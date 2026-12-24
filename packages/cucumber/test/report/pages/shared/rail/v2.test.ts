import { describe, expect, it } from 'vitest';
import { everyJsonScriptIn } from '../../../script-data-reading';
import type { CheckResult } from '../../../../../src/model/check';
import type { ScenarioModel } from '../../../../../src/model/scenario-model';
import { actorSetting } from '../../../../model/actor-setting';
import { renderReportV2, renderFromModel } from '../../../../../src/report/pages/run-report/document/render-report';
import { buildReportModel } from '../../../../../src/model/judgements/project/model';
import { projectRail } from '../../../../../src/report/pages/shared/rail/project-rail';
import { serverPagesScriptAddress } from '../../../../../src/report/shell/served/served-apart';
import { clientScript } from '../../../../../src/report/shell/served/client-script';
import { Window } from '../../../page-window';
import { withServedScriptsInlined } from '../../../shell/served/served-scripts-inlined';
import { pageFactsIn } from '../../run-report/document/page-facts-in';
import { CATALOGS, createTranslator } from '../../../../../src/i18n';

function resultOf(models: ScenarioModel[]): CheckResult {
  return { models, actions: [], families: [], featureFiles: 1, stepFiles: 0 } as unknown as CheckResult;
}

const model: ScenarioModel = {
  feature: 'test/integration/features/order/read.feature',
  scenario: 'Lire une commande',
  line: 8,
  key: 'order/read.feature:8|Lire une commande',
  actors: ['customer'],
  actions: ['Lire une commande'],
  outcomes: ['200'],
  entities: [],
  actorSettings: [],
  resourceScope: [],
  resourceScopeExplicit: false,
  writes: [],
  dependencies: [],
};

describe('renderReportV2', () => {
  it('renders a standalone HTML page, with no placeholder left', () => {
    const html = renderReportV2(resultOf([model]));
    expect(html.startsWith('<!doctype html>')).toBe(true);
    expect(html).not.toContain('__REPORT_JSON__');
  });

  it('inserts the model as JSON, readable and consistent with the corpus', () => {
    const html = renderReportV2(resultOf([model]));
    const json = html.split('<script id="report" type="application/json">')[1]?.split('</script>')[0] ?? '';
    const parsed = JSON.parse(json);
    expect(parsed.actions.map((a: { name: string }) => a.name)).toContain('Lire une commande');
    expect(parsed.corpus.scenarios).toBe(1);
  });

  it('carries the observed role contexts in the model JSON', () => {
    const restricted: ScenarioModel = {
      ...model,
      scenario: 'Compte restreint',
      outcomes: ['403'],
      actorSettings: [actorSetting('customer', { roles: ['emailUnconfirmed'], rolesExplicit: true })],
    };
    const html = renderReportV2(resultOf([model, restricted]));
    const json = html.split('<script id="report" type="application/json">')[1]?.split('</script>')[0] ?? '';
    const parsed = JSON.parse(json);
    const action = parsed.actions.find((a: { name: string }) => a.name === 'Lire une commande');
    expect(action.contexts).toContainEqual({
      actor: 'customer',
      roles: ['emailUnconfirmed'],
      access: [],
      resourceScope: [],
      rolesExplicit: true,
      scopeExplicit: false,
      outcomes: [{ code: '403', grant: 'refused', reason: 'role' }],
      scenarios: 1,
    });
  });

  // The template renders the section on a click on an action: its title is the only trace in the HTML.
  it('embeds the rendering of the Contexts section', () => {
    expect(renderReportV2(resultOf([model]))).toContain('Contextes — acteur, rôle');
  });

  it('injects an empty CROSS_LINKS by default: no link in a single report', () => {
    const html = renderReportV2(resultOf([model]));
    expect(pageFactsIn(html).crossLinks).toEqual([]);
  });

  it('injects the cross-service links when given, for the overlay', () => {
    const built = buildReportModel(resultOf([model]));
    const html = renderFromModel(built, {
      crossLinks: [{ eventId: 'ProductUpdated', fromService: 'inventory', toService: 'orders', fromIndex: 0, toIndex: 1 }],
    });
    expect(pageFactsIn(html).crossLinks).toMatchObject([{ eventId: 'ProductUpdated', toService: 'orders' }]);
  });

  it('embeds no sheet of a use case: the dialog computes the one opened from the model the page holds', () => {
    const html = renderReportV2(resultOf([model]));
    expect(html).not.toContain('id="useCaseSheets"');
    expect(html).toContain('id="detail" data-screen="useCaseSheet" data-screen-model');
  });

  it('keeps a piece of data holding a closing tag whole: every data script of the page reads back', () => {
    const trapped = { ...model, scenario: 'fin </script> injection', actions: ['Lire </script>'] };
    const html = renderReportV2(resultOf([trapped]));
    expect(everyJsonScriptIn(html).some((data) => JSON.stringify(data).includes('fin </script> injection'))).toBe(true);
  });
});

describe('the rail of a served report', () => {
  const built = buildReportModel(resultOf([model]));

  it('opens the page on the rail it is given, its own brand, project menu and gear left aside', () => {
    const html = renderFromModel(built, { rail: '<aside class="rail">projects</aside>' });

    expect(html).toContain('<body class="with-rail">\n<aside class="rail">projects</aside>');
    expect(html).toMatch(/body\.with-rail #rptBrand, body\.with-rail #rptTitle, body\.with-rail #rptSettings \{ display: none; \}/);
  });

  // The report has none of the home's rules: the arranging dialog of its rail carries its own.
  it('draws the arranging dialog of its rail as the home does, its buttons styled and its closing part hidden', async () => {
    const rail = projectRail([{ id: 'shop', name: 'shop', path: '/work/shop', live: true, current: true }], createTranslator(CATALOGS.en, 'en'), 'en');
    const window = new Window({ url: 'http://localhost/projects/shop/execution' });
    window.document.write(withServedScriptsInlined(renderFromModel(built, { rail })));
    await window.happyDOM.waitUntilComplete();
    const styleOf = (selector: string) => window.getComputedStyle(window.document.querySelector(selector)!);

    expect(styleOf('#arrangeDone').display).toBe('none');
    expect(styleOf('#arrangeSave').backgroundColor).not.toBe(styleOf('#arrangeCancel').backgroundColor);
    await window.happyDOM.close();
  });

  it("loads the server pages' script, which gives life to the rail, after its own; a report without a rail does not", () => {
    const served = renderFromModel(built, { rail: '<aside class="rail">projects</aside>' });
    const loaded = `<script src="${serverPagesScriptAddress()}"></script>`;

    expect(served.indexOf(loaded)).toBeGreaterThan(served.indexOf(clientScript()));
    expect(renderFromModel(built)).not.toContain(loaded);
  });

  it('keeps a report written as a file as it stands, with no rail', () => {
    const html = renderFromModel(built);

    expect(html).toContain('<body>');
    expect(html).not.toContain('class="rail"');
  });
});

describe('sequence view', () => {
  const run = {
    feature: 'test/integration/features/order/read.feature',
    scenario: 'Lire une commande',
    line: 8,
    status: 'passed' as const,
    durationMs: 5,
    traceId: 'trace-xyz',
    sequence: {
      traceId: 'trace-xyz',
      steps: [
        {
          spanId: 'a',
          category: 'http.in' as const,
          name: 'GET /v1/order/:id',
          target: '/v1/order/:id',
          startUnixNano: '1',
          endUnixNano: '9',
          status: 'ok' as const,
          depth: 0,
          attributes: { 'http.request.method': 'GET', 'http.response.status_code': 200 } as Record<
            string,
            string | number | boolean
          >,
        },
        {
          spanId: 'b',
          category: 'db' as const,
          name: 'SELECT',
          target: 'orders',
          startUnixNano: '2',
          endUnixNano: '3',
          status: 'ok' as const,
          depth: 1,
          attributes: { 'db.query.text': 'SELECT 1' } as Record<string, string | number | boolean>,
        },
      ],
      lifelines: ['/v1/order/:id', 'orders'],
    },
  };

  it('offers the box↔sequence switch in the page', () => {
    const html = renderReportV2(resultOf([model]));
    expect(html).toContain('id="ucViewSwitch"');
    expect(html).toContain('data-view="sequence"');
  });

  it('carries the scenario sequence in the model JSON, under its execution key', () => {
    const html = renderReportV2(resultOf([model]), undefined, undefined, [run]);
    const json = html.split('<script id="report" type="application/json">')[1]?.split('</script>')[0] ?? '';
    const parsed = JSON.parse(json);
    const entry = parsed.execution.byScenario['order/read.feature:8|Lire une commande'];
    expect(entry.sequence.steps.map((s: { category: string }) => s.category)).toEqual(['http.in', 'db']);
    expect(entry.sequence.lifelines).toEqual(['/v1/order/:id', 'orders']);
  });
});

describe('renderReportV2 — journey', () => {
  const replayed = {
    feature: 'test/integration/features/order/read.feature',
    scenario: 'Lire une commande',
    line: 8,
    status: 'passed' as const,
    durationMs: 1,
    replay: [
      {
        moment: 'outcome' as const,
        step: 0,
        url: 'http://localhost:4300/order',
        viewport: { width: 1280, height: 720 },
        scroll: { x: 0, y: 0 },
        snapshot: { type: 0, childNodes: [{ type: 2, tagName: 'img', attributes: { src: '/logo.svg' }, childNodes: [] }] },
      },
    ],
  };
  const assets = {
    byUrl: { 'http://localhost:4300/logo.svg': 'logo' },
    contents: { logo: { contentType: 'image/svg+xml', base64: 'PHN2Zy8+' } },
    missing: [],
  };
  const embeddedRrweb = (html: string) => !html.includes('<script></script>');

  it('offers the Journey mode in the page', () => {
    expect(renderReportV2(resultOf([model]))).toContain('data-view="replay"');
  });

  it('embeds what replays offline when a scenario has snapshots', () => {
    const html = renderReportV2(resultOf([model]), undefined, undefined, [replayed], assets);
    expect(embeddedRrweb(html)).toBe(true);
    expect(html).toContain('replay-asset:logo');
    expect(html).not.toContain('http://localhost:4300/logo.svg"');
  });

  it('does not pay the weight of the replay for a report without snapshots', () => {
    expect(embeddedRrweb(renderReportV2(resultOf([model])))).toBe(false);
  });

  it('lets no </script> of the bundle cut the page', () => {
    const html = renderReportV2(resultOf([model]), undefined, undefined, [replayed], assets);
    const bundle = html.split('<script id="report"')[0]!.split('<script>').at(-1)!;
    expect(bundle.split('</script>')).toHaveLength(2);
  });
});
