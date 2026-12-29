import type { MessageKey } from '../../../../i18n/catalogs';
import { pagesNoticesOf, publishesPages, type PagesNotice, type RepositoryPages } from '../../../../workspace/sharing/publication/pages-outcome';
import type { HubOwner, HubView } from '../../../../workspace/sharing/hub-state';
import type { HubPanel } from './hub-offer';
import { catalogText, type CatalogText } from '../../../../support/view-text';

/** Where the pages associate a repository, publish to it and fetch from it. */
export const HUB_ADDRESS = '/__semantic-cucumber/hub';

/** What shows under the title: the offer to share, the repository's line, or nothing. */
export type HubBanner = { readonly kind: 'offer'; readonly said: CatalogText } | { readonly kind: 'line' } | { readonly kind: 'nothing' };

/** The repository's line: which one, what this machine exchanged with it, what to warn of. */
export interface HubLine {
  readonly url: string;
  readonly published: CatalogText;
  readonly fetched?: CatalogText;
  readonly upToDate: boolean;
  readonly warning?: { readonly kind: 'conflicting'; readonly said: CatalogText } | { readonly kind: 'missing'; readonly said: CatalogText };
}

/** A line of the repository's news: a project's name, or one of its changes; folded past the first lines. */
export type NewsLine = { readonly name: string; readonly folded?: boolean } | { readonly said: string; readonly down: boolean; readonly folded: boolean };

export function hubBannerOf(panel: HubPanel, onGuide: boolean): HubBanner {
  const { url, refused } = panel.view;
  if (url !== undefined) return onGuide ? { kind: 'nothing' } : { kind: 'line' };
  if (refused !== undefined) return { kind: 'offer', said: catalogText('hub.offer.refused', { names: refused.names.join(', '), address: JSON.stringify(refused.address) }) };
  return { kind: 'offer', said: catalogText(panel.owner.kind === 'application' ? 'hub.offer.application' : 'hub.offer.project', { name: panel.name }) };
}

export function hubLineOf(view: HubView, momentOf: (at: Date) => string): HubLine {
  const warning = view.conflicting
    ? { kind: 'conflicting' as const, said: catalogText('hub.line.conflicting') }
    : view.missing.length > 0
      ? { kind: 'missing' as const, said: catalogText('hub.line.missing', { names: view.missing.join(', ') }) }
      : undefined;
  return {
    url: view.url ?? '',
    published: view.publishedAt === undefined ? catalogText('hub.line.never') : catalogText('hub.line.publishedAt', { date: momentOf(view.publishedAt) }),
    ...(view.fetchedAt === undefined ? {} : { fetched: catalogText('hub.line.fetchedAt', { date: momentOf(view.fetchedAt) }) }),
    upToDate: view.pending === undefined,
    ...(warning === undefined ? {} : { warning }),
  };
}

// The publication is offered only when something is left, and a run of a modified tree only says to commit first.
export function hubPendingOf(view: HubView): { readonly said: CatalogText; readonly publish: boolean } | undefined {
  if (view.pending === undefined) return undefined;
  return { said: catalogText(`hub.pending.${view.pending}` as MessageKey), publish: view.pending !== 'modified' };
}

export function hubStepsOf(lone: boolean, current: number): HubStep[] {
  const keys: MessageKey[] = lone ? ['hub.step.what', 'hub.step.create', 'hub.step.publish'] : ['hub.step.create', 'hub.step.publish'];
  return keys.map((key, index) => ({ label: catalogText('hub.step.numbered', { number: String(index + 1), step: catalogText(key) }), current: index === current - (lone ? 0 : 1) }));
}

// A project's name goes with its first line: never a name alone above the fold.
export function newsLinesOf(
  projects: readonly { readonly project: string; readonly moves: readonly { readonly said: string; readonly down?: boolean }[] }[],
  shown: number,
): { readonly lines: readonly NewsLine[]; readonly folded: number } {
  const lines: NewsLine[] = [];
  let moves = 0;
  projects.forEach((project) => {
    lines.push(project.moves.length === 0 ? { name: project.project } : { name: project.project, folded: moves >= shown });
    project.moves.forEach((move) => {
      lines.push({ said: move.said, down: move.down === true, folded: moves >= shown });
      moves += 1;
    });
  });
  return { lines, folded: Math.max(0, moves - shown) };
}

export function countedSaid(forms: readonly string[], count: number): string {
  return forms[count === 1 ? 0 : 1]!.replace(String(count === 1 ? 1 : 2), String(count));
}

export function exchangeOutcomeOf(
  exchange: 'publish' | 'fetch',
  ok: boolean,
  answer: ExchangeAnswer,
  words: Pick<HubScriptWords, 'pushed' | 'pushedAlone' | 'pages' | 'unchanged' | 'added' | 'nothingNew' | 'failed'>,
): string {
  if (!ok) return answer.said || words.failed;
  const said = exchange === 'publish' ? publishedSaid(answer, words) : (answer.added ?? 0) > 0 ? countedSaid(words.added, answer.added ?? 0) : words.nothingNew;
  return said.replace('{url}', String(answer.url));
}

function publishedSaid(answer: ExchangeAnswer, words: Pick<HubScriptWords, 'pushed' | 'pushedAlone' | 'pages' | 'unchanged'>): string {
  const { pages } = answer;
  const online = pages === undefined || (publishesPages(pages.outcome) && pages.served);
  return [
    answer.pushed ? countedSaid(online ? words.pushed : words.pushedAlone, answer.projects ?? 0) : words.unchanged,
    ...(pages === undefined ? [] : pagesNoticesOf(pages).map((notice) => words.pages[notice])),
  ].join(' ');
}

export function firstHubStepOf(lone: boolean, hasRepository: boolean): 'hubChoose' | 'hubCreate' {
  return lone && !hasRepository ? 'hubChoose' : 'hubCreate';
}

export interface HubStep {
  readonly label: CatalogText;
  readonly current: boolean;
}

/** Everything the panel shows as the server draws it; the news, the files written and the exchanges follow in its script. */
export interface HubScreen {
  readonly offer: { readonly title: CatalogText; readonly said: CatalogText; readonly ci: CatalogText; readonly later: CatalogText; readonly create: CatalogText } | null;
  readonly line: {
    readonly shared: CatalogText;
    readonly url: string;
    readonly change: CatalogText;
    readonly guide: CatalogText;
    readonly published: CatalogText;
    readonly fetched: CatalogText | null;
    readonly upToDate: CatalogText | null;
    readonly warning: { readonly said: CatalogText; readonly reassociate: CatalogText | null } | null;
  } | null;
  readonly todo: { readonly fetch: CatalogText; readonly pending: { readonly said: CatalogText; readonly publish: CatalogText | null } | null } | null;
  readonly choose: {
    readonly steps: readonly HubStep[];
    readonly title: CatalogText;
    readonly intro: CatalogText;
    readonly project: CatalogText;
    readonly projectSay: CatalogText;
    readonly application: CatalogText;
    readonly applicationSay: CatalogText;
    readonly placeholder: CatalogText;
    readonly applications: readonly string[];
    readonly cancel: CatalogText;
    readonly next: CatalogText;
  } | null;
  readonly create: {
    readonly steps: readonly HubStep[];
    readonly title: CatalogText;
    readonly say: CatalogText;
    readonly tools: readonly { readonly tool: 'gitlab' | 'github'; readonly name: string; readonly steps: readonly { readonly text: CatalogText; readonly note: CatalogText }[] }[];
    readonly label: CatalogText;
    readonly url: string;
    readonly note: CatalogText;
    readonly cancel: CatalogText;
    readonly verify: CatalogText;
  };
  readonly saved: {
    readonly steps: readonly HubStep[];
    readonly title: CatalogText;
    readonly warning: CatalogText;
    readonly pages: PagesChoiceTexts;
    readonly later: CatalogText;
    readonly publish: CatalogText;
  };
  readonly done: { readonly title: CatalogText; readonly invite: { readonly said: CatalogText; readonly guide: CatalogText } | null; readonly close: CatalogText };
}

/** What to publish: the results alone, or the pages of the report too. */
export interface PagesChoiceTexts {
  readonly question: CatalogText;
  readonly without: CatalogText;
  readonly withoutSay: CatalogText;
  readonly with: CatalogText;
  readonly withSay: CatalogText;
}

export interface HubNewsShown {
  readonly text: string;
  readonly lines: readonly NewsLine[];
  readonly more: string | null;
  readonly less: string;
}

export interface WrittenFiles {
  readonly said: string;
  readonly files: readonly { readonly project: string; readonly file: string }[];
}

export interface ExchangeShown {
  readonly title: string;
  readonly state: 'busy' | 'ok' | 'ko';
  readonly said: string | null;
  readonly detail?: string;
  readonly files: WrittenFiles | null;
}

/** What the panel says of one gesture: while it runs, then its title once it succeeded or failed. */
export interface GestureWords<Text> {
  readonly title: Text;
  readonly said: Text;
  readonly done: Text;
  readonly failed: Text;
}

/** The words the panel's script says, translated, their counted forms singular then plural. */
export interface HubScriptWords {
  readonly checking: string;
  readonly failed: string;
  readonly publishing: GestureWords<string>;
  readonly fetching: GestureWords<string>;
  readonly declaring: GestureWords<string>;
  readonly files: readonly string[];
  readonly removed: readonly string[];
  readonly pushed: readonly string[];
  readonly pushedAlone: readonly string[];
  readonly pages: Readonly<Record<PagesNotice, string>>;
  readonly unchanged: string;
  readonly added: readonly string[];
  readonly nothingNew: string;
  readonly news: { readonly new: string; readonly first: string; readonly more: readonly string[]; readonly less: string };
}

export type ExchangeAnswer = {
  readonly pushed?: boolean;
  readonly projects?: number;
  readonly added?: number;
  readonly url?: string;
  readonly said?: string;
  readonly detail?: string;
  /** Of an association: whether the repository already publishes the pages of the report. */
  readonly publishesPages?: boolean;
  /** Of a publication: what became of the pages. */
  readonly pages?: RepositoryPages;
  readonly written?: readonly { readonly project: string; readonly file: string }[];
};

function hubSavedOf(lone: boolean): HubScreen['saved'] {
  return {
    steps: hubStepsOf(lone, 2),
    title: catalogText('hub.saved.title'),
    warning: catalogText('hub.saved.warning'),
    pages: {
      question: catalogText('hub.pages.question'),
      without: catalogText('hub.pages.without'),
      withoutSay: catalogText('hub.pages.withoutSay'),
      with: catalogText('hub.pages.with'),
      withSay: catalogText('hub.pages.warning'),
    },
    later: catalogText('hub.saved.later'),
    publish: catalogText('hub.publish'),
  };
}

export function hubScreenOf(panel: HubPanel, onGuide: boolean, momentOf: (at: Date) => string): HubScreen {
  const { view } = panel;
  const banner = hubBannerOf(panel, onGuide);
  const lone = panel.applications !== undefined;
  const title = catalogText('hub.title', { name: panel.name });
  const line = banner.kind === 'line' ? hubLineOf(view, momentOf) : undefined;
  const pending = hubPendingOf(view);
  return {
    offer:
      banner.kind === 'offer'
        ? { title: catalogText('hub.offer.title'), said: banner.said, ci: catalogText('hub.offer.ci'), later: catalogText('hub.offer.later'), create: catalogText('hub.offer.create') }
        : null,
    line:
      line === undefined
        ? null
        : {
            shared: catalogText('hub.line.shared'),
            url: line.url,
            change: catalogText('hub.line.change'),
            guide: catalogText('hub.guide.open'),
            published: line.published,
            fetched: line.fetched ?? null,
            upToDate: line.upToDate ? catalogText('hub.line.upToDate') : null,
            warning: line.warning === undefined ? null : { said: line.warning.said, reassociate: line.warning.kind === 'missing' ? catalogText('hub.line.reassociate') : null },
          },
    todo:
      line === undefined
        ? null
        : { fetch: catalogText('hub.line.fetch'), pending: pending === undefined ? null : { said: pending.said, publish: pending.publish ? catalogText('hub.todo.publish') : null } },
    choose:
      panel.applications === undefined
        ? null
        : {
            steps: hubStepsOf(lone, 0),
            title,
            intro: catalogText('hub.choice.intro', { name: panel.name }),
            project: catalogText('hub.choice.project'),
            projectSay: catalogText('hub.choice.projectSay'),
            application: catalogText('hub.choice.application'),
            applicationSay: catalogText('hub.choice.applicationSay', { name: panel.name }),
            placeholder: catalogText('hub.choice.placeholder'),
            applications: panel.applications.slice(),
            cancel: catalogText('hub.cancel'),
            next: catalogText('hub.choice.next'),
          },
    create: {
      steps: hubStepsOf(lone, 1),
      title,
      say: catalogText('hub.create.say'),
      tools: (['gitlab', 'github'] as const).map((tool) => ({
        tool,
        name: tool === 'gitlab' ? 'GitLab' : 'GitHub',
        steps: (['create', 'pages', 'url'] as const).map((step) => ({ text: catalogText(`hub.${tool}.${step}` as MessageKey), note: catalogText(`hub.${tool}.${step}Note` as MessageKey) })),
      })),
      label: catalogText('hub.url.label'),
      url: view.url ?? '',
      note: catalogText('hub.url.note'),
      cancel: catalogText('hub.cancel'),
      verify: catalogText('hub.verify'),
    },
    saved: hubSavedOf(lone),
    done: { title: catalogText('hub.done.title'), invite: onGuide ? null : { said: catalogText('hub.guide.invite'), guide: catalogText('hub.guide.open') }, close: catalogText('hub.close') },
  };
}

export function hubNewsShownOf(
  ok: boolean,
  answer: { readonly news?: string; readonly cases?: readonly { readonly project: string; readonly moves: readonly { readonly said: string; readonly down?: boolean }[] }[] },
  shown: number,
  words: HubScriptWords['news'],
): HubNewsShown | null {
  const said = ok ? (words as unknown as Record<string, unknown>)[answer.news ?? ''] : undefined;
  if (!said) return null;
  const news = newsLinesOf(answer.cases || [], shown);
  return { text: String(said), lines: news.lines, more: news.folded > 0 ? countedSaid(words.more, news.folded) : null, less: words.less };
}

export function writtenFilesOf(url: string, files: readonly { readonly project: string; readonly file: string }[], words: Pick<HubScriptWords, 'files' | 'removed'>): WrittenFiles {
  return { said: countedSaid(url ? words.files : words.removed, files.length), files: files.map((file) => ({ project: file.project, file: file.file })) };
}

export function exchangeShownOf(
  kind: 'publish' | 'fetch' | 'declare',
  result: { readonly ok: boolean; readonly answer: ExchangeAnswer } | null,
  url: string,
  words: HubScriptWords,
): ExchangeShown {
  const gesture = kind === 'publish' ? words.publishing : kind === 'fetch' ? words.fetching : words.declaring;
  if (result === null) return { title: gesture.title, state: 'busy', said: gesture.said, files: null };
  const state = result.ok ? 'ok' : 'ko';
  const title = result.ok ? gesture.done : gesture.failed;
  if (kind === 'declare') {
    return result.ok
      ? { title, state, said: null, files: writtenFilesOf(url, result.answer.written || [], words) }
      : { title, state, said: result.answer.said || words.failed, ...detailOf(result), files: null };
  }
  return {
    title,
    state,
    said: exchangeOutcomeOf(kind, result.ok, result.answer, words),
    ...detailOf(result),
    files: null,
  };
}

export function urlCheckOf(
  result: { readonly ok: boolean; readonly answer: { readonly said?: string; readonly detail?: string } } | null,
  words: Pick<HubScriptWords, 'checking' | 'failed'>,
): { readonly failed: boolean; readonly said: string; readonly detail?: string } | null {
  if (result === null) return { failed: false, said: words.checking };
  return result.ok ? null : { failed: true, said: result.answer.said || words.failed, ...detailOf(result) };
}

function detailOf(result: { readonly ok: boolean; readonly answer: { readonly detail?: string } }): { detail?: string } {
  return !result.ok && result.answer.detail !== undefined ? { detail: result.answer.detail } : {};
}

/** The words the panel says itself, as its view holds them: keys of the catalog, `{url}` kept for the panel to fill. */
export interface HubWordKeys {
  readonly checking: CatalogText;
  readonly failed: CatalogText;
  readonly publishing: GestureWords<CatalogText>;
  readonly fetching: GestureWords<CatalogText>;
  readonly declaring: GestureWords<CatalogText>;
  readonly files: readonly CatalogText[];
  readonly removed: readonly CatalogText[];
  readonly pushed: readonly CatalogText[];
  readonly pushedAlone: readonly CatalogText[];
  readonly pages: Readonly<Record<PagesNotice, CatalogText>>;
  readonly unchanged: CatalogText;
  readonly added: readonly CatalogText[];
  readonly nothingNew: CatalogText;
  readonly news: { readonly new: CatalogText; readonly first: CatalogText; readonly more: readonly CatalogText[]; readonly less: CatalogText };
}

/** What the panel's gestures read: who the repository is for, where to send, the words it says itself. */
export interface HubData {
  readonly address: string;
  readonly owner: HubOwner;
  readonly url: string;
  readonly lone: boolean;
  readonly dismissKey: string;
  readonly words: HubWordKeys;
}

/** The panel whole: what it shows as the server draws it, and what its gestures read. */
export interface HubPanelView {
  readonly screen: HubScreen;
  readonly data: HubData;
}

export function hubPanelViewOf(panel: HubPanel, onGuide: boolean, momentOf: (at: Date) => string): HubPanelView {
  return { screen: hubScreenOf(panel, onGuide, momentOf), data: hubDataOf(panel) };
}

function hubDataOf(panel: HubPanel): HubData {
  const counted = (key: MessageKey): CatalogText[] => [1, 2].map((count) => catalogText(key, { count, url: '{url}' }));
  return {
    address: HUB_ADDRESS,
    owner: panel.owner,
    url: panel.view.url ?? '',
    lone: panel.applications !== undefined,
    dismissKey: `semantic-cucumber.hubOffer.${panel.owner.kind}:${panel.owner.kind === 'application' ? panel.owner.name : panel.owner.id}`,
    words: {
      checking: catalogText('hub.checking'),
      publishing: { title: catalogText('hub.publishing.title'), said: catalogText('hub.publishing'), done: catalogText('hub.done.title'), failed: catalogText('hub.publishing.failed') },
      declaring: { title: catalogText('hub.declaring.title'), said: catalogText('hub.declaring'), done: catalogText('hub.declaring.done'), failed: catalogText('hub.declaring.failed') },
      failed: catalogText('hub.failed'),
      files: counted('hub.saved.files'),
      removed: counted('hub.saved.removed'),
      pushed: counted('hub.done.pushed'),
      pushedAlone: counted('hub.done.pushedAlone'),
      pages: {
        warning: catalogText('hub.pages.warning'),
        unserved: catalogText('hub.pages.unserved'),
        undecided: catalogText('hub.pages.undecided'),
        declined: catalogText('hub.pages.declined'),
        left: catalogText('hub.pages.left'),
      },
      unchanged: catalogText('hub.done.unchanged', { url: '{url}' }),
      fetching: { title: catalogText('hub.fetching.title'), said: catalogText('hub.fetching'), done: catalogText('hub.fetched.title'), failed: catalogText('hub.fetching.failed') },
      added: counted('hub.fetched.added'),
      nothingNew: catalogText('hub.fetched.nothingNew', { url: '{url}' }),
      news: { new: catalogText('hub.news.new'), first: catalogText('hub.news.first'), more: counted('hub.news.more'), less: catalogText('hub.news.less') },
    },
  };
}

/** The panel's words said in the reader's language, as its gestures read them. */
export function hubWordsTranslated(words: HubWordKeys, translate: (text: CatalogText) => string): HubScriptWords {
  const each = (texts: readonly CatalogText[]): string[] => texts.map(translate);
  return {
    checking: translate(words.checking),
    failed: translate(words.failed),
    publishing: gestureSaid(words.publishing, translate),
    fetching: gestureSaid(words.fetching, translate),
    declaring: gestureSaid(words.declaring, translate),
    files: each(words.files),
    removed: each(words.removed),
    pushed: each(words.pushed),
    pushedAlone: each(words.pushedAlone),
    pages: {
      warning: translate(words.pages.warning),
      unserved: translate(words.pages.unserved),
      undecided: translate(words.pages.undecided),
      declined: translate(words.pages.declined),
      left: translate(words.pages.left),
    },
    unchanged: translate(words.unchanged),
    added: each(words.added),
    nothingNew: translate(words.nothingNew),
    news: { new: translate(words.news.new), first: translate(words.news.first), more: each(words.news.more), less: translate(words.news.less) },
  };
}

/** The page of the guide to feed an owner's repository from the CI. */
export function ciGuideHref(owner: HubOwner): string {
  return owner.kind === 'application' ? `/applications/${encodeURIComponent(owner.name)}/ci` : `/projects/${encodeURIComponent(owner.id)}/ci`;
}

function gestureSaid(words: GestureWords<CatalogText>, translate: (text: CatalogText) => string): GestureWords<string> {
  return { title: translate(words.title), said: translate(words.said), done: translate(words.done), failed: translate(words.failed) };
}
