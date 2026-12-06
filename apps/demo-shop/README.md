# demo-shop — le banc back multi-ms (évol 034, 084)

Les services fictifs d'une boutique en ligne, et leurs tests d'intégration **sémantiques** :
les TIs de la lib côté back, sur un exemple qu'on maîtrise. Depuis 084, le banc sert aussi de vitrine :
ses suites gardent quelques trous crédibles, choisis pour que le rapport ait quelque chose à montrer
(liste dans [`docs/evolutions/084-demo-shop-vitrine.md`](../../docs/evolutions/084-demo-shop-vitrine.md) §3.5).

```
orders         POST /orders → GET catalog /products/:sku (le prix) → table orders → POST inventory /reservations
               (giftWrap : la commande est emballée pour un cadeau)
               GET /orders (l'historique du client connecté, la plus récente d'abord, sans les masquées)
               POST /orders/:id/cancel (le client, le support) → POST inventory /releases si confirmée
               → bus OrderCancelled (connexion au bus au premier envoi : le get started tourne sans bus)
               POST /orders/:id/refund (le support seul)
inventory      POST /reservations → table stock → bus OrderConfirmed | StockShortage
               POST /releases → table stock (les unités d'une commande annulée reviennent)
               GET /stock?skus=a,b (pour tous : les unités, et le jour du retour annoncé)
               POST /restocks (l'entrepôt : unités arrivées, ou jour du retour) → bus StockReplenished
               quand un produit épuisé revient
notifications  consomme OrderConfirmed | StockShortage | OrderShipped | CustomerRegistered | CustomerDeleted
               → POST /mailer/v1/messages (fournisseur)
               → Redis notified:<template>:<orderId|customerId> (un event redélivré ne renvoie pas le mail)
               POST /stock-alerts, DELETE /stock-alerts/:id (un visiteur, sans session) → Redis
               stock-alert:<sku>:<id> ; consomme StockReplenished → un mail back-in-stock par alerte, oubliée ensuite
               WebSocket /live (le jeton client en sous-protocole, après « bearer ») : relaie OrderShipped et
               OrderDelivered au seul client qu'ils nomment, en trames orderShipped | orderDelivered ;
               le client y envoie { type: mute, orderId } → trame muted, plus rien de la commande sur ce canal
               GET /live/events (jeton client en Authorization Bearer) : les mêmes nouvelles en Server-Sent Events,
               event: orderShipped | orderDelivered, data: le reste de la trame
               socket.io (chemin par défaut, jeton en Authorization Bearer) : chaque nouvelle un événement de son
               nom ; emit('mute', { orderId }) → muted
customers      POST /customers (inscription) → tables customers → bus CustomerRegistered
               POST /sessions (connexion, verrou après 5 échecs) → jeton client
               /customers/me : profil, adresses, suppression (anonymise → bus CustomerDeleted)
               GET /customers/:id (le support) · GET /delivery-addresses/:email (jeton de service)
catalog        MongoDB : collections products, price_history et reviews (base catalog)
               GET /products/:sku, GET /categories/:category/products (produits en vente, pour tous,
               avec leurs photos et leur description)
               GET /products/:sku/reviews (pour tous) · POST /products/:sku/reviews (le client ; son prénom
               demandé à customers, GET /customers/me avec le jeton du client)
               POST /products, /products/:sku/publish|withdraw, PUT /products/:sku/price (le merchandiser)
               → bus PriceChanged | ProductWithdrawn
shipping       consomme OrderConfirmed (→ expédition, adresse lue dans customers) | OrderCancelled (→ arrêtée)
               POST /shipments/:id/dispatch (l'entrepôt) → POST transporteur /labels → bus OrderShipped
               POST /carrier-webhooks/delivered (jeton du transporteur) → bus OrderDelivered
               GET /orders/:orderId/shipment (le client suit son colis)
shared/        le serveur HTTP JSON, la lecture d'env et les jetons, communs aux services
get-started/   le get started du README de la lib, suivi à la lettre contre orders (évol 058)
```

Chaque service : `src/` (logique pure + adaptateurs), `test/unit/` (Vitest, lancé par
`npm run test:unit` à la racine), `test/integration/` (la suite semantic-cucumber, arborescence
de [`project-structure.md`](../../packages/cucumber/docs/project-structure.md)).

## Lancer

```bash
docker compose -f apps/demo-shop/docker-compose.yml up -d --build --wait   # la pile, en topologie TI
npm run ti -w @demo-shop/orders          # ou inventory, notifications, customers, catalog, shipping
npm run ti:dry -w @demo-shop/orders      # appariement des steps, sans pile
docker compose -f apps/demo-shop/docker-compose.yml down --volumes
```

`npm run ti:run -w @demo-shop/orders` (ou inventory, notifications) fait tout d'un geste avec
`semantic-cucumber run` : monte le service et ses moteurs, exécute, sert le rapport, démonte
(`<service>/semantic-cucumber.json`). C'est le seul lanceur qui
joue les **façons de faire** (040) : « Alice orders … » s'y fait par la route actuelle `POST /orders`
et, une fois de plus, par l'ancienne `POST /api/orders` gardée pour les clients d'avant — une seule
action, deux routes (`route: { current, legacy }`), et le même résultat exigé.

## Les moteurs — MySQL ou Postgres, Kafka ou RabbitMQ (047)

orders et inventory écrivent derrière un port (`OrderStore`, `StockStore`) ; l'adaptateur se choisit par le
schéma de `DATABASE_URL` (`mysql://` ou `postgres://`), la même image tourne sur les deux. Un profil compose
par moteur : `mysql` par défaut (`.env`), `postgres` à la demande.

```bash
COMPOSE_PROFILES=postgres SHOP_DATABASE_URL=postgres://shop:shop@postgres:5432/shop \
  docker compose -f apps/demo-shop/docker-compose.yml up -d --build --wait     # Postgres sur 5433
```

`postgres/init.sql` reprend les tables de `mysql/init.sql` ; la base d'audit de MySQL y est un **schéma**
(`audit.order_events` se lit pareil sur les deux). Les **tests de contrat** jouent la même suite contre chaque
adaptateur et nomment celui qui casse le port, là où une TI ne verrait qu'un mauvais statut :

```bash
COMPOSE_PROFILES=mysql,postgres docker compose -f apps/demo-shop/docker-compose.yml up -d --wait mysql postgres
npm run test:contract -w @demo-shop/orders      # ou inventory
```

Le bus suit la même règle : inventory publie, notifications consomme derrière un port
(`InventoryEventPublisher`, `InventoryFeed`), l'adaptateur se choisit par le schéma de `BROKER_URL`
(`kafka://` ou `amqp://`). Profils `kafka` par défaut, `rabbitmq` à la demande ; en RabbitMQ, les services
publient sur l'exchange topic `shop`, et la clé de routage est le nom du topic Kafka.

Une **pile** par axe, composées au lancement — les TIs ne changent pas d'une pile à l'autre :

```bash
npm run ti:run -w @demo-shop/orders -- --stack postgres
npm run ti:run -w @demo-shop/inventory -- --stack postgres,rabbit     # défaut : mysql,kafka
npm run ti:run -w @demo-shop/notifications -- --stack rabbit          # défaut : kafka
```

inventory est **à moitié migré** vers RabbitMQ : sa pile `rabbit` ne joue que les scénarios marqués
`@migrated` (`"tags": "@migrated"`), l'ancienne pile `kafka` joue tout. Le nom du tag est celui du corpus ;
`--tags <expr>` resserre le filtre à la main. Le rapport le dit en tête : « sur postgres + rabbit ·
@migrated · 3/5 ».

`--all-scenarios` joue la pile sans son filtre et dit où en est la migration : les 2 scénarios d'accès,
non marqués, passent déjà sur RabbitMQ — « prêts à marquer ». Un scénario marqué qui échoue est une
régression (sortie 1) ; un non marqué qui échoue est attendu (sortie 0).

```bash
npm run ti:run -w @demo-shop/inventory -- --stack postgres,rabbit --all-scenarios
```

`--stack all` joue chaque entrée de `"matrix"` (inventory : `mysql + kafka`, puis `postgres + rabbit`), un run
chacune, et fusionne le tout en un rapport « scénario × pile » qui désigne ce qui diverge d'une pile à l'autre.
`--no-serve` écrit le rapport sans le servir, pour que la commande rende la main.

```bash
npm run ti:run -w @demo-shop/inventory -- --stack all --no-serve
```

## La topologie TI — chaque service testé seul

Un service n'est jamais branché à ses vrais pairs : tout pair HTTP est le WireMock `partners`
(catalog et inventory pour orders, customers pour catalog, customers et le transporteur pour shipping, le fournisseur de mail pour
notifications), et notifications comme shipping consomment
des topics que seule leur suite alimente (`notifications-ti.*`, `shipping-ti.*`). Sans cet isolement, le vrai
notifications réagirait aux events que la suite d'inventory fait émettre, et ses mails
tomberaient dans les fenêtres d'observation d'une autre suite. Brancher les vrais pairs entre
eux, c'est la topologie **e2e**, à venir avec l'instrumentation complète (017 étage 2).

## L'authentification

`shared/src/tokens.ts` signe des JWT HS256 avec le secret commun du compose (`x-auth-secret`). orders
exige un jeton **client** (le client est celui du jeton) ; inventory exige un jeton **de service** portant
le droit `reserve` (401 sans jeton valide, 403 sans le droit). customers délivre le jeton client à la connexion
(`POST /sessions`) et ne donne une adresse de livraison qu'à un jeton de service portant `read-addresses`. Les
suites signent avec le même module.

Ports hôte décalés pour cohabiter avec la pile d'un autre corpus : MySQL 3307, Postgres 5433, Kafka 9095, RabbitMQ 5673,
MongoDB 27018, WireMock 9091, services 3001-3006.
