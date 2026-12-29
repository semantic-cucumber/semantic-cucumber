/** A view of the report, as its address names it. Every field is optional: absent, the report chooses. */
export interface ReportAddress {
  readonly tab?: string;
  readonly explore?: string;
  /** The problem filtered among the incomplete scenarios: a family or a kind. */
  readonly problem?: string;
  readonly action?: string;
  readonly event?: string;
  readonly scenario?: string;
  readonly way?: string;
  readonly stack?: string;
  readonly view?: string;
  readonly page?: string;
  readonly pageView?: string;
  /** On a front's Elements, the family shown: what is read, what is acted on, what no declaration names. */
  readonly family?: string;
  readonly lang?: string;
  readonly embed?: string;
}

export interface ReportAddressCodec {
  /** The address of a location: the query, then the fragment, which wins. Unknown keys and values are dropped. */
  read(search: string, hash: string): ReportAddress;
  /** The fragment of an address, its keys in a fixed order, so one view has one address. */
  write(address: ReportAddress): string;
  /** The same location in another language: the query loses its language, which the fragment then holds alone. */
  inLanguage(search: string, hash: string, lang: string): { readonly search: string; readonly hash: string };
}

/**
 * Self-contained, since the report inlines it through `toString()`: nothing from outside its body.
 * The fragment carries the address because it is rewritten without reload, `file://` included; the query
 * is read too, for an iframe written `report.html?embed=replay&scenario=…`.
 */
export function createReportAddress(): ReportAddressCodec {
  const ORDER = ['tab', 'explore', 'problem', 'action', 'event', 'scenario', 'way', 'stack', 'view', 'page', 'pageView', 'family', 'lang', 'embed'] as const;
  const CLOSED: Partial<Record<(typeof ORDER)[number], readonly string[]>> = {
    tab: ['summary', 'explorer', 'rights', 'useCases', 'pages', 'elements', 'scenarios'],
    explore: ['actions', 'systems', 'scenario', 'apis', 'events', 'incomplete', 'failures'],
    problem: ['testGaps', 'outOfCoverage', 'undefinedStep', 'unassertedEffect', 'uncalledMock', 'missedOutage', 'unmockedQuery', 'earlyEmptiness', 'classicGiven', 'classicThen', 'noUseCase', 'severalActs'],
    view: ['box', 'sequence', 'replay'],
    pageView: ['elements', 'scenarios'],
    family: ['read', 'touch', 'undeclared'],
    embed: ['box', 'sequence', 'replay'],
  };
  const ALIASES: Readonly<Record<string, (typeof ORDER)[number]>> = { locale: 'lang' };

  function parse(text: string): Record<string, string> {
    const found: Record<string, string> = {};
    const params = new URLSearchParams(text.replace(/^[?#]/, ''));
    params.forEach((value, rawKey) => {
      const key = ALIASES[rawKey] ?? rawKey;
      if (!(ORDER as readonly string[]).includes(key) || value === '') return;
      const allowed = CLOSED[key as (typeof ORDER)[number]];
      if (allowed !== undefined && !allowed.includes(value)) return;
      found[key] = value;
    });
    return found;
  }

  function read(search: string, hash: string): ReportAddress {
    return { ...parse(search), ...parse(hash) };
  }

  function write(address: ReportAddress): string {
    const params = new URLSearchParams();
    for (const key of ORDER) {
      const value = address[key];
      if (value !== undefined && value !== '') params.set(key, value);
    }
    const text = params.toString();
    return text === '' ? '' : `#${text}`;
  }

  // A language left in the query, or an older one in the fragment, would win over the new one at reload.
  function inLanguage(search: string, hash: string, lang: string): { readonly search: string; readonly hash: string } {
    const query = new URLSearchParams(search.replace(/^\?/, ''));
    Object.keys(ALIASES).concat('lang').forEach((key) => query.delete(key));
    const rest = query.toString();
    return { search: rest === '' ? '' : `?${rest}`, hash: write({ ...read(search, hash), lang }) };
  }

  return { read, write, inLanguage };
}
