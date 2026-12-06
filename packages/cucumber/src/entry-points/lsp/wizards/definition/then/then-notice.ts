import type { Translator } from '../../../../../i18n';
import type { ThenOperation } from '../../../../../authoring/templates/definition-source';
import type { EditorProject } from '../../../workspace/editor-project';
import type { WizardOption } from '../../../protocol';
import type { AskedStep } from '../../wizard-walk';

export const TECHNICAL = 'technical';

type Notice = 'appears' | 'goneAway' | 'pageShows' | 'refused' | 'browser' | 'answer' | 'serviceCalled' | 'messageSent' | 'dataChanged' | 'dataState';
type Wording = ScreenWording | 'call' | 'message' | 'createdIn' | 'updatedIn' | 'removedFrom';
type ScreenWording = 'appears' | 'gone' | 'shows';
type DataChange = 'createdIn' | 'updatedIn' | 'removedFrom';

/** What the answer tells beyond the check: whether it happened, what is read, and how to ask whether it happened. */
export interface Noticed {
  readonly operation: ThenOperation;
  readonly absent?: boolean;
  readonly reading?: 'browser' | 'page' | 'system' | 'message' | 'gone';
  readonly wording?: Wording;
}

interface NoticeIntent {
  readonly notice: Notice;
  readonly outside: boolean;
  /** The check the answer writes, as the option shows it under its label. */
  readonly written: string;
  readonly offered: (project: EditorProject, canServe: (operation: string) => boolean) => boolean;
  readonly clues?: RegExp;
  /** A weaker clue loses to a stronger one the same step holds. */
  readonly weight: number;
  /** What the answer and the refusal are not: a fact seen in one more place. */
  readonly firstOnly?: true;
}

const NEGATIVE = /\b(not|no|never|nothing|none)\b/i;
const GONE = /\b(disappears?|no longer|goes away|vanish\w*)\b/i;
const MESSAGE = /\b(notif\w*|toasts?|messages?|alerts?|banners?)\b/i;

// In the order they are offered: what the screen shows, then what happens outside it.
const NOTICES: readonly NoticeIntent[] = [
  { notice: 'appears', outside: false, written: 'Then.Fact(…).appears · .not.appears', offered: (_project, canServe) => canServe('appears'), clues: MESSAGE, weight: 2 },
  { notice: 'goneAway', outside: false, written: 'Then.Fact(…).disappears · .not.disappears', offered: (_project, canServe) => canServe('disappears'), clues: GONE, weight: 5 },
  { notice: 'pageShows', outside: false, written: 'Then.Fact(…).shown · .not.shown', offered: (_project, canServe) => canServe('shown'), clues: /\b(sees?|shows|displays?|still|remains?|stays?)\b/i, weight: 1 },
  { notice: 'refused', outside: false, written: 'Then.UI.AccessDenied', offered: (_project, canServe) => canServe('AccessDenied'), clues: /\b(is refused|is denied|is forbidden|cannot)\b/i, weight: 4, firstOnly: true },
  { notice: 'browser', outside: false, written: 'Then.Fact(…).holdsIn(Browser.…)', offered: (_project, canServe) => canServe('holdsIn'), clues: /\b(url|route|cookies?|storage|redirected)\b/i, weight: 3 },
  { notice: 'answer', outside: true, written: 'Then.Result(…).of', offered: (_project, canServe) => canServe('Result'), clues: /\b(is answered|is given|gets)\b/i, weight: 1, firstOnly: true },
  { notice: 'serviceCalled', outside: true, written: 'Then.Fact(…).requested', offered: (_project, canServe) => canServe('requested'), clues: /\b(is asked to|is called|is requested)\b/i, weight: 3 },
  { notice: 'messageSent', outside: true, written: 'Then.Fact(…).sent', offered: (_project, canServe) => canServe('sent'), clues: /\b(announces?|publishes|(is|are) (sent|emailed)|receives? an? (mail|email))\b/i, weight: 3 },
  { notice: 'dataChanged', outside: true, written: 'Then.Fact(…).createdIn · updatedIn · removedFrom', offered: (_project, canServe) => canServe('createdIn'), clues: /\b(is|are) (recorded|created|saved|stored|updated|removed|deleted)\b/i, weight: 3 },
  { notice: 'dataState', outside: true, written: 'Then.Fact(…).holdsIn(…)', offered: (_project, canServe) => canServe('holdsIn'), weight: 0 },
];

const CHECKS: Readonly<Record<Exclude<Notice, 'dataChanged'>, Noticed>> = {
  appears: { operation: 'appears', reading: 'message', wording: 'appears' },
  goneAway: { operation: 'disappears', reading: 'gone', wording: 'gone' },
  pageShows: { operation: 'shown', reading: 'page', wording: 'shows' },
  refused: { operation: 'AccessDenied' },
  browser: { operation: 'holdsIn', absent: false, reading: 'browser' },
  answer: { operation: 'Result' },
  serviceCalled: { operation: 'requested', wording: 'call' },
  messageSent: { operation: 'sent', wording: 'message' },
  dataState: { operation: 'holdsIn', reading: 'system' },
};

const DATA_CHANGES: readonly DataChange[] = ['createdIn', 'updatedIn', 'removedFrom'];

/**
 * What the user notices after the action, on the screen or outside it: the check follows from the answer, its name under
 * it. `undefined` when the author asks for the checks of the library by name.
 */
export function noticeAsked(ask: (step: AskedStep) => string, project: EditorProject, stepText: string, canServe: (operation: string) => boolean, index: number, translate: Translator): Noticed | undefined {
  const suffix = index === 1 ? '' : String(index);
  const intents = NOTICES.filter((intent) => intent.offered(project, canServe) && (index === 1 || intent.firstOnly !== true));
  const strongest = suggestedBy(intents, stepText);
  const option = (intent: NoticeIntent): WizardOption => ({
    id: intent.notice,
    label: translate(`editor.wizard.definition.notice.${intent.notice}`),
    description: translate(`editor.wizard.definition.notice.${intent.notice}.example`),
    detail: intent.written,
    tags: [],
    ...(intent.notice === strongest ? { suggested: true as const } : {}),
  });
  const group = (outside: boolean) => {
    const options = intents.filter((intent) => intent.outside === outside).map(option);
    return { label: translate(outside ? 'editor.wizard.definition.notice.outside' : 'editor.wizard.definition.notice.screen'), options: [...options.filter((candidate) => candidate.suggested), ...options.filter((candidate) => !candidate.suggested)] };
  };
  const notice = ask({
    kind: 'choice',
    id: `operation${suffix}`,
    label: translate('editor.wizard.definition.notice.label'),
    question: translate(index === 1 ? 'editor.wizard.definition.notice.question' : 'editor.wizard.definition.notice.another'),
    sections: [group(false), group(true)].filter((section) => section.options.length > 0),
    pinned: [{ id: TECHNICAL, label: translate('editor.wizard.definition.notice.technical'), description: translate('editor.wizard.definition.notice.technical.description'), tags: [] }],
    filters: [],
    // What is seen on the screen is said by whether it happened, the next question: said here, the recap would say it twice.
    recall: (told, answer) => (answer === TECHNICAL || saidByItsOccurrence(answer) ? '' : joined(chainedOnScreen(answer) ? `${told}…` : told, index, translate)),
  });
  if (notice === TECHNICAL) return undefined;
  if (notice !== 'dataChanged') return CHECKS[notice as Exclude<Notice, 'dataChanged'>];
  const change = ask({
    kind: 'choice',
    id: `dataChange${suffix}`,
    label: translate('editor.wizard.definition.notice.dataChange.label'),
    question: translate('editor.wizard.definition.notice.dataChange.question'),
    sections: [{ options: DATA_CHANGES.map((candidate) => ({ id: candidate, label: translate(`editor.wizard.definition.notice.dataChange.${candidate}`), tags: [] })) }],
    pinned: [],
    filters: [],
    recall: (told) => told,
  }) as DataChange;
  return { operation: change, wording: change };
}

export function joined(sentence: string, index: number, translate: Translator): string {
  if (index === 1) return sentence;
  return translate('editor.wizard.definition.notice.and', { notice: sentence.charAt(0).toLocaleLowerCase() + sentence.slice(1) });
}

// What the screen shows is followed by where it is read: the recap goes on with it.
function chainedOnScreen(answer: string): boolean {
  const reading = CHECKS[answer as Exclude<Notice, 'dataChanged'>]?.reading;
  return reading !== undefined && reading !== 'system';
}

function saidByItsOccurrence(answer: string): boolean {
  return isScreenWording(CHECKS[answer as Exclude<Notice, 'dataChanged'>]?.wording);
}

export function isScreenWording(wording: Wording | undefined): wording is ScreenWording {
  return wording === 'appears' || wording === 'gone' || wording === 'shows';
}

/** The labels of « Did it happen? », in the words of the effect; an absence of message keeps what a toast gone again means. */
export function occurrenceWords(wording: Wording, translate: Translator): { readonly happened: string; readonly notHappened: string; readonly notHappenedExample?: string } {
  const words = { happened: translate(`editor.wizard.definition.notice.occurrence.${wording}.happened`), notHappened: translate(`editor.wizard.definition.notice.occurrence.${wording}.notHappened`) };
  return wording === 'appears' ? { ...words, notHappenedExample: translate('editor.wizard.definition.notice.occurrence.appears.notHappened.example') } : words;
}

/** The answer the step's words point to: an absence when the step denies, the strongest clue otherwise. */
function suggestedBy(intents: readonly NoticeIntent[], stepText: string): Notice | undefined {
  const offered = (notice: Notice) => (intents.some((intent) => intent.notice === notice) ? notice : undefined);
  const strongest = intents
    .map((intent) => ({ notice: intent.notice, score: intent.clues?.test(stepText) === true ? intent.weight : 0 }))
    .filter(({ score }) => score > 0)
    .sort((left, right) => right.score - left.score)[0]?.notice;
  // « no longer » denies nothing: what was shown went away.
  if (strongest === 'refused' || strongest === 'goneAway' || !NEGATIVE.test(stepText)) return strongest;
  return offered(MESSAGE.test(stepText) || /\bnotified\b/i.test(stepText) ? 'appears' : 'pageShows');
}

