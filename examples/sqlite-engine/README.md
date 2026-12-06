# sqlite-engine — un moteur écrit hors de la lib (047 lot 6)

La preuve que [`engines.md`](../../packages/cucumber/docs/engines.md) suffit : un moteur SQLite écrit en ne suivant
que ce guide, sans rien changer à la lib, et qui n'importe que l'API publique de `@semantic-cucumber/system`.

```
service/library.ts      le service testé : un guichet de prêt qui écrit ses prêts dans SQLite
test/integration/       la suite semantic-cucumber : une vue Systems.SqlDatabase, inchangée d'un moteur à l'autre
  semantics/systems/engines/
    sqlite.ts                 le moteur : dialecte, client sur node:sqlite (rien à installer), Engines.sql(…)
    sqlite.contract.test.ts   le contrat SQL de la lib joué sur ce moteur (Vitest, dans npm run test:unit)
    sqlite.test.ts            ses tests propres
                              (la suite charge semantics/**/!(*.test).ts : Cucumber ne les charge pas)
```

```bash
npm run ti:run -w @examples/sqlite-engine     # 3 scénarios, le rapport montre la base « library »
npx vitest run examples/sqlite-engine          # le contrat SQL : 7 cas (sans empreinte : SQLite n'a pas de hachage)
```

Le service tourne dans le processus de la suite, derrière le transport (`back({ send })`) : l'exemple n'a besoin
ni de port ni de conteneur. La base est un fichier (`.data/library.db`), lu par le moteur comme un service distant
l'écrirait. `DATABASE_URL` en choisit un autre.
