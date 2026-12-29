import { describe, expect, it } from 'vitest';
import { CATALOGS, createTranslator } from '../../../src/i18n';
import { misplacedActDiagnostics, miswrittenPageRouteDiagnostics, refusalByRouteDiagnostics, stepDiagnostics } from '../../../src/entry-points/lsp/language-features/diagnostics';
import type { ResolvedStep } from '../../../src/entry-points/lsp/workspace/editor-project';
import type { StepDeclaration } from '../../../src/analysis/declarations/step-declarations';

const translate = createTranslator(CATALOGS.en, 'en');

function step(line: number, role: ResolvedStep['role'], text: string, operation?: string, blockLine = 1, performs?: string): ResolvedStep {
  const declaration = { operation, ...(performs === undefined ? {} : { performs }) } as unknown as StepDeclaration;
  return {
    line,
    keyword: role === 'action' ? 'When' : 'Given',
    kind: 'step',
    role,
    text,
    textStart: 4,
    textEnd: 4 + text.length,
    blockLine,
    inBackground: false,
    played: [{ text, matches: [{ declaration, values: [] }] }],
    status: 'semantic',
  } as unknown as ResolvedStep;
}

describe('what the editor says of a scenario that plays several acts', () => {
  const twoActs = [
    step(2, 'context', 'the customer has an order'),
    step(3, 'action', 'the customer hides the order', 'ActorPerforms'),
    step(4, 'action', 'the customer lists their orders', 'ActorPerforms'),
    step(5, 'outcome', 'the order is not listed'),
  ];

  it('warns at each act after the first, with the remedy', () => {
    const diagnostics = stepDiagnostics(twoActs, translate, { front: false });

    expect(diagnostics).toEqual([
      expect.objectContaining({
        range: expect.objectContaining({ start: { line: 4, character: 4 } }),
        severity: 2,
        code: 'severalActs',
        message: 'This scenario has a second When: the library cannot attribute its effects to a single When, and it enters no coverage statistic. Keep a single When and turn what the Whens before it set up into a Given.',
      }),
    ]);
  });

  it('counts the acts of each scenario apart', () => {
    const twoScenarios = [step(3, 'action', 'the customer hides it', 'ActorPerforms', 1), step(8, 'action', 'the customer lists their orders', 'ActorPerforms', 7)];

    expect(stepDiagnostics(twoScenarios, translate, { front: false })).toEqual([]);
  });

  it('says nothing of the gestures of a front', () => {
    expect(stepDiagnostics(twoActs, translate, { front: true })).toEqual([]);
  });

  it('gives a front of two use cases the remedy of a front, at the act too many', () => {
    const twoUseCases = [
      step(3, 'action', 'the customer adds Desk lamp to the cart', 'ActorPerforms', 1, 'addToCart'),
      step(4, 'action', 'the customer places the order', 'ActorPerforms', 1, 'placeOrder'),
    ];

    expect(stepDiagnostics(twoUseCases, translate, { front: true }).map(({ range, message }) => [range.start.line, message])).toEqual([
      [4, 'This scenario has a second When, so the library cannot attribute its effects to a single When, and it enters no coverage statistic. On a front end no Given plays a use case of the screen, so make a scenario of each When.'],
    ]);
  });

  it('warns at the gestures only, never at the event a front scenario receives beside them', () => {
    const withAnEvent = [
      step(3, 'action', 'the customer opens the order', 'ActorPerforms'),
      step(4, 'action', 'the parcel ships:', 'MessageReceived'),
      step(5, 'action', 'the customer cancels the order', 'ActorPerforms', 1, 'cancelOrder'),
    ];

    expect(stepDiagnostics(withAnEvent, translate, { front: true }).map(({ range }) => range.start.line)).toEqual([3]);
  });

  it('warns at the gestures a front plays beside a use case, with the remedies of a front, wherever they stand', () => {
    const besideAUseCase = [
      step(3, 'action', 'the customer opens the menu of Desk lamp', 'ActorPerforms'),
      step(4, 'action', 'the customer browses the catalog', 'ActorPerforms', 1, 'browseCatalog'),
      step(5, 'action', 'the customer removes Desk lamp from the cart', 'ActorPerforms'),
    ];

    expect(stepDiagnostics(besideAUseCase, translate, { front: true }).map(({ range, code, message }) => [range.start.line, code, message])).toEqual(
      [3, 5].map((line) => [
        line,
        'severalActs',
        'This When plays gestures beside a use case, so their effects would go to that use case. Put the gestures in the use case, check what they went to see by reading the screen in a Then, or make a scenario of each When.',
      ]),
    );
  });
});

describe('what the editor says of a refusal checked by the route of its page alone', () => {
  const refusals = [{ file: 'steps/access.steps.ts', line: 3, action: 'the visitor must sign in first', expression: 'UnauthorizedPage' }];
  const text = "import { Then } from '@semantic-cucumber/cucumber';\n\nThen.UI.RouteIs('the visitor must sign in first', UnauthorizedPage);\n";

  it('warns on the line of the declaration, with the form that stops the When at the refusal', () => {
    expect(refusalByRouteDiagnostics(refusals, (file) => file === 'steps/access.steps.ts', text, translate)).toEqual([
      expect.objectContaining({
        range: { start: { line: 2, character: 0 }, end: { line: 2, character: text.split('\n')[2]!.length } },
        severity: 2,
        code: 'refusalByRoute',
        message: "This phrase checks a refusal by the route of UnauthorizedPage alone. The When goes on past the refusal, and the scenario stays the nominal case of its use case. Write it with Then.UI.AccessDenied('…').notifiedBy(UnauthorizedPage).",
      }),
    ]);
  });

  it('says nothing of another file', () => {
    expect(refusalByRouteDiagnostics(refusals, (file) => file === 'steps/cart.steps.ts', text, translate)).toEqual([]);
  });
});

describe('what the editor says of a page whose route is not written from its first /', () => {
  const text = "import { UI } from '@semantic-cucumber/cucumber';\n\nexport const OrderPage = UI.page({\n  route: 'orders/:orderId',\n  access: 'authenticated',\n";
  const miswritten = [
    { file: 'semantics/pages/order.page.ts', line: 4, page: 'OrderPage', route: 'orders/:orderId', corrected: '/orders/:orderId' },
    { file: 'semantics/pages/order.page.ts', line: 5, page: 'LivePage', route: 'ws://localhost/live' },
  ];

  // The run refuses the page at its declaration: an error, where every other finding of check is a warning.
  it('marks the line of its route as an error, with the route to write', () => {
    expect(miswrittenPageRouteDiagnostics(miswritten, (file) => file === 'semantics/pages/order.page.ts', text, translate)).toEqual([
      expect.objectContaining({
        range: { start: { line: 3, character: 0 }, end: { line: 3, character: "  route: 'orders/:orderId',".length } },
        severity: 1,
        code: 'miswrittenPageRoute',
        message: "The route of OrderPage is not written from its first /. The run refuses this page. Write '/orders/:orderId'.",
      }),
      expect.objectContaining({
        severity: 1,
        message: 'The route of LivePage is not written from its first /. The run refuses this page. Write the path that follows the address of the application.',
      }),
    ]);
  });

  it('says nothing of another file', () => {
    expect(miswrittenPageRouteDiagnostics(miswritten, (file) => file === 'semantics/pages/home.page.ts', text, translate)).toEqual([]);
  });
});

describe('what the editor says of an act written under the other When', () => {
  const translate = createTranslator(CATALOGS.en, 'en');
  const text = "import { When } from '@semantic-cucumber/cucumber';\nWhen.ActorPerforms('the {customer} leaves', ({ customer }) => customer.click(out));";

  it('marks the declaration as an error, naming the call', () => {
    const misplaced = [{ file: 'steps/leave.steps.ts', line: 2, cause: 'gestureAmongUseCases' as const, action: 'the {customer} leaves', expression: 'customer.click' }];

    expect(misplacedActDiagnostics(misplaced, () => true, text, translate)).toEqual([
      expect.objectContaining({ severity: 1, code: 'misplacedAct', message: 'customer.click is a gesture, which When.ActorPerforms does not make. Write this step with When.ActorInteractsWithUI, or move the gesture to the exec of its use case.' }),
    ]);
  });
});
