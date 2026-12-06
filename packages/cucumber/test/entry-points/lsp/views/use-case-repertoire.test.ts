import { describe, expect, it } from 'vitest';
import type { ActionDeclaration } from '../../../../src/analysis/declarations/actions';
import { repertoireOf, type Played } from '../../../../src/entry-points/lsp/views/use-case-repertoire';
import type { EditorProject } from '../../../../src/entry-points/lsp/workspace/editor-project';

const useCase = (name: string): ActionDeclaration => ({ name, description: name, routes: [] });
const PLACE_ORDER = useCase('placeOrder');
const CANCEL_ORDER = useCase('cancelOrder');
const BROWSE_CATALOG = useCase('browseCatalog');
const project = { analysis: { actions: [PLACE_ORDER, CANCEL_ORDER, BROWSE_CATALOG] } } as unknown as EditorProject;

const played = (useCaseName: string, actorTypes: string[], scenarioLine: number): Played => ({ useCase: useCaseName, actorTypes, file: 'ordering.feature', scenarioLine, scenarioName: `scenario ${scenarioLine}` });

const BY_A_CUSTOMER = played('placeOrder', ['customer'], 5);
const BY_A_VISITOR = played('placeOrder', ['visitor'], 12);
const BY_BOTH = played('browseCatalog', ['customer', 'visitor'], 20);
const BY_NO_ONE_NAMED = played('cancelOrder', [], 31);

describe('what an actor is seen doing', () => {
  const repertoire = repertoireOf(project, 'customer', [BY_A_CUSTOMER, BY_A_VISITOR, BY_BOTH, BY_NO_ONE_NAMED]);

  it('holds the use cases a step naming its type plays, whoever else plays them', () => {
    expect(repertoire.map((entry) => entry.action.name)).toEqual(['placeOrder', 'browseCatalog']);
  });

  it('lends it only the scenarios whose step names its type', () => {
    expect(repertoire.map((entry) => entry.played)).toEqual([[BY_A_CUSTOMER], [BY_BOTH]]);
  });

  it('files under no actor a use case only a step naming no type plays', () => {
    const everyActor = ['customer', 'visitor'].flatMap((type) => repertoireOf(project, type, [BY_NO_ONE_NAMED]));

    expect(everyActor).toEqual([]);
  });
});
