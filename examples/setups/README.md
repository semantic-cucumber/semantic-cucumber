# setups — la suite d'orders jouée dans d'autres montages de TI (129 · 0)

Des bancs de mainteneur : la suite d'intégration d'orders (demo-shop), reprise par liens symboliques et jouée telle
quelle, sans le montage « tout en conteneurs » de demo-shop
([fiche 129](../../docs/evolutions/129-un-point-de-montage-par-systeme.md), lot 0). Chacun dit ce que la lib fait
quand ce n'est pas elle qui monte l'application, et doit finir comme orders dans son montage d'origine :
33 exécutions vertes, 18 cas prouvés sur 24, un modèle écrit.

```
orders-on-host/             B : orders sur l'hôte par env.start (+ health), MySQL, Kafka, WireMock dans le compose de
                            demo-shop ; mêmes adresses pour l'app et les tests (env.vars)
orders-in-process/          C : orders démarré dans le processus des tests, ses dépendances par Testcontainers sur des
                            ports aléatoires ; await en tête d'init.ts (ES modules)
orders-infra-built-later/   C, la forme d'une suite CommonJS (pas d'await en tête de module) :
                            initSemantics({ infra: async () => back(…)… })
orders-in-container/        D : les tests dans un conteneur du réseau Compose de demo-shop, à côté d'orders et de ses
                            dépendances ; la lib installée depuis ses archives npm pack ; orders reçoit l'adresse du
                            point de montage par le compose, run ne le démarrant pas
shared/orders-in-process.ts le démarrage des conteneurs et d'orders, commun aux deux bancs C
```

```bash
cd examples/setups/orders-on-host && npm run ti:run
cd examples/setups/orders-in-process && npm run ti:run          # Node ≥ 22.22 (testcontainers)
cd examples/setups/orders-infra-built-later && npm run ti:run
cd examples/setups/orders-in-container && npm run ti:run        # rapports recopiés dans reports/ par docker cp
```

Chaque `ti:run` prend le verrou de la pile demo-shop. Les liens symboliques sont voulus : ils éprouvent aussi une suite
partagée par liens, que l'analyse ignorait avant la 129. Kafka des bancs C : `confluentinc/cp-kafka:7.5.0` — la 7.9.0
est déclarée prête par Testcontainers 12.2, puis s'arrête (adresse annoncée `0.0.0.0`).
