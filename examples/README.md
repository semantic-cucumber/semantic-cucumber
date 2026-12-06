# examples — ce qui n'est ni la lib ni la vitrine

`apps/demo-shop` est la vitrine : une boutique cohérente, ses services et leurs suites. Ici vit le reste, chacun avec
sa raison d'être :

| Dossier | Ce que c'est | Qui le lit |
|---|---|---|
| [`access-requests/`](access-requests/) | l'exemple complet d'un domaine migré, typé et compilé, sans exécution | le skill `migrate-domain` (`reference/example.md`), gardé synchrone par `tools/docs/example-sync.test.ts` |
| [`sqlite-engine/`](sqlite-engine/README.md) | un moteur écrit hors de la lib, en ne suivant que `engines.md` | la preuve que le guide des moteurs suffit |
| [`technical-bench/`](technical-bench/README.md) | un banc de mainteneur sans métier : les promesses des transports, prouvées par `run` | les lots qui touchent HTTP, le bus, le push ou le navigateur |
| [`setups/`](setups/README.md) | la suite d'orders jouée dans d'autres montages de TI | les lots qui touchent aux points de montage |
