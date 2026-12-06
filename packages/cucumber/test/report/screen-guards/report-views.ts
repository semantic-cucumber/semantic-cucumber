import type { ReportModel } from '../../../src/model/judgements/project/model';
import { isFrontCorpus } from '../../../src/model/judgements/project/front-facet';
import { renderFromModel } from '../../../src/report/pages/run-report/document/render-report';
import { openPage, shownText } from './page-reading';

const HOME_ZONES = ['homeHeader', 'homeBlind', 'homeCta', 'homeMatrixSec', 'homeMigrationSec', 'homeWaysSec', 'homeUncoveredSec', 'homeBetterSec', 'homeQuestionsSec'];

export interface ViewAddress {
  readonly name: string;
  readonly hash: string;
  /** The part of the page the address opens; the active tab's whole panel otherwise. */
  readonly part?: string;
}

type Address = Readonly<Record<string, string>> & { readonly part?: string };

const EXPLORE_PARTS: Readonly<Record<string, string>> = {
  actions: '#exploreActions',
  systems: '#exploreSystems',
  apis: '#exploreApis',
  events: '#exploreEvents',
  incomplete: '#exploreIncomplete',
};

const SCENARIO_VIEWS = ['box', 'sequence'] as const;
const FRONT_SCENARIO_VIEWS = ['box', 'sequence', 'replay'] as const;

function hashOf({ part: _part, ...address }: Address): string {
  return new URLSearchParams(address).toString();
}

function explored(explore: string, more: Readonly<Record<string, string>> = {}): Address {
  return { explore, ...more, part: EXPLORE_PARTS[explore] ?? '' };
}

function scenarioAddressOf(scenario: ReportModel['scenarios'][number]): string {
  const key = scenario.key ?? `${scenario.feature.split('/').pop() ?? scenario.feature}|${scenario.scenario}`;
  return key.split('|')[0] ?? key;
}

function problemsOf(model: ReportModel): string[] {
  const counts = model.incompleteness?.counts ?? {};
  return Object.entries(counts).filter(([, count]) => count > 0).map(([kind]) => kind).sort();
}

function backAddresses(model: ReportModel): Address[] {
  return [
    { tab: 'rights' },
    explored('actions'),
    ...model.actions.map((action) => explored('actions', { action: action.name })),
    explored('systems'),
    explored('apis'),
    explored('events'),
    ...(model.events ?? []).map((event) => ({ event: event.id, part: '#exploreScenario' })),
    explored('incomplete'),
    ...problemsOf(model).map((problem) => explored('incomplete', { problem })),
    ...model.scenarios.flatMap((scenario) => SCENARIO_VIEWS.map((view) => ({ scenario: scenarioAddressOf(scenario), view, part: '#exploreScenario' }))),
  ];
}

function frontAddresses(model: ReportModel): Address[] {
  const pages = (model.pages ?? []).flatMap((page) => (page.route ? [page.route] : []));
  return [
    { tab: 'pages' },
    ...pages.flatMap((page) => ['elements', 'scenarios'].map((pageView) => ({ tab: 'pages', page, pageView, part: '#fpPage' }))),
    ...['read', 'touch', 'undeclared'].map((family) => ({ tab: 'elements', family })),
    { tab: 'scenarios', part: '#fsList' },
    ...model.scenarios.flatMap((scenario) => FRONT_SCENARIO_VIEWS.map((view) => ({ scenario: scenarioAddressOf(scenario), view, part: '#fsDetail' }))),
  ];
}

/** A report as the server serves it: its buttons that write the configuration are drawn. */
export function servedPage(model: ReportModel): string {
  return renderFromModel(model, { locale: 'en', domainTagsAddress: '/__semantic-cucumber/domain-tags/project' }).replace('<head>', '<head><meta name="semantic-cucumber" content="served">');
}

/** Each part of the home as it opens: every zone, each gauge's explanation, each point of the plane, each domain's matrix. */
export async function walkHome(served: string, visit: (label: string, part: Element, document: Document) => void): Promise<void> {
  const { document, settle, close } = await openPage(served);
  const zone = (id: string) => document.getElementById(id);
  const frontHome = zone('p-front-home');
  if (frontHome !== null && frontHome.classList.contains('active')) visit('front home', frontHome, document);
  for (const id of HOME_ZONES) {
    const element = zone(id);
    if (element !== null) visit(`${id}${element.hasAttribute('hidden') ? ' (hidden)' : ''}`, element, document);
  }
  for (const stat of Array.from(document.querySelectorAll<HTMLElement>('#homeHeader .hh-stat[data-exp]'))) {
    stat.click();
    await settle();
    const explained = zone('hhExp');
    if (explained !== null) visit(`explanation of ${stat.dataset.exp}`, explained, document);
    for (const point of Array.from(document.querySelectorAll<HTMLElement>('#hhExp .plane-point, #hhExp .plane-project'))) {
      point.dispatchEvent(new (document.defaultView as unknown as typeof globalThis).Event('click', { bubbles: true }));
      const detail = document.querySelector('#hhExp .plane-detail');
      if (detail !== null) visit(`plane point ${point.getAttribute('data-domain') ?? '(project)'}`, detail, document);
    }
    stat.click();
  }
  for (const row of Array.from(document.querySelectorAll<HTMLElement>('#homeDomains .home-dom'))) {
    row.click();
    await settle();
    const matrix = row.nextElementSibling;
    if (matrix !== null) visit(`domain ${row.dataset.domain}`, matrix, document);
  }
  await close();
}

/** The home, zone by zone, with each gauge's explanation, each point of the plane and each domain's matrix opened. */
export async function homeAsShown(served: string): Promise<string> {
  const sections: string[] = [];
  await walkHome(served, (label, part) => sections.push(`## ${label}\n${shownText(part)}`));
  return `${sections.join('\n\n')}\n`;
}

/** Every view an address opens, beyond the home. */
export function viewAddressesOf(model: ReportModel): ViewAddress[] {
  const addresses = isFrontCorpus(model.pages ?? []) ? frontAddresses(model) : backAddresses(model);
  return addresses.map(({ part, ...address }) => ({ name: Object.values(address).join(' › '), hash: hashOf(address), ...(part ? { part } : {}) }));
}

/** The text of every view of a report, one section per address, opened in one page the way the reader's back button does. */
export async function viewsAsShown(served: string, addresses: readonly ViewAddress[]): Promise<string> {
  const { document, settle, close } = await openPage(served);
  const window = document.defaultView as unknown as Window & typeof globalThis;
  const sections: string[] = [];
  for (const address of addresses) {
    for (const dialog of Array.from(document.querySelectorAll('dialog[open]'))) (dialog as HTMLDialogElement).close();
    document.getElementById('navMiss')?.remove();
    window.history.pushState(null, '', `#${address.hash}`);
    window.dispatchEvent(new window.PopStateEvent('popstate'));
    await settle();
    const dialogs = Array.from(document.querySelectorAll('dialog[open]'));
    const panel = document.querySelector('.tab.active')?.getAttribute('data-panel');
    // A dialog is the view its address opens: the panel behind it is another address's.
    const opened = address.part ? document.querySelector(address.part) : panel ? document.getElementById(panel) : null;
    const shown = (dialogs.length > 0 ? dialogs : [opened])
      .filter((element): element is Element => element !== null)
      .map((element) => shownText(element));
    const missed = document.getElementById('navMiss');
    sections.push(`## ${address.name}${missed === null ? '' : `\n[address: ${shownText(missed)}]`}\n${shown.join('\n')}`);
  }
  await close();
  return `${sections.join('\n\n')}\n`;
}

/** Each line that shows a number, under the view it belongs to: what "the same numbers" is checked on. */
export function numbersOf(views: string): string {
  let view = '';
  const lines: string[] = [];
  for (const line of views.split('\n')) {
    if (line.startsWith('## ')) view = line.slice(3);
    else if (/\d/.test(line) && !line.trimStart().startsWith('[title:')) lines.push(`${view} › ${line.trim()}`);
  }
  return `${lines.join('\n')}\n`;
}
