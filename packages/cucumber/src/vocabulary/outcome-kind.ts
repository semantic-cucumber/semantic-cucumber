/**
 * A closed table held by the library. The status code gives a coarse, honest kind, never a guessed cause: a `502` is a
 * server error, not "that dependency is down", which only a declared precondition can tell.
 */
export type OutcomeKind =
  | 'nominal'
  | 'unauthenticated'
  | 'forbidden'
  | 'credentialsRefused'
  | 'notFound'
  | 'badRequest'
  | 'conflict'
  | 'businessRefusal'
  | 'tooManyRequests'
  | 'serverError'
  | 'undetermined';

/**
 * Shown for every authenticated action, "not tested" when no scenario establishes them. One too many (a `list` has no
 * 404) is a reminder, not an accusation.
 */
export const EXPECTED_CASES: readonly OutcomeKind[] = [
  'nominal',
  'unauthenticated',
  'forbidden',
  'notFound',
];

/**
 * Who may call a route, as its action declares it. Declared, never deduced from a run: a rule such
 * as "a visitor succeeds, so the route is public" would hide precisely a route opened by mistake.
 * - `authenticated`: a caller needs a token, any signed-in caller may call; unauthenticated is expected.
 * - `restricted`: a caller needs a token and a right beyond it, which the library never names: it measures a
 *   refusal, it checks no role. Unauthenticated and forbidden are expected.
 * - `public`: nobody needs one; unauthenticated and forbidden cannot happen.
 * - `login`: the route takes credentials and hands a token; a 401 there says the credentials were refused.
 */
export type HttpAccess = 'authenticated' | 'restricted' | 'public' | 'login';

// A record, so that an access added to the type cannot be left out of the lists that menus and the analysis read.
const EVERY_HTTP_ACCESS: Readonly<Record<HttpAccess, true>> = { authenticated: true, restricted: true, public: true, login: true };

export const HTTP_ACCESSES: readonly HttpAccess[] = Object.keys(EVERY_HTTP_ACCESS) as HttpAccess[];

/** Who may see a page, as it declares it. A sign-in page is a public page: `login` is no access of a page. */
export type PageAccess = Exclude<HttpAccess, 'login'>;

const EVERY_PAGE_ACCESS: Readonly<Record<PageAccess, true>> = { public: true, authenticated: true, restricted: true };

export const PAGE_ACCESSES: readonly PageAccess[] = Object.keys(EVERY_PAGE_ACCESS) as PageAccess[];

/** The accesses as an error message lists them for a person to copy: `'public' or 'authenticated'`. */
export function accessesSaid(accesses: readonly string[]): string {
  const quoted = accesses.map((access) => `'${access}'`);
  return quoted.length < 2 ? quoted.join('') : `${quoted.slice(0, -1).join(', ')} or ${quoted.at(-1)}`;
}

/** The access read where a declaration gives none the analysis can follow: the strictest, so that no case goes unowed. */
export const UNREAD_ACCESS: HttpAccess = 'restricted';

/**
 * The template of an action's cases for its access. The cases an access rules out stay listed, as not
 * applicable (`caseApplies`): a reader sees they were considered, not forgotten.
 */
export function expectedCasesFor(access: HttpAccess = UNREAD_ACCESS): readonly OutcomeKind[] {
  if (access !== 'login') return EXPECTED_CASES;
  return ['nominal', 'unauthenticated', 'forbidden', 'credentialsRefused', 'notFound'];
}

/** In display order: expected, then situational. */
export const OUTCOME_KINDS: readonly OutcomeKind[] = [
  ...EXPECTED_CASES,
  'credentialsRefused',
  'badRequest',
  'conflict',
  'businessRefusal',
  'tooManyRequests',
  'serverError',
  'undetermined',
];

const CODE_OF_KIND: Partial<Record<OutcomeKind, string>> = {
  badRequest: '400',
  unauthenticated: '401',
  credentialsRefused: '401',
  forbidden: '403',
  notFound: '404',
  conflict: '409',
  businessRefusal: '422',
  tooManyRequests: '429',
};

/** The one HTTP code a kind stands for, none for a kind several codes or none give. */
export function codeOfKind(kind: string): string | undefined {
  return CODE_OF_KIND[kind as OutcomeKind];
}

/**
 * 4xx name a situation by convention (a 401 on a login route means refused credentials); 5xx name no cause. A code
 * outside the convention stays `undetermined`, never forced into a kind.
 */
export function classifyOutcome(code: string, access: HttpAccess = 'authenticated'): OutcomeKind {
  if (/^2/.test(code)) return 'nominal';
  switch (code) {
    // A refused request, not why: a malformed payload, a business rule or a partner's 400 answer the same.
    case '400':
      return 'badRequest';
    case '401':
      return access === 'login' ? 'credentialsRefused' : 'unauthenticated';
    case '403':
      return 'forbidden';
    case '404':
      return 'notFound';
    case '409':
      return 'conflict';
    // A rule of the business refused a well-formed request: shown covered, out of every template.
    case '422':
      return 'businessRefusal';
    case '429':
      return 'tooManyRequests';
    default:
      return /^5/.test(code) ? 'serverError' : 'undetermined';
  }
}
