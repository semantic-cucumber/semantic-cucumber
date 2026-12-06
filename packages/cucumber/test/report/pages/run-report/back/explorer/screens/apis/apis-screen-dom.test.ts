// @vitest-environment happy-dom
import { CATALOGS, createTranslator } from '../../../../../../../../src/i18n';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApisScreen } from '../../../../../../../../src/report/pages/run-report/back/explorer/screens/apis/ApisScreen';
import type { ReportModel } from '../../../../../../../../src/model/judgements/project/model';
import { NO_NAVIGATION } from '../../../../../../../../src/report/shell/navigation/page-link';
import { pageContextOf } from '../../../../../../../../src/report/shell/start/page-context';
import { takeOverScreens } from '../../../../../../../../src/report/shell/start/take-over';

const translate = createTranslator(CATALOGS.en, 'en');
const recorded = (call: Record<string, unknown>) => JSON.stringify(call);
const alice = recorded({ method: 'GET', url: '/users/alice', responseStatus: 200, responseBody: '{"name":"Alice"}' });
const carol = recorded({ method: 'GET', url: '/users/carol', responseStatus: 404 });

const scenario = (key: string, label: string, run: Record<string, unknown>) => ({
  key,
  label,
  feature: `features/${key}.feature`,
  scenario: label,
  line: 1,
  gherkin: [{ text: `Given ${label}`, role: 'context', systems: [{ key: 'customers:directory:getCustomer' }] }],
  run,
});

const scenarios = [
  scenario('ships', 'Ships an <order>', { consumedQueries: [{ system: 'customers:directory:getCustomer', samples: [alice] }] }),
  scenario('loses', 'Loses a parcel', { consumedQueries: [{ system: 'customers:directory:getCustomer', samples: [carol] }] }),
];

const model = {
  apis: [
    {
      system: 'customers:directory',
      view: 'directory',
      family: 'partner',
      endpoints: [
        { key: 'customers:directory:getCustomer', kind: 'query', operation: 'Get a user', method: 'GET', path: '/users/{id}' },
        { key: 'customers:directory:findUser', kind: 'query', operation: 'Find a user' },
        { key: 'customers:directory:addAddress', kind: 'command', operation: 'Grant access' },
      ],
    },
  ],
  scenarios: scenarios.map(({ run: _run, ...rest }) => rest),
  execution: { byScenario: Object.fromEntries(scenarios.map((each) => [each.key, each.run])) },
} as unknown as ReportModel;

function openApis(): ReturnType<typeof vi.fn> {
  const openApiCompare = vi.fn();
  document.body.innerHTML = '<div id="exploreApis" data-screen="apis" data-screen-model></div>';
  takeOverScreens(
    { apis: ApisScreen as never },
    document,
    pageContextOf('en', translate as never, {}, undefined, { navigation: NO_NAVIGATION, commands: { openApiCompare } }),
    model,
  );
  return openApiCompare;
}

const element = (selector: string) => document.querySelector<HTMLElement>(selector)!;
const all = (selector: string) => Array.from(document.querySelectorAll<HTMLElement>(selector));
const mode = (name: string) => element(`#apiModeSwitch [data-mode="${name}"]`);
const operations = () => all('#apiList .api-ep-op').map((operation) => operation.textContent);

afterEach(() => {
  document.body.innerHTML = '';
});

describe('the modes of the APIs screen in components', () => {
  it('opens on the reads, the button of the writes never chosen bearing no class', () => {
    openApis();

    expect([mode('query').getAttribute('class'), mode('command').hasAttribute('class')]).toEqual(['on', false]);
    expect(operations()).toEqual(['Get a user', 'Find a user']);
  });

  it('shows the writes once asked, the reads left with an empty class as a switch of the page leaves it', () => {
    openApis();

    mode('command').click();

    expect([mode('command').getAttribute('class'), mode('query').getAttribute('class')]).toEqual(['on', '']);
    expect(operations()).toEqual(['Grant access']);
  });

  it('leaves the writes an empty class once they were shown, back on the reads', () => {
    openApis();

    mode('command').click();
    mode('query').click();

    expect([mode('query').getAttribute('class'), mode('command').getAttribute('class')]).toEqual(['on', '']);
  });

  it('forgets the endpoint chosen when the mode changes, showing the first of the other', () => {
    openApis();
    all('#apiList .api-ep')[1]!.click();

    mode('command').click();
    mode('query').click();

    expect(element('#apiDetail .api-d-op').textContent).toBe('Get a user');
  });
});

describe('the endpoints of the APIs screen', () => {
  it('marks the endpoint chosen alone and shows its sheet', () => {
    openApis();

    all('#apiList .api-ep')[1]!.click();

    expect(all('#apiList .api-ep.on').map((endpoint) => decodeURIComponent(endpoint.dataset.key ?? ''))).toEqual(['customers:directory:findUser']);
    expect(element('#apiDetail .api-d-op').textContent).toBe('Find a user');
  });

  it("writes an endpoint's route, its method apart", () => {
    openApis();

    expect(element('#apiList .api-ep-route').textContent).toBe('GET /users/{id}');
    expect(element('#apiDetail .api-d-route b').textContent).toBe('GET');
  });

  it('shows each call a mock answered, the code coloured by its kind', () => {
    openApis();

    expect(all('#apiDetail .req-code').map((code) => [code.textContent, code.className])).toEqual([
      ['200', 'req-code http-ok'],
      ['404', 'req-code http-caution'],
    ]);
  });

  it("names a mock's scenario in the markup of the catalog, the name escaped", () => {
    openApis();

    expect(element('#apiDetail .api-it-ctx').innerHTML).toBe('Context: <b>Ships an &lt;order&gt;</b>');
  });

  it('asks the page to compare a mock with the others, given every mock and the one chosen', () => {
    const openApiCompare = openApis();

    all('#apiDetail .api-cmp-btn')[1]!.click();

    const [items, base] = openApiCompare.mock.calls[0]!;
    expect([(items as unknown[]).length, base]).toEqual([2, 1]);
  });

  it('leaves on its container the screen it shows, for the guard to read', () => {
    openApis();
    mode('command').click();

    const shown = (element('#exploreApis') as HTMLElement & { shownView?: { detail: { operation?: string } } }).shownView;
    expect(shown?.detail.operation).toBe('Grant access');
  });
});
