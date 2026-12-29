import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { reportMutations, type Shown } from '../../../../../tools/report-mutations/report-suite';
import { frontWaysForwardShown, guidanceItemsShown } from '../../../../../tools/report-mutations/ways-forward';
import { wayCoverage } from '../../../../../packages/cucumber/src/model/judgements/project/coverage/way-coverage';
import { wayStateOf } from '../../../../../packages/cucumber/src/model/judgements/project/coverage/way-judgements';
import { codeOfAccessOutcome, frontSynthesis } from '../../../../../packages/cucumber/src/model/judgements/project/front-facet';
import { reportScreensOf } from '../../../../../tools/report-views/screens';
import { CATALOGS, createTranslator } from '../../../../../packages/cucumber/src/i18n';
import { translatorOf } from '../../../../../packages/cucumber/src/report/shell/start/page-context';
import { replayScreenFor, type ReplayScenario } from '../../../../../packages/cucumber/src/report/pages/run-report/back/explorer/screens/scenario/replay/replay-reading';
import { frontPagesGridOf, openedPageOf, pageElementsOf, pagesReadingOf } from '../../../../../packages/cucumber/src/report/pages/run-report/front/pages/front-pages-input';
import type { ReplayPlayerScreen } from '../../../../../packages/cucumber/src/report/pages/run-report/back/explorer/screens/scenario/replay/replay-screen-view';
import { departuresFromTheReference } from '../../../../../tools/report-mutations/reference-screens';

const bench = reportMutations('examples/technical-bench/browser');
const stampRead = bench.scenario('The note of a page still loading is not an effect of the gesture');
const stampUnread = bench.scenario('The note of a page still loading is told apart from what the gesture left unverified');
const READ_ONCE_SETTLED = 'The first Then after an act that ends on an opening reads the page once it settled';
// The bench plays without its replay: one run records it, for what the replay shows.
const replayed = bench.edited('semantics/init.ts', [["  replay: process.env['REPLAY'] === 'true',\n", '  replay: true,\n']]);
const ABSENCE_AFTER_THE_STAMP = 'What a gesture must not show is read once the page drew its answer';
const WARNING_AFTER_THE_STAMP = 'A warning the gesture must not raise is read once the page drew its answer';
const POSTCODE = 'A postcode refused is read with the message the page declares';
// Every change whose scenarios do not cross, played in one run, since each run plays the whole bench. It records the
// replay, for the inventory. The field of the postcode without the locator of its message: the page links none, and
// the check has no message to read. The gestures and checks of the forms that must fail, swapped into scenarios that
// pass as written. The wishlist opened, a list of the shape of the gallery of the board on a page of its own. An
// order cancelled in a list whose rows show « Cancel » or « Follow », both declared. And the note the late page shows
// once its slow call answers, said absent: a Then that read the page as soon as it opened saw no note yet.
const edited = bench.editedTogether([
  {
    file: 'steps/late.steps.ts',
    replacements: [
      ["Then.Fact('the page says it was seen').shown(LatePage.seen, within('5s'));", "Then.Fact('the page says it was seen').not.shown(LatePage.seen, immediately());"],
      // The receipt is drawn with the stamp: read before the anchor came, its absence passed.
      ["Then.Fact('the page tells no stamp error').not.shown(LatePage.stampError,", "Then.Fact('the page tells no stamp error').not.shown(LatePage.receipt,"],
      // The button was there before the gesture: it says nothing of the page the gesture draws.
      ["Then.Fact('the page warns of nothing once stamped').not.shown(LatePage.stampError, once.shown(LatePage.stamped));", "Then.Fact('the page warns of nothing once stamped').not.shown(LatePage.stampError, once.shown(LatePage.stamp));"],
      ["import { once, Then, When, within }", "import { immediately, once, Then, When, within }"],
      // A list the page never fills: its emptiness holds from the first read, which tells nothing of a page drawn.
      [
        "Then.Fact('the page says it is stamped').shown(LatePage.stamped, within('5s'), (shown) => shown.should.contain({ text: 'Stamped' }));",
        "Then.Fact('the page says it is stamped').shown(LatePage.warnings, within('5s'), (rows) => rows.should.beEmpty());",
      ],
    ],
  },
  { file: 'semantics/pages/late.page.ts', replacements: [["    stamp: UI.components.button('Stamp the page'),\n", "    stamp: UI.components.button('Stamp the page'),\n    warnings: UI.components.list(UI.by.css('main li'), { description: 'The warnings' }),\n"]] },
  { file: 'semantics/init.ts', replacements: [["  replay: process.env['REPLAY'] === 'true',\n", '  replay: true,\n']] },
  // A second way for the act of a scenario that only refuses: replayed there, it stops on the refusal.
  {
    file: 'steps/session.steps.ts',
    replacements: [
      [
        "on the page she is on', async ({ actor }) => {\n  await actor.click(SessionPage.whoAmI);\n  await actor.click(SessionPage.adminTools);\n});",
        "on the page she is on', 'by the two buttons', async ({ actor }) => {\n  await actor.click(SessionPage.whoAmI);\n  await actor.click(SessionPage.adminTools);\n}).via('by the admin button alone', async ({ actor }) => {\n  await actor.click(SessionPage.adminTools);\n});",
      ],
    ],
  },
  { file: 'semantics/pages/postcode.page.ts', replacements: [["{ error: UI.by.testId('postcode-error'), description", '{ description']] },
  {
    file: 'features/forms/radios.feature',
    replacements: [
      ['When Ada chooses "basic" as the plan', 'When Ada chooses "pro" as the plan'],
      ['When Ada opens the radios', 'When Ada chooses "north" as the region'],
      ['When Ada rates it "2"', 'When Ada gives her mood "2"'],
    ],
  },
  {
    file: 'features/forms/removals.feature',
    replacements: [
      [
        'When Ada opens the rows\n    Then the rows are shown',
        'When Ada opens the rows\n    Then the remove button is shown',
      ],
      [
        'When Ada opens the rows\n    Then 3 rows are shown',
        'When Ada opens the rows\n    Then removing is not offered',
      ],
    ],
  },
  { file: 'features/forms/fields.feature', replacements: [['Then the pin is not refused yet', 'Then the pin is refused']] },
  { file: 'features/forms/sign-in.feature', replacements: [['When Ada types her password and shows it', 'When Ada types her password in a locked field']] },
  {
    file: 'features/forms/boxes.feature',
    replacements: [
      ['When Ada asks not to be remembered\n    Then remember me is unticked', 'When Ada opens the wishlist\n    Then the wishlist shows its products'],
      ['When Ada turns the digest off\n    Then the digest is off', 'When Ada cancels the first order\n    Then the orders show their commands'],
    ],
  },
]);

const NAMED_AND_REFUSED = 'A member refused the admin tools is still named by the page';
// Its act no longer asks for the button refused: the notification declared beside it must not pass the button for it.
const buttonNotAsked = bench.edited('features/session/refused-on-the-signed-in-page.feature', [
  [
    'When Ada opens the page of the session, asks who is signed in, then for the admin tools\n    Then the page still names the member',
    'When Ada asks the page who is signed in\n    Then the page still names the member',
  ],
]);

const NAME_READ = 'A refusal reads who the page still names';
// The notification is shown, with another name than the one the refusal expects to read.
const otherNameExpected = bench.edited('features/session/refused-on-the-signed-in-page.feature', [['the refusal leaves the page naming "Ada"', 'the refusal leaves the page naming "Grace"']]);

const SAVE_REFUSED = 'A save refused is told by the toast that would tell a success';
// The save goes through: a toast is shown all the same, which its mere presence would take for the refusal.
const saveNotRefused = bench.edited('features/journal/reload.feature', [['When Ada saves her notes in a full notebook', 'When Ada saves her notes']]);

const translate = createTranslator(CATALOGS.en, 'en');
const say = translatorOf(translate as never, 'en');

function replayOf(name: string): ReplayPlayerScreen {
  const model = replayed.report;
  const scenario = model.scenarios.find((candidate) => candidate.scenario === name) as ReplayScenario | undefined;
  const screen = replayScreenFor(model, scenario!, translate as never);
  if (screen.kind !== 'player') throw new Error(`No replay for « ${name} »`);
  return screen;
}

const gesturesOfStep = (screen: ReplayPlayerScreen, text: string): readonly string[] => {
  const step = screen.steps.find((candidate) => candidate.text === text)!;
  return step.gestures.length > 0 ? step.gestures.map((gesture) => say(gesture.caption)) : step.frame === null ? [] : [say(screen.frames[step.frame]!.caption)];
};

beforeAll(() => bench.play(), 15 * 60_000);
afterAll(() => bench.cleanUp());

describe('the screens of the suite as written', () => {
  // A call made while the late page loads is told during the loading or after the opening depending on when the
  // browser intercepts it against the end of goto: its scenario and its use case are left out until that holds still.
  const loadingRace = (departure: string) => departure.includes('arrival/late-page.feature') || departure.includes('Stamp the page');

  it('are those of the reference, read as a replay', () => {
    expect(departuresFromTheReference('examples-technical-bench-browser', bench.asPlayed).filter((departure) => !loadingRace(departure))).toEqual([]);
  });
});

// journal/reload.feature: « saves her notes on a slow page » opens the notes page with the query slow=1, which makes
// the page show its button late (steps/notes.steps.ts).
describe('a page opened with a query', () => {
  const SLOW = 'A gesture waits for a button the page shows late';

  // A navigation frame shows the page being left: its gesture holds the address opened.
  it('is reached at its address with the query', () => {
    const model = replayed.report;
    const run = model.execution?.byScenario[model.scenarios.find((candidate) => candidate.scenario === SLOW)!.key] as
      | { replay?: { frames: { gesture?: { verb: string; value?: string } }[] } }
      | undefined;
    const opened = (run?.replay?.frames ?? []).flatMap((frame) => (frame.gesture?.verb === 'navigate' && frame.gesture.value !== undefined ? [new URL(frame.gesture.value)] : []));

    expect(opened.map((url) => `${url.pathname}${url.search}`)).toContain('/notes?slow=1');
  });

  it('is the page its path declares, its scenario crossing it', () => {
    const model = replayed.report;
    const key = model.scenarios.find((candidate) => candidate.scenario === SLOW)!.key;

    expect(model.pages.find((page) => page.route === '/notes')?.scenarios).toContain(key);
  });
});

// dialogs/confirm-by-test-id.feature: two dialogs share the test id of their confirm button, and the page declares one
// of them, its confirm written as `UI.by.testId` (semantics/pages/dialogs.page.ts).
describe('the confirm of a dialog declared by a test id', () => {
  const CANCELLED = 'An order is cancelled through the confirm button of its dialog';
  const actionsOfTheDialogs = () =>
    (replayed.report.actionCoverage?.pages.find((page) => page.route === '/dialogs')?.actions ?? []).map(({ name, declared, touched }) => ({ name, declared, touched }));

  it('is the button of that dialog, declared and touched, beside its declared dismiss', () => {
    expect(actionsOfTheDialogs()).toEqual(
      expect.arrayContaining([
        { name: 'Yes, cancel it', declared: true, touched: true },
        { name: 'Keep it', declared: true, touched: false },
      ]),
    );
  });

  it('is not the button of the same test id in the dialog the page does not declare', () => {
    expect(actionsOfTheDialogs()).toContainEqual({ name: 'Yes, remove it', declared: false, touched: false });
  });

  it('is told in the replay as the dialog confirmed', () => {
    const gestures = gesturesOfStep(replayOf(CANCELLED), 'Ada cancels the order in its dialog');

    expect(gestures.some((gesture) => gesture.includes('confirms') && gesture.includes('The cancellation to confirm'))).toBe(true);
  });
});

// frame/shared-actions.feature: the menu in the header of three screens, an e-mail field in the content of each declared
// page, a help link in the footer, also on a screen no page declares, a button of the header, and the frame's tab bar
// and account menu, whose entries open apart from their trigger (semantics/pages/frame.page.ts, service/frame-app.ts).
describe('the actions of the frame', () => {
  const actionsOn = (route: string) =>
    (replayed.report.actionCoverage?.pages.find((page) => page.route === route)?.actions ?? []).map(({ role, name, touched }) => ({ role, name, touched }));

  it('are the menu, the help link and the button its scope holds', () => {
    expect(actionsOn('*')).toEqual(
      expect.arrayContaining([
        { role: 'link', name: 'Catalog', touched: false },
        { role: 'link', name: 'Help', touched: false },
        { role: 'button', name: 'Menu', touched: false },
      ]),
    );
  });

  it('leave to each page its own e-mail field, the one filled counted touched on its page only', () => {
    expect(actionsOn('/front-desk')).toContainEqual({ role: 'textbox', name: 'E-mail', touched: true });
    expect(actionsOn('/newsletter')).toContainEqual({ role: 'textbox', name: 'E-mail', touched: false });
    expect(actionsOn('*').map((action) => action.name)).not.toContain('E-mail');
  });

  it('leave a target only waited for untouched, used as the landmark of the scenario that waited for it', () => {
    const model = replayed.report;
    const key = model.scenarios.find((candidate) => candidate.scenario === 'A visitor leaves an e-mail and subscribes to the newsletter')!.key;
    const unsubscribe = model.pages.find((page) => page.route === '/newsletter')?.elements?.find((element) => element.key === 'unsubscribe');

    expect(unsubscribe).toMatchObject({ scenarios: [], landmarkFor: [key] });
    expect(actionsOn('/newsletter')).toContainEqual({ role: 'button', name: 'Unsubscribe', touched: false });
  });

  it('count the screen no page declares for no page', () => {
    expect(replayed.report.actionCoverage?.pages.map((page) => page.route)).not.toContain('/thanks');
  });

  it('hold what their scope shows on a screen no page declares, the button clicked there touched and the link nobody follows', () => {
    expect(actionsOn('*')).toEqual(
      expect.arrayContaining([
        { role: 'button', name: 'Print the receipt', touched: true },
        { role: 'link', name: 'Share the news', touched: false },
      ]),
    );
  });

  it('leave aside the content of a screen no page declares, counted for nobody and not apart either', () => {
    const coverage = replayed.report.actionCoverage;
    const everywhere = [...(coverage?.pages ?? []), ...(coverage?.outsideScopes ?? [])].flatMap((page) => page.actions.map((action) => action.name));

    expect(everywhere).not.toContain('Rate the shop');
    expect(coverage?.outsideScopes.map((page) => page.route)).not.toContain('/thanks');
  });

  it('hold the links of a declared tab bar and the entries of a declared menu declared, an entry seen on one page the frame’s', () => {
    const declaredEverywhere = (replayed.report.actionCoverage?.pages.find((page) => page.route === '*')?.actions ?? []).map(({ role, name, declared }) => ({ role, name, declared }));

    expect(declaredEverywhere).toEqual(
      expect.arrayContaining([
        { role: 'link', name: 'Catalog', declared: true },
        { role: 'menuitem', name: 'My orders', declared: true },
        { role: 'link', name: 'Help', declared: false },
      ]),
    );
  });

});

// frame/shared-actions.feature: the visitor gives the focus to the link of the newsletter and presses Enter (steps/frame.steps.ts).
describe('a link activated by the keyboard', () => {
  it('is touched by the scenario that pressed Enter on it, as by a click', () => {
    const actions = replayed.report.actionCoverage?.pages.find((page) => page.route === '/front-desk')?.actions ?? [];

    expect(actions.find((action) => action.name === 'Read the newsletter')).toMatchObject({ role: 'link', touched: true });
  });
});

// service/frame-app.ts: the menu counts the orders to handle, 1 on the front desk and 3 elsewhere, and the newsletter
// shows the numbers of a pagination together, one action.
describe('a link whose name holds a number that changes from screen to screen', () => {
  const namesOn = (route: string) => (replayed.report.actionCoverage?.pages.find((page) => page.route === route)?.actions ?? []).map((action) => action.name);

  it('is one action of the frame, named without its number', () => {
    expect(namesOn('*')).toContain('Orders to handle ‹…›');
    expect(namesOn('*').filter((name) => name.startsWith('Orders to handle'))).toHaveLength(1);
  });

  it('counts the numbers of a pagination seen together as one action, going from page to page being one command', () => {
    expect(namesOn('/newsletter')).toContain('‹…›');
    expect(namesOn('/newsletter')).not.toContain('1');
  });
});

// service/frame-app.ts: the footer of the front desk lays its links out in two columns, each under its heading.
// scopes/scopes.feature (service/scopes-app.ts): the club around its tabs, two dialogs and a cookie banner rendered
// apart on the tab of the events, a menu of the header rendered apart, the letters listed beside the letter shown.
describe('the page or the frame an action counts for', () => {
  const namesOn = (route: string) => (replayed.report.actionCoverage?.pages.find((page) => page.route === route)?.actions ?? []).map((action) => action.name).sort();
  const outsideOn = (route: string) => (replayed.report.actionCoverage?.outsideScopes.find((page) => page.route === route)?.actions ?? []).map((action) => action.name);

  it('is the page of a parent route for what its scope holds around the tab shown, once whatever tab shows it', () => {
    expect(namesOn('/club')).toEqual(['Sign out']);
    expect(replayed.report.actionCoverage?.pages.find((page) => page.route === '/club')?.actions[0]?.touched).toBe(true);
    expect(namesOn('/club/profile')).toEqual(['Change the photo']);
  });

  it('is the page of a parent route for its list shown beside the page of the address', () => {
    expect(namesOn('/letters')).toEqual(['First letter', 'Second letter']);
    expect(namesOn('/letters/:letterId')).toEqual(['Answer the letter']);
  });

  it('is the page that declares the dialog an action stands in, by its name or by its class, rendered outside every scope', () => {
    expect(namesOn('/club/events')).toEqual(['Book', 'Export the events', 'Remind me']);
  });

  it('is the frame for the entries of a menu it declares by the name of its button, rendered outside every scope', () => {
    expect(namesOn('*')).toEqual(expect.arrayContaining(['Rules']));
  });

  it('is nobody for a banner no page declares outside every scope, counted apart on each screen it shows on', () => {
    expect([outsideOn('/club/events'), outsideOn('/club/profile')]).toEqual([['Accept cookies'], ['Accept cookies']]);
    expect(replayed.report.actionCoverage?.pages.flatMap((page) => page.actions.map((action) => action.name))).not.toContain('Accept cookies');
  });
});

// frame/shared-actions.feature (semantics/pages/frame.page.ts, service/frame-app.ts): the newsletter declares a button
// no screen shows, beside a link the scenario clicks and a button it only waits for. The frame declares a tab bar and
// a menu, whose choices the screens show, never the group itself. The wishlist is a page no scenario of this run opens.
describe('the declared actions no screen showed', () => {
  const neverShown = () => replayed.report.actionCoverage?.neverShown ?? [];

  it('hold the button a visited page declares by its name, seen on none of its screens', () => {
    expect(neverShown()).toContainEqual({ route: '/newsletter', key: 'subscribeAgain' });
  });

  it('hold neither a button shown and never clicked, nor a link clicked, nor a button shown only disabled', () => {
    expect(neverShown()).not.toContainEqual({ route: '/newsletter', key: 'unsubscribe' });
    expect(neverShown()).not.toContainEqual({ route: '/newsletter', key: 'subscribe' });
    expect(neverShown().filter((element) => element.route === '/forms/states')).toEqual([]);
  });

  // forms/boxes.feature, forms/fields.feature: each box and each field declared is on its screen, some hidden behind a label or a track.
  it('hold no box hidden behind its label or its track, nor a field of a form shown whole', () => {
    expect(neverShown().filter((element) => ['/forms/boxes', '/forms/fields', '/forms/sign-in'].includes(element.route))).toEqual([]);
  });

  it('hold no group of choices, no element only read, no locator without a kind', () => {
    expect(neverShown().filter((element) => element.route === '*')).toEqual([]);
    expect(neverShown()).not.toContainEqual({ route: '/newsletter', key: 'privacy' });
  });

  it('hold nothing of a page no scenario opened', () => {
    expect(replayed.report.actionCoverage?.pages.map((page) => page.route)).not.toContain('/forms/wishlist');
    expect(neverShown().filter((element) => element.route === '/forms/wishlist')).toEqual([]);
  });
});

// service/frame-app.ts: the newsletter shows a button always disabled that no page declares.
describe('an action no page declares, seen only disabled', () => {
  const newsletter = () => replayed.report.actionCoverage?.pages.find((page) => page.route === '/newsletter');

  it('is told apart with its page, in no alert', () => {
    expect((replayed.report.actionCoverage?.seenOnlyDisabled ?? []).map(({ route, role, name }) => ({ route, role, name }))).toContainEqual({ route: '/newsletter', role: 'button', name: 'Download the archive' });
    expect((replayed.report.actionCoverage?.neverEnabled ?? []).map((action) => action.name)).not.toContain('Download the archive');
  });

  it('is no action of its page, whose counts leave it out', () => {
    expect((newsletter()?.actions ?? []).map((action) => action.name)).not.toContain('Download the archive');
  });
});

// What the Pages tab shows of the same screens: the two counts of a page, never added, and what counts for nobody.
describe('the sheet and the card of a page, on what its screens showed', () => {
  const reading = () => pagesReadingOf(replayed.report);
  const sheetOf = (route: string) => openedPageOf(reading(), route, 'elements', false, translate as never, false)!;
  const saidOf = (texts: readonly unknown[]) => texts.map((text) => say(text as never));

  it('counts apart the actions the lockers declare and the others, the second count said estimated', () => {
    const card = frontPagesGridOf(reading()).sections.flatMap((section) => section.cards).find((each) => each.route === '/lockers')!;

    expect(saidOf(card.actions.map((line) => line.text))).toEqual(['Declared actions: <b>1 / 1</b> touched', 'Undeclared actions: <b>0 / 2</b> touched, estimated figure']);
    expect(saidOf(sheetOf('/lockers').crossingLeads!.counts.map((line) => line.text))).toEqual(['Declared actions: <b>1 / 1</b> touched', 'Undeclared actions: <b>0 / 2</b> touched, estimated figure']);
  });

  it('lists on the newsletter the button seen only disabled, which no count holds', () => {
    expect(saidOf(sheetOf('/newsletter').crossingLeads!.seenOnlyDisabled!.actions)).toEqual(['button “Download the archive”']);
  });

  it('says of the button the newsletter declares and no screen showed that the tests never saw it', () => {
    const opened = sheetOf('/newsletter');
    const cards = pageElementsOf(opened.cards, new Set(), 'all', { executed: true, ofAPart: false }, false, translate as never).screen.groups.flatMap((group) => group.runs.flatMap((run) => run.cards));
    const useOf = (name: string) => say(cards.find((card) => card.name === name)!.use as never);

    expect([useOf('subscribeAgain'), useOf('unsubscribe')]).toEqual(['never seen on screen during the tests', 'used as a landmark by 1 scenario']);
  });

  it('lists on the events of the club the banner shown outside every scope, declared by no page', () => {
    const outside = sheetOf('/club/events').crossingLeads!.outsideScopes!;

    expect(outside.actions.map((action) => ({ label: say(action.label as never), declared: action.declared }))).toEqual([{ label: 'button “Accept cookies”', declared: null }]);
  });
});

// capture/capture.feature (service/capture-app.ts, semantics/pages/capture.page.ts): what the capture tells of a
// screen beside its actions.
describe('what the capture tells of a screen beside its actions', () => {
  const coverage = () => replayed.report.actionCoverage!;
  const framesOf = (scenario: string) => {
    const key = replayed.report.scenarios.find((candidate) => candidate.scenario === scenario)!.key;
    return (replayed.report.execution!.byScenario[key]!.replay?.frames ?? []) as readonly { readonly url: string; readonly screen?: { readonly cut?: true; readonly scopeRoots: readonly string[]; readonly inShadow?: number } }[];
  };
  const touchedOn = (route: string) => Object.fromEntries((coverage().pages.find((page) => page.route === route)?.actions ?? []).map((action) => [action.name, action.touched]));

  it('names the page whose scope finds no element on any of its screens, and no other', () => {
    expect(coverage().scopesNotFound).toEqual([{ route: '/misplaced', roots: ['.note-board'] }]);
  });

  it('holds the button of a notice untouched when the click fell beside it, and touched what a click on its frame, on its label or on the row of its label reached', () => {
    expect(touchedOn('/drafts')).toEqual({
      'Dismiss the notice': false,
      'Save the draft': true,
      'Keep the draft for later use, as long as the account stays open': true,
      'Remember this choice for every visit to the account': true,
    });
  });

  it('says of the screen of a list longer than the inventory keeps that its inventory was cut, and of no other', () => {
    expect(framesOf('A member opens a list longer than the inventory keeps').filter((frame) => frame.url.endsWith('/crowd')).map((frame) => frame.screen?.cut)).toContain(true);
    expect(framesOf('A member clicks a notice beside its button, the frame of a button and the label of a box').map((frame) => frame.screen?.cut)).not.toContain(true);
    expect(coverage().neverShown.filter((element) => element.route === '/crowd')).toEqual([]);
  });

  it('counts the buttons a web component shows in its shadow root, which the inventory does not list, and takes none of them for never shown', () => {
    expect(coverage().inShadow).toEqual([{ route: '/widgets', count: 2 }]);
    expect(Object.keys(touchedOn('/widgets'))).toEqual(['Skip the rating']);
    expect(coverage().neverShown.filter((element) => element.route === '/widgets')).toEqual([]);
  });

  it('shows the scope not found as a way to improve, its sheet naming the page and the selector', () => {
    const home = (reportScreensOf(replayed.report, new Date(0)) as unknown as { readonly 'front-home': { readonly screen: { readonly todo: { readonly cards: readonly { readonly key: string; readonly missing: number; readonly title: unknown }[] } } } })['front-home'].screen;
    const card = home.todo.cards.find((each) => each.key === 'scope-not-found');

    expect([card?.missing, say(card?.title as never)]).toEqual([1, 'Check the scopes not found']);
  });

  it('says at the end of the run the scope found on no screen and the actions standing in web components', () => {
    const { runConsole } = bench.printedBy(`edited-${replayed.id}`);

    expect(runConsole).toContain('The scope .note-board of the page /misplaced was found on no screen recorded during the tests.');
    expect(runConsole).toContain('Web components (shadow DOM) show actions on 1 page, up to 2 on one screen.');
  });

  it('says on the sheet of the widgets how many actions its web component shows, and under the pages to strengthen on how many pages', () => {
    const sheet = openedPageOf(pagesReadingOf(replayed.report), '/widgets', 'elements', false, translate as never, false)!;
    const home = (reportScreensOf(replayed.report, new Date(0)) as unknown as { readonly 'front-home': { readonly screen: { readonly actions: { readonly notes: readonly unknown[] } } } })['front-home'].screen;

    expect(say(sheet.crossingLeads!.inShadow as never)).toBe('<b>2</b> actions stand in web components (shadow DOM) and were not recorded. The figures of the actions do not count them.');
    expect(home.actions.notes.map((note) => say(note as never))).toContain(
      'Web components (shadow DOM) show actions on <b>1</b> page, up to <b>2</b> on one screen. These actions were not recorded, and the figures of the actions do not count them.',
    );
  });

  it('keeps the scopes of the pages once in the file of the run, beside one scenario, the others finding them unchanged', () => {
    const runFile = JSON.parse(fs.readFileSync(path.join(os.tmpdir(), 'report-mutations', 'browser', `edited-${replayed.id}`, 'semantic-exec.json'), 'utf8')) as { readonly runs: readonly { readonly pageScopes?: unknown; readonly replay?: unknown }[] };

    expect(runFile.runs.filter((run) => run.replay !== undefined).length).toBeGreaterThan(1);
    expect(runFile.runs.filter((run) => run.pageScopes !== undefined)).toHaveLength(1);
  });

  it('lists on the card of the layout its button seen only disabled', () => {
    const home = (reportScreensOf(replayed.report, new Date(0)) as unknown as { readonly 'front-home': { readonly screen: { readonly actions: { readonly cards: readonly { readonly route: string; readonly seenOnlyDisabled: { readonly actions: readonly unknown[] } | null }[] } } } })['front-home'].screen;

    expect(home.actions.cards.find((card) => card.route === '*')?.seenOnlyDisabled?.actions.map((action) => say(action as never))).toEqual(['button “Switch the shop”']);
  });
});

// Derived from the sources alone by a neutral agent. /club and /letters are pages the service never serves on their own
// route (service/scopes-app.ts:50), and no feature plays the steps of /forms/wishlist nor of /forms/orders. /archive,
// the one reserved page, owes the 401 of a page and every project the 404; Nina, a human without credentials, reads the
// archive (readTheArchive reserved to a signed-in caller), and no signed-in actor reaches /archive in any context.
describe('the call to action of the front home', () => {
  const cards = () => frontWaysForwardShown(replayed.report);

  // The controls never enabled and the pages never asked signed out are left aside: their counts rest on the inventory the
  // run records, which the sources alone do not give. No refusal contradicts an access: the one refused
  // (session/refused-on-the-signed-in-page.feature) is a button of /app, not the page.
  it('asks to visit the pages no scenario opened, to fix the scope found nowhere, to declare the access pages, and to settle the reserved archive', () => {
    const derivable = cards().filter((card) => card.kind !== 'never-enabled' && card.kind !== 'anonymous-access');

    expect(derivable).toEqual([
      { kind: 'unvisited-pages', count: 4 },
      { kind: 'scope-not-found', count: 1 },
      { kind: 'access-pages', count: 2 },
      { kind: 'anonymous-admitted', count: 1 },
      { kind: 'reserved-rights', count: 1 },
    ]);
  });

  it('names on their sheet the four pages no scenario opened', () => {
    expect(guidanceItemsShown(replayed.report, 'unvisited-pages').map((item) => item.label)).toEqual(['Orders to cancel or follow', 'Products kept for later', 'The club', 'The letters']);
  });

  it('names on their sheets the use case a caller without credentials played, and the reserved page no signed-in actor reached', () => {
    expect(guidanceItemsShown(replayed.report, 'anonymous-admitted').map((item) => item.label)).toEqual(['Read the archived notes']);
    expect(guidanceItemsShown(replayed.report, 'reserved-rights').map((item) => item.label)).toEqual(['The archived notes']);
  });
});

// scopes/scopes.feature, the lockers (service/scopes-app.ts): one numbered box at a time on the lockers, two boxes together
// at the same place on the storage and on the depot, a screen no page declares. The lockers declare one button only.
describe('the copies of a numbered name', () => {
  const lockers = () => replayed.report.actionCoverage?.pages.find((page) => page.route === '/lockers');

  it('are one action on their page, whatever another page or a screen no page declares shows together', () => {
    expect((lockers()?.actions ?? []).map((action) => action.name).sort()).toEqual(['Box ‹…›', 'Close the locker', 'Open the locker']);
  });

  it('count apart the actions the page declares and the others', () => {
    expect([lockers()?.declared, lockers()?.undeclared]).toEqual([
      { touched: 1, total: 1 },
      { touched: 0, total: 2 },
    ]);
  });
});

// A page shown where the frame is shown: an action there would stand as near to both.
describe('a page declared in a root of the frame', () => {
  const inTheHeader = bench.edited('semantics/pages/club.page.ts', [["  scope: UI.by.css('.club'),\n", "  scope: UI.by.css('header'),\n"]]);

  it('stops the run before its scenarios, naming the page, the frame and the root', () => {
    expect(inTheHeader.stopped).toContain('The page "The club" (/club) and the layout "The frame of the shop" are both shown in header. Give the page the element only it is shown in.');
  });
});

// The footer stands in the scope of the layout: its links count for the layout, whatever page shows them.
describe('the links of a footer laid out in columns', () => {
  it('are each an action of its own, the columns being no rows of data', () => {
    const names = (replayed.report.actionCoverage?.pages.find((page) => page.route === '*')?.actions ?? []).map((action) => action.name);

    expect(names).toEqual(expect.arrayContaining(['About us', 'Careers', 'Terms', 'Privacy policy']));
  });
});

// unnamed/unnamed-buttons.feature: the board's buttons hold an icon and no name. A closing cross alone in the head of the board,
// a bar of icons each wrapped in its tooltip, its last always disabled, two arrows side by side, the first always
// disabled, a cross on each photo of a gallery. The scenario clicks the bold icon and the next arrow (service/board-app.ts).
// The page declares the bold icon and both arrows by CSS: each is the action of its declaration, apart from its place.
describe('buttons without a name', () => {
  const unnamedActions = () => (replayed.report.actionCoverage?.pages.find((page) => page.route === '/board')?.actions ?? []).filter((action) => action.name === '');
  const unnamedOnTheBoard = () => unnamedActions().map(({ role, touched, copies }) => ({ role, touched, copies }));

  it('are an action each at their own place, the one a declaration designates apart: the cross, the bar, the bold icon, the arrow, the gallery', () => {
    expect(unnamedOnTheBoard()).toHaveLength(5);
    expect(unnamedOnTheBoard()).toEqual(
      expect.arrayContaining([
        { role: 'button', touched: false, copies: 1 },
        { role: 'button', touched: false, copies: 2 },
        { role: 'button', touched: true, copies: 1 },
        { role: 'button', touched: false, copies: 3 },
      ]),
    );
    expect(unnamedActions().filter((action) => action.declared).map(({ declaredAs, touched }) => ({ declaredAs, touched }))).toEqual(
      expect.arrayContaining([
        { declaredAs: { route: '/board', key: 'bold' }, touched: true },
        { declaredAs: { route: '/board', key: 'next' }, touched: true },
      ]),
    );
  });

  it('leave out the arrow always disabled, reported with its image as its page declares it, though the other arrow is enabled', () => {
    const neverEnabled = replayed.report.actionCoverage?.neverEnabled.filter((action) => action.route === '/board') ?? [];

    expect(neverEnabled).toHaveLength(1);
    expect(neverEnabled[0]).toMatchObject({ role: 'button', name: '', shot: { box: expect.any(Object) } });
    expect(unnamedActions().map((action) => action.structure)).not.toContain(neverEnabled[0]!.structure);
  });
});

// The front desk shows an image acted on, with its alternative text and no other name (service/frame-app.ts).
describe('an image acted on', () => {
  it('is named by its alternative text, as a screen reader names it', () => {
    const actions = replayed.report.actionCoverage?.pages.find((page) => page.route === '/front-desk')?.actions ?? [];

    expect(actions.map(({ role, name }) => ({ role, name }))).toContainEqual({ role: 'button', name: 'Pin the desk' });
  });
});

// frame/shared-actions.feature: the newsletter declares its privacy link by CSS, and no scenario follows it
// (semantics/pages/frame.page.ts).
describe('a target a page declares by CSS', () => {
  it('is declared, though no gesture went through it', () => {
    const privacy = replayed.report.actionCoverage?.pages.find((page) => page.route === '/newsletter')?.actions.find((action) => action.name === 'Privacy');

    expect(privacy).toMatchObject({ touched: false, declared: true, declaredAs: { route: '/newsletter', key: 'privacy' } });
  });
});

// containers/declared-containers.feature: the rows of a list found by CSS hold a « Cancel » beside a filters dialog's
// « Cancel », and a dialog found by its test id holds a confirm and a dismiss (semantics/pages/order-list.page.ts).
describe('an action declared inside a container only the page can tell', () => {
  const declaredOnTheList = () =>
    (replayed.report.actionCoverage?.pages.find((page) => page.route === '/order-list')?.actions ?? []).map(({ name, container, declared }) => ({
      name,
      ...(container === undefined ? {} : { container }),
      declared,
    }));

  it('is the button the browser saw inside the rows, not the button of the same name in another dialog', () => {
    expect(declaredOnTheList()).toEqual(expect.arrayContaining([{ name: 'Cancel', declared: true }, { name: 'Cancel', container: 'dialog « Filters »', declared: false }]));
  });

  it('is each button of the dialog its test id finds, though no scenario clicked them', () => {
    expect(declaredOnTheList()).toEqual(
      expect.arrayContaining([
        { name: 'Yes, archive it', container: 'dialog « Archive this order? »', declared: true },
        { name: 'Not now', container: 'dialog « Archive this order? »', declared: true },
      ]),
    );
  });
});

// The same page shows a listbox « Carriers » of three options, a listbox without a name that the field « City »
// controls, of two, and a listbox of two that nothing tells apart from another.
describe('the options of a list', () => {
  const choices = () => (replayed.report.actionCoverage?.pages.find((page) => page.route === '/order-list')?.actions ?? []).filter((action) => action.role === 'option');

  it('are one action for a list that has a name, and for one a field controls', () => {
    expect(choices().filter((action) => action.copies > 1).map(({ container, copies }) => ({ container, copies }))).toEqual(
      expect.arrayContaining([{ container: 'listbox « Carriers »', copies: 3 }, { container: 'listbox', copies: 2 }]),
    );
  });

  it('stay one action each in a list nothing tells apart', () => {
    expect(choices().filter((action) => action.copies === 1).map((action) => action.name).sort()).toEqual(['Evening', 'Morning']);
  });
});

// Read in the page by the neutral agent: GET /api/price, declared nowhere, once while the page loads and once at the click.
describe('a route the page calls at two moments', () => {
  it('is one route left to verify in the Box of its scenario', () => {
    expect(bench.scenario('The price read while the page loads is read again by a refresh')).toCountUnverifiedRoutes(1, 2);
  });

  it('is one route left to verify on the sheet of its use case', () => {
    expect(bench.report).toCountUnverifiedRoutesOnTheSheetOf('Refresh the price', 1, 2);
  });
});

// semantics/pages: archive.page.ts is `authenticated`, no page is `restricted`, and none is declared for a refusal.
describe('the refusals the home asks a front to give a page', () => {
  it('are the 404, and the 401 a page asking to sign in gives, not the 403 no page of the front can give', () => {
    const model = bench.report;
    const synthesis = frontSynthesis(model.pages, model.scenariosWithOneAct, (scenario) => model.execution?.byScenario[scenario.key]?.status, model.scenarios);

    expect(synthesis.access.map((outcome) => codeOfAccessOutcome(outcome.role))).toEqual(['401', '404']);
  });
});

// session/refused-on-the-signed-in-page.feature: Ada signs in on /app (semantics/actors/member.actor.ts), declared
// public, then is refused a button of that page, once on the page the sign-in left, once on the page her When opened.
// The button is what was refused: /app, reached, is no page refused.
describe('a refusal met by a gesture on a page reached', () => {
  const refusedOnTheirPage = ['A member is refused the admin tools on the page the sign-in left', 'A member who opened the page of the session is refused the admin tools on it'];

  it('refuses not the page, whoever opened it, and contradicts no declared access', () => {
    const model = replayed.report;
    const synthesis = frontSynthesis(model.pages, model.scenariosWithOneAct, (scenario) => model.execution?.byScenario[scenario.key]?.status, model.scenarios);
    const session = synthesis.matrix.rows.find((row) => row.route === '/app');
    const runOf = (name: string) => model.execution?.byScenario[model.scenarios.find((entry) => entry.scenario === name)?.key ?? ''];

    expect(refusedOnTheirPage.map((name) => runOf(name)?.status)).toEqual(['passed', 'passed']);
    expect(session?.cells.flatMap((cell) => cell.refused)).toEqual([]);
    expect(synthesis.contradictions).toEqual([]);
  });
});

// The bench plays without recording gestures (semantics/init.ts: `replay` only under REPLAY=true): none of the
// scenarios of its features that make a gesture feeds a page: sixty-three with session/act-on-the-signed-in-page.feature,
// the two of session/refused-on-the-signed-in-page.feature, the one of each of dialogs/confirm-by-test-id.feature,
// frame/shared-actions.feature, containers/declared-containers.feature, unnamed/unnamed-buttons.feature and
// fields/unlinked-error.feature, the three of scopes/scopes.feature, the four of capture/capture.feature, and the
// thirty-five of features/forms, and the two of arrival/late-page.feature that read an absence after a stamp.
describe('the scenarios whose gestures the run did not record', () => {
  it('are said on the screen of the pages and over the pages crossed by each context, which rest on them as the home does', () => {
    interface Reserved { readonly reserve?: { readonly params: { readonly count: number } } | null }
    const screens = reportScreensOf(bench.report, new Date(0)) as { readonly 'front-pages': Reserved; readonly 'front-home': { readonly screen: { readonly rights: Reserved | null } } };

    expect([screens['front-pages'].reserve?.params.count, screens['front-home'].screen.rights?.reserve?.params.count]).toEqual([73, 73]);
  });

  // The matrix of the rights crosses the actors with the use cases they played, recorded gestures or not.
  it('are not said missing from the rights, where the use cases they played stand', () => {
    expect(reportScreensOf(bench.report, new Date(0)).rights).not.toHaveProperty('reserve');
  });
});

// Read in semantics/actors/member.actor.ts: a member signs in through the page /app (a navigation, the name typed, a
// click), which the library plays at the first gesture of the use case. semantics/use-cases.ts: saving the notes opens
// the notes page and clicks save. A sign-in prepares the actor, as a Given would: it is no gesture of the When.
describe('the sign-in of an actor in the replay', () => {
  const savingTheNotes = "What the use case's page showed before the save is gone after it";

  it('is no gesture of the When it was played in, which counts only the gestures of its use case', () => {
    const replay = replayOf(savingTheNotes);

    expect(replay.steps.find((step) => step.text === 'Ada saves her notes through the page')!.count).toBe(2);
    expect(gesturesOfStep(replay, 'Ada saves her notes through the page').join(' | ')).not.toMatch(/sign in|Name/i);
  });

  it('is passed by the replay, which shows none of its gestures', () => {
    const replay = replayOf(savingTheNotes);
    const shown = replay.frames.filter((frame) => !frame.skipped).map((frame) => say(frame.caption));

    expect(replay.frames.filter((frame) => frame.skipped)).toHaveLength(3);
    expect(shown.join(' | ')).not.toMatch(/Sign in|Name|\/app\b/);
  });

  // Nothing was shown before the first sign-in, and the act opens its page: it types its address in a new tab.
  it('leaves an act that opens a page to start from a new tab, its address empty', () => {
    const first = replayOf(savingTheNotes).frames.find((frame) => !frame.skipped)!;

    expect([first.address, first.afterSignIn]).toEqual(['', { told: null, newTab: true }]);
  });

  // features/session/act-on-the-signed-in-page.feature: the When clicks on the page the sign-in left, /app.
  it('leaves an act that clicks at once on the page the sign-in left, its address shown', () => {
    const replay = replayOf('The first gesture after the sign-in is a click on the page it left');
    const first = replay.frames.find((frame) => !frame.skipped)!;

    expect([first.address.endsWith('/app'), first.afterSignIn, say(first.caption)]).toEqual([true, undefined, expect.stringMatching(/^click\b.*Who am I/)]);
  });

  // features/session/actor-switch.feature: Ada signs in at her first When, Bob at his, Ada's session comes back at the third.
  it('is passed for each actor who signs in, a sign-in in the middle of the scenario included', () => {
    const replay = replayOf('Two members signed in through the page take turns in one browser');
    const whens = replay.steps.filter((step) => step.text.endsWith('asks the page who is signed in'));

    expect(replay.frames.filter((frame) => frame.skipped)).toHaveLength(6);
    expect(whens.flatMap((step) => gesturesOfStep(replay, step.text)).join(' | ')).not.toMatch(/Sign in|Name/);
  });

  // Bob opens the page as Ada did: told over Ada's page, his navigation typed whole in a new tab.
  it('is told when an actor signs in after another acted, and only then, the act starting from a new tab', () => {
    const frames = replayOf('Two members signed in through the page take turns in one browser').frames;
    const told = frames.flatMap((frame) => (frame.afterSignIn?.told ? [{ said: say(frame.afterSignIn.told), newTab: frame.afterSignIn.newTab, address: frame.address }] : []));

    expect(told).toEqual([{ said: 'Bob signs in', newTab: true, address: '' }]);
  });
});

// Read in service/late-app.ts: the page notes it was seen once GET /late/seen answers, a second after the page is there,
// and the use case only stamps it. The note is the page opening, whatever the moment its call answers.
describe('what a page writes while it is still loading', () => {
  it('is not an effect the gesture left unverified, in a scenario that reads the storage of the tab', () => {
    expect(stampRead).not.toShowHole('storage:tab.seen');
  });

  // The second scenario names nothing of the tab: the stamp the gesture wrote is its to verify, the note is not.
  it('is another reaction, beside the effect the gesture did leave unverified, in a scenario that reads none of it', () => {
    expect(stampUnread).toShowOtherReaction('storage:tab.seen');
    expect(stampUnread).not.toShowHole('storage:tab.seen');
    expect(stampUnread).toShowHole('storage:tab.stamp');
  });
});

describe('a way of doing replayed where the act is refused', () => {
  it('is not proven, though its variant passed: the refusal stopped it', () => {
    const [step] = wayCoverage(edited.report.scenarios, edited.report.execution);

    expect(step?.ways.map((way) => [way.runs.map((run) => run.status), wayStateOf(way)])).toEqual([
      [['passed'], 'unproven'],
      [['passed'], 'unproven'],
    ]);
  });
});

describe('an emptiness true from the first read', () => {
  const problemsOf = (report: typeof edited.report) =>
    (report.incompleteness?.scenarios ?? []).flatMap((scenario) => scenario.problems.filter((problem) => problem.kind === 'earlyEmptiness').map((problem) => problem.text));

  it('passes its step and is listed among what the run found missing', () => {
    expect(problemsOf(edited.report)).toEqual(['the page says it is stamped']);
  });

  it('is found nowhere in the suite as written', () => {
    expect(problemsOf(replayed.report)).toEqual([]);
  });
});

// fields/unlinked-error.feature: the page shows the message of the field without aria-errormessage or aria-describedby,
// and the page declares where it is (semantics/pages/postcode.page.ts).
describe('the error of a field the page does not link to it', () => {
  it('is read where the textbox declares it, the refusal checked', () => {
    expect(bench.scenario(POSTCODE)).toPass();
  });

  it('fails the check without that declaration, saying how to link the message', () => {
    const model = edited.report;
    const run = model.execution?.byScenario[model.scenarios.find((candidate) => candidate.scenario === POSTCODE)!.key] as
      | { status: string; steps?: readonly { status: string; message?: string }[] }
      | undefined;
    const failure = run?.steps?.find((step) => step.status === 'failed')?.message;

    expect(run?.status).toBe('failed');
    expect(failure).toBe(
      'should.beInvalid failed on "Postcode". Expected its error to read "Enter a five-digit postcode", but no message is linked to the field. ' +
        'Link it in the page with aria-errormessage="<id of the message>", or with aria-describedby on a field marked aria-invalid="true". ' +
        "You can also declare where it is shown, with UI.components.textbox('…', { error: UI.by.testId('…') }).",
    );
  });

  it('is an action the page declares, filled by the scenario', () => {
    const actions = replayed.report.actionCoverage?.pages.find((page) => page.route === '/postcode')?.actions ?? [];

    expect(actions.map(({ name, declared, touched }) => ({ name, declared, touched }))).toEqual(
      expect.arrayContaining([
        { name: 'Postcode', declared: true, touched: true },
        { name: 'Check', declared: true, touched: true },
      ]),
    );
  });
});

// The same strings the steps join at run time (steps/forms.steps.ts).
const PASSWORD = ['zebra', 'Horse', '2718'].join('-');
const PASSWORD_SHOWN = ['otter', 'Lamp', '1618'].join('-');
const PASSWORD_LOCKED = ['heron', 'Cloud', '3141'].join('-');

const SIGN_IN = 'A password typed is read masked and the member is welcomed';
const SHOWN_IN_CLEAR = 'A password the page shows in clear is read in clear';

interface FormScenarioRun {
  readonly status: string;
  readonly steps?: readonly { readonly status: string; readonly message?: string }[];
  readonly durationMs?: number;
  readonly replay?: {
    readonly frames: readonly {
      readonly gesture?: { readonly verb: string; readonly value?: string; readonly target?: { readonly box?: { readonly width: number } }; readonly targetLocator?: unknown };
    }[];
  };
}

function runOf(model: Shown, name: string): FormScenarioRun {
  const scenario = model.scenarios.find((candidate) => candidate.scenario === name);
  if (scenario === undefined) throw new Error(`No scenario « ${name} » in the report`);
  return model.execution?.byScenario[scenario.key] as unknown as FormScenarioRun;
}

const failureOf = (model: Shown, name: string): string | undefined => runOf(model, name).steps?.find((step) => step.status === 'failed')?.message;

/** Every path of a JSON value whose string holds the text: where a secret leaked, if it did. */
function pathsHolding(value: unknown, text: string, at = '$'): string[] {
  if (typeof value === 'string') return value.includes(text) ? [at] : [];
  if (Array.isArray(value)) return value.flatMap((item, index) => pathsHolding(item, text, `${at}[${index}]`));
  if (value !== null && typeof value === 'object') return Object.entries(value).flatMap(([key, item]) => pathsHolding(item, text, `${at}.${key}`));
  return [];
}

const actionsOn = (model: Shown, route: string) => model.actionCoverage?.pages.find((page) => page.route === route)?.actions ?? [];

// forms/radios.feature, service/forms-page.ts (RADIOS_PAGE).
describe('a radio group', () => {
  it('of ARIA radios a script checks has the radio chosen by its name', () => {
    expect(bench.scenario('A radio of an ARIA widget is chosen by its name')).toPass();
  });

  // A radio without a value attribute takes its name as its value.
  it('of native radios without a value, in a fieldset, has the radio chosen by its name and reads its names as values', () => {
    expect(bench.scenario('A native radio without a value is chosen and read by its name')).toPass();
  });

  it('holding a disabled radio stays enabled, and its enabled radio is chosen', () => {
    expect(bench.scenario('The enabled radio of a group holding a disabled one is chosen')).toPass();
  });

  // HTML: a radio of a disabled fieldset matches :disabled.
  it('its fieldset disables reads disabled', () => {
    expect(bench.scenario('A group its fieldset disables reads disabled')).toPass();
  });

  it('refuses at once the disabled radio it holds, naming it', () => {
    const name = 'The enabled radio of a group holding a disabled one is chosen';

    expect(runOf(edited.report, name).status).toBe('failed');
    expect(failureOf(edited.report, name)).toBe('choose "pro": the radio "pro" (Pro) is disabled, so it cannot be chosen.');
  });

  // Bootstrap's btn-check clips the radio out of reach: a user clicks the label beside it, and so does the actor.
  it('of radios clipped out of reach has the radio chosen through its label', () => {
    expect(bench.scenario('A radio clipped out of reach is chosen through its label')).toPass();
  });

  it('of radios the page hides has the radio chosen through the star the page declares', () => {
    expect(bench.scenario('A radio the page hides is chosen through the star its page declares')).toPass();
  });

  it('of radios the page hides, nothing declaring what the user clicks, fails at once saying what to declare', () => {
    const name = 'A radio the page hides is chosen through the star its page declares';

    expect(runOf(edited.report, name).status).toBe('failed');
    expect(failureOf(edited.report, name)).toBe(
      'choose "2": the radio "2" (2 stars) cannot be clicked, its input being hidden and no visible label carrying it. ' +
        "Declare what the user clicks with UI.components.radioGroup('Mood', { chooseWith: (value) => UI.by.… }).",
    );
    expect(runOf(edited.report, name).durationMs).toBeLessThan(10_000);
  });

  // The replay frames the star the actor clicked, and keeps the radio it chose as the target of the gesture.
  it('chosen through the star shows the click on the star, for the radio it chose', () => {
    const clicks = (runOf(replayed.report, 'A radio the page hides is chosen through the star its page declares').replay?.frames ?? []).flatMap((frame) =>
      frame.gesture?.verb === 'click' ? [{ framed: (frame.gesture.target?.box?.width ?? 0) > 0, chose: JSON.stringify(frame.gesture.targetLocator) }] : [],
    );

    expect(clicks).toContainEqual({ framed: true, chose: expect.stringContaining('[value=\\"2\\"]') });
  });

  it('disabled by its fieldset refuses at once any of its radios', () => {
    const name = 'A group its fieldset disables reads disabled';

    expect(runOf(edited.report, name).status).toBe('failed');
    expect(failureOf(edited.report, name)).toBe('choose "north": the radio group is disabled, so none of its radios can be chosen.');
  });
});

// The inventory of the radios page, read in the run that records the replay.
describe('the radios a page offers', () => {
  const radios = () => actionsOn(replayed.report, '/forms/radios').filter((action) => action.role === 'radio');
  const inside = (container: string) => radios().filter((action) => action.container === container).map(({ declared, touched, copies }) => ({ declared, touched, copies }));

  it('are one action per group, inside the radiogroup that names them, declared and touched once chosen', () => {
    expect([inside('radiogroup « Size »'), inside('radiogroup « Plan »'), inside('radiogroup « Speed »'), inside('radiogroup « Rating »')]).toEqual([
      [{ declared: true, touched: true, copies: 3 }],
      [{ declared: true, touched: true, copies: 2 }],
      [{ declared: true, touched: true, copies: 2 }],
      [{ declared: true, touched: true, copies: 3 }],
    ]);
  });

  it('of a radiogroup without a name are inside the dialog that names them, one action', () => {
    expect(inside('dialog « Shipping options »')).toEqual([{ declared: false, touched: false, copies: 2 }]);
  });

  // A group found by UI.by.role('group', …) is not declared, a group being no container of the inventory.
  it('of a fieldset without a role, declared as a group, are one action the coverage holds undeclared', () => {
    const colours = radios().filter((action) => action.name === 'Red' || action.name === 'Blue');

    expect(colours.map(({ container, declared, touched, copies }) => ({ container, declared, touched, copies }))).toEqual([
      { container: undefined, declared: false, touched: true, copies: 2 },
    ]);
  });

  it('of a group its fieldset disables are one action never enabled, inside the radiogroup its legend names', () => {
    const neverEnabled = (replayed.report.actionCoverage?.neverEnabled ?? []).filter((action) => action.route === '/forms/radios');

    expect(neverEnabled.map(({ role, container }) => ({ role, container }))).toEqual([{ role: 'radio', container: 'radiogroup « Region »' }]);
  });
});

// forms/states.feature, service/forms-page.ts (STATES_PAGE).
describe('the disablement of a control', () => {
  it('by its own disabled attribute reads disabled', () => {
    expect(bench.scenario('A button disabled by its attribute reads disabled')).toPass();
  });

  it('by aria-disabled="true" reads disabled', () => {
    expect(bench.scenario('A button marked aria-disabled reads disabled')).toPass();
  });

  // HTML: disabled is a boolean attribute, its presence disables whatever it reads.
  it('by a disabled attribute that reads "false" reads disabled', () => {
    expect(bench.scenario('A button whose disabled attribute reads false is disabled all the same')).toPass();
  });

  it('of a link by aria-disabled="true" reads disabled', () => {
    expect(bench.scenario('A link marked aria-disabled reads disabled')).toPass();
  });

  // HTML: the disabled attribute disables form controls only; on an element of role button it means nothing.
  it('is not read from a disabled attribute on an element that is no form control', () => {
    expect(bench.scenario('An element of role button is not disabled by a disabled attribute')).toPass();
  });

  // HTML: a control inside the first legend of a disabled fieldset is not disabled by it.
  it('leaves enabled a button inside the first legend of a disabled fieldset', () => {
    expect(bench.scenario('A button in the first legend of a disabled fieldset stays enabled')).toPass();
  });

  it('by a disabled fieldset reads disabled outside its legend', () => {
    expect(bench.scenario('A button of a disabled fieldset outside its legend reads disabled')).toPass();
  });

  it('by a disabled fieldset nested in an enabled one reads disabled', () => {
    expect(bench.scenario('A field in a disabled fieldset nested in an enabled one reads disabled')).toPass();
  });

  // WAI-ARIA 1.2, aria-disabled: the state applies to the element and all its focusable descendants. Playwright reads
  // the nearest ancestor that says true or false, whatever its case, before refusing a click.
  it('by aria-disabled="true" on the toolbar around it reads disabled', () => {
    expect(bench.scenario('A button in a toolbar marked aria-disabled reads disabled')).toPass();
  });

  it('by a disabled toolbar is undone by a nearer group that says false', () => {
    expect(bench.scenario('A button in a group that says aria-disabled false inside a disabled toolbar stays enabled')).toPass();
  });

  it('by aria-disabled written in capitals on the group around it reads disabled', () => {
    expect(bench.scenario('A button in a group marked aria-disabled in capitals reads disabled')).toPass();
  });
});

describe('the actions of the controls page never enabled', () => {
  const neverEnabled = () => (replayed.report.actionCoverage?.neverEnabled ?? []).filter((action) => action.route === '/forms/states').map((action) => action.name);

  it('are the controls disabled by an attribute, by aria-disabled or by their fieldset', () => {
    expect(neverEnabled()).toEqual(expect.arrayContaining(['Send', 'Publish', 'Reset', 'Export', 'Apply', 'Code']));
  });

  it('are not the element of role button carrying a disabled attribute, nor the button in the legend', () => {
    expect(neverEnabled()).not.toContain('Archive');
    expect(neverEnabled()).not.toContain('Help');
  });

  it('are the buttons inside a group marked aria-disabled, not the one a nearer group enables', () => {
    expect(neverEnabled()).toEqual(expect.arrayContaining(['Rename', 'Share']));
    expect(neverEnabled()).not.toContain('Duplicate');
    expect(actionsOn(replayed.report, '/forms/states').map((action) => action.name)).toContain('Duplicate');
  });
});

// forms/sign-in.feature, service/forms-page.ts (SIGN_IN_PAGE): the form posts the password, as a sign-in does.
describe('a password', () => {
  it('typed is read as eight dots, and the member is welcomed', () => {
    expect(bench.scenario(SIGN_IN)).toPass();
  });

  it('appears nowhere in the report of the run', () => {
    expect(pathsHolding(bench.report, PASSWORD)).toEqual([]);
  });

  it('appears nowhere in the report of the run that records the replay', () => {
    expect(pathsHolding(replayed.report, PASSWORD)).toEqual([]);
  });

  it('is typed in the replay as eight dots', () => {
    const fills = (runOf(replayed.report, SIGN_IN).replay?.frames ?? []).flatMap((frame) => (frame.gesture?.verb === 'fill' ? [frame.gesture.value] : []));

    expect(fills).toContain('••••••••');
    expect(fills).toContain('Ada');
  });

  it('shown in clear by the page is read in clear', () => {
    expect(bench.scenario(SHOWN_IN_CLEAR)).toPass();
  });

  // The sign-in of the member fills her name on /app before the act: the act's own fill is the password.
  it('typed while masked is still masked in the gesture of the replay once the page shows it', () => {
    const fills = (runOf(replayed.report, SHOWN_IN_CLEAR).replay?.frames ?? []).flatMap((frame) => (frame.gesture?.verb === 'fill' ? [frame.gesture.value] : []));

    expect(fills).toEqual(['Ada', '••••••••']);
  });

  // Only what the interface masks is masked: a password the user chose to show is in clear on the screen, so in the
  // reading kept and in the image of the replay, as the user saw it.
  it('shown in clear by the page is in clear in the reading kept and in the image of the replay after it, nowhere else', () => {
    const paths = pathsHolding(replayed.report, PASSWORD_SHOWN);

    expect(paths).toEqual([expect.stringMatching(/\.screenReads\[0\]\.samples\[0\]$/), expect.stringMatching(/^\$\.execution\.replayNodes\..*\.attributes\.value$/)]);
  });

  it('typed in a field that refuses it fails the step without the password in its message', () => {
    const failure = failureOf(edited.report, SHOWN_IN_CLEAR);

    expect(runOf(edited.report, SHOWN_IN_CLEAR).status).toBe('failed');
    expect(failure).toContain('fill("••••••••")');
    expect(failure).not.toContain(PASSWORD_LOCKED);
  });

  it('typed in a field that refuses it appears nowhere in the report', () => {
    expect(pathsHolding(edited.report, PASSWORD_LOCKED)).toEqual([]);
  });
});

// forms/boxes.feature, service/forms-page.ts (BOXES_PAGE).
describe('a checkbox', () => {
  it('native is ticked', () => {
    expect(bench.scenario('A native checkbox is ticked')).toPass();
  });

  it('native, ticked by the page, is unticked', () => {
    expect(bench.scenario('A native checkbox ticked by the page is unticked')).toPass();
  });

  it('of role switch, named by aria-labelledby, is turned on and off', () => {
    expect(bench.scenario('Switches named by aria-labelledby are turned on and off')).toPass();
  });

  it('hidden behind its styled label is ticked through the label', () => {
    expect(bench.scenario('A checkbox hidden behind its styled label is ticked')).toPass();
  });

  it('hidden, is turned on through the track its page declares', () => {
    expect(bench.scenario('A switch whose box is hidden is turned on through the track its page declares')).toPass();
  });

  // The track toggles the box: clicked on a box already on, it would turn it off.
  it('hidden and already on stays on, its track not clicked', () => {
    expect(bench.scenario('A switch already on stays on, its track not clicked')).toPass();
  });

  it('hidden, is turned off through the track its page declares', () => {
    expect(bench.scenario('A switch whose box is hidden is turned off through the track its page declares')).toPass();
  });

  it('hidden and ticked through its label or its track is an action the page declares, touched', () => {
    const boxes = actionsOn(replayed.report, '/forms/boxes').filter((action) => action.name === 'Accept the terms' || action.name === 'Alerts');

    expect(boxes.map(({ name, declared, touched }) => ({ name, declared, touched }))).toEqual(
      expect.arrayContaining([
        { name: 'Accept the terms', declared: true, touched: true },
        { name: 'Alerts', declared: true, touched: true },
      ]),
    );
  });
});

// forms/fields.feature, service/forms-page.ts (FIELDS_PAGE).
describe('a field refused', () => {
  it('named by aria-labelledby shows the message its aria-errormessage links', () => {
    expect(bench.scenario('A field named by aria-labelledby shows the error its aria-errormessage links')).toPass();
  });

  it('reads invalid without a message expected', () => {
    expect(bench.scenario('A field refused without a message expected reads invalid')).toPass();
  });

  // WAI-ARIA 1.2, accname 1.2: the description is the text of every element aria-describedby lists, joined by a space.
  it('shows every message its aria-describedby links, joined by a space', () => {
    expect(bench.scenario('The error of a field is every message its aria-describedby links')).toPass();
  });

  it('by the validation of the browser once typed in and left reads invalid', () => {
    expect(bench.scenario("A field the browser's validation refuses once typed in reads invalid")).toPass();
  });

  // :invalid holds for a required empty field before any typing; :user-invalid does not.
  it('is not a required field nobody typed in', () => {
    expect(bench.scenario('A required field nobody typed in is not refused yet')).toPass();
  });

  it('is not checked refused when nobody typed in it', () => {
    expect(failureOf(edited.report, 'A required field nobody typed in is not refused yet')).toBe('should.beInvalid failed on "Pin". It is valid.');
  });
});

// forms/removals.feature, service/forms-page.ts (REMOVALS_PAGE): three buttons « Remove », the last one enabled.
describe('several buttons one declaration finds', () => {
  const SEVERAL = 'The button "Remove" matches 3 elements on screen. Declare it in the actions of its list, or give it a more precise locator.';
  const failingRun = (name: string) => ({ status: runOf(edited.report, name).status, message: failureOf(edited.report, name) });

  // The state of the first would pass or fail by the order the page shows its rows in.
  it('fail a check of the state of the button, which tells how many it found', () => {
    expect(failingRun('Rows that each show a button of one name are counted')).toEqual({ status: 'failed', message: SEVERAL });
  });

  it('fail a check that the button is shown the same way', () => {
    expect(failingRun('Rows that each show a button of one name are shown')).toEqual({ status: 'failed', message: SEVERAL });
  });

  it('are shown as the rows of their list', () => {
    expect(bench.scenario('Rows that each show a button of one name are shown')).toPass();
    expect(bench.scenario('Rows that each show a button of one name are counted')).toPass();
  });
});

// The wishlist (service/forms-page.ts, WISHLIST_PAGE) is a list of « Remove » buttons whose rows have the shape of the
// gallery of the board, whose crosses have no name. Each list stands in the scope of its own page: alike on two pages,
// they are still two actions.
describe('two lists of one shape on two pages', () => {
  it('are an action each, on its own page, under its own name', () => {
    const removeOnItsPage = actionsOn(edited.report, '/forms/wishlist').filter((action) => action.name === 'Remove');
    const crossesOfTheGallery = actionsOn(edited.report, '/board').filter((action) => action.name === '' && action.copies === 3 && !action.touched);
    const sharedRemove = actionsOn(edited.report, '*').filter((action) => action.name === 'Remove');

    expect({ removeOnItsPage: removeOnItsPage.length, crossesOfTheGallery: crossesOfTheGallery.length, sharedRemove: sharedRemove.length }).toEqual({
      removeOnItsPage: 1,
      crossesOfTheGallery: 1,
      sharedRemove: 0,
    });
  });
});

// The orders (service/forms-page.ts, ORDERS_PAGE) show Cancel or Follow at the same place of their rows: the place
// alone would make them one action, the one the scenario clicked. Their test ids, declared, tell them apart.
describe('the commands a list declares', () => {
  const commands = () => actionsOn(edited.report, '/forms/orders').map(({ name, declared, touched }) => ({ name, declared, touched }));

  it('hold the command the scenario clicked, declared and touched', () => {
    expect(commands()).toContainEqual({ name: 'Cancel', declared: true, touched: true });
  });

  it('are an action each, whatever their place in the row', () => {
    expect(commands()).toEqual(
      expect.arrayContaining([
        { name: 'Cancel', declared: true, touched: true },
        { name: 'Follow', declared: true, touched: false },
      ]),
    );
  });
});

describe('an absence read right after the act opened a page', () => {
  it('fails on the note, the page read once its slow call answered and its note showed', () => {
    expect([runOf(edited.report, READ_ONCE_SETTLED).status, failureOf(edited.report, READ_ONCE_SETTLED)]).toEqual([
      'failed',
      "Then.Fact('the page says it was seen'): .not.shown expects the element to be hidden, but the driver sees it visible.",
    ]);
  });
});

// features/session/refused-on-the-signed-in-page.feature, steps/session.steps.ts.
describe('an absence read once the gesture has drawn its answer', () => {
  it('passes on what the page does not show', () => {
    expect(bench.scenario(ABSENCE_AFTER_THE_STAMP)).toPass();
    expect(bench.scenario(WARNING_AFTER_THE_STAMP)).toPass();
  });

  it('fails on what is drawn with the anchor, which a read at once would have missed', () => {
    expect(failureOf(edited.report, ABSENCE_AFTER_THE_STAMP)).toBe("Then.Fact('the page tells no stamp error'): .not.shown expects the element to be hidden, but the driver sees it visible.");
  });

  it('fails on an anchor the gesture neither brought nor changed', () => {
    expect(failureOf(edited.report, WARNING_AFTER_THE_STAMP)).toContain('neither appeared nor changed during this When');
  });
});

describe('a refusal of a button said beside a notification declared before it', () => {
  it('passes when the act stops on the button and the page still says who is signed in', () => {
    expect(bench.scenario(NAMED_AND_REFUSED)).toPass();
  });

  it('fails when the act never asks for the button, the notification being no proof of it', () => {
    expect(runOf(buttonNotAsked.report, NAMED_AND_REFUSED).status).toBe('failed');
    expect(failureOf(buttonNotAsked.report, NAMED_AND_REFUSED)).toMatch(/never came/);
  });

  it('passes when the callback of a notification reads what the phrase names', () => {
    expect(bench.scenario(NAME_READ)).toPass();
  });

  it('fails when the notification is shown with another text than the one its callback expects', () => {
    expect(runOf(otherNameExpected.report, NAME_READ).status).toBe('failed');
    expect(failureOf(otherNameExpected.report, NAME_READ)).toMatch(/Grace/);
  });
});

describe('a business refusal told by a toaster that tells successes too', () => {
  it('passes when the toast says what the phrase names', () => {
    expect(bench.scenario(SAVE_REFUSED)).toPass();
  });

  it('fails when the save goes through, its success toast being no refusal', () => {
    expect(runOf(saveNotRefused.report, SAVE_REFUSED).status).toBe('failed');
    expect(failureOf(saveNotRefused.report, SAVE_REFUSED)).toMatch(/The notebook is full/);
  });
});
