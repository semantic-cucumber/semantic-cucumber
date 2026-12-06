import { CATALOGS, createTranslator } from '../../../../../src/i18n';
import { describe, expect, it } from 'vitest';

describe('what the end of a partial run says', () => {
  it('says one scenario played in the singular, in French', () => {
    const said = createTranslator(CATALOGS.fr, 'fr')('run.partialLeftOutOfHistory', { count: 1, played: 1, total: 211 });

    expect(said).toBe("Run partiel (1 scénario joué sur 211) : aucun point ajouté à l'historique du projet.");
  });

  it('says several scenarios played in the plural', () => {
    const said = createTranslator(CATALOGS.fr, 'fr')('run.partialLeftOutOfHistory', { count: 3, played: 3, total: 211 });

    expect(said).toBe("Run partiel (3 scénarios joués sur 211) : aucun point ajouté à l'historique du projet.");
  });
});
