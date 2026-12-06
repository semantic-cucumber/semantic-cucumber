# technical-bench — ce que la lib promet de ses transports, prouvé par `run` (117)

Un banc de mainteneur, sans cohérence métier : ce que la vitrine demo-shop ne doit pas porter. Chaque scénario
nomme la promesse qu'il prouve, et s'est vu échouer contre le défaut qu'il garde
([fiche 117](../../docs/evolutions/117-un-banc-technique.md)).

```
service/                un service Node (node:http) : une route par chose à éprouver, joint sur un vrai port
schemas/                le schéma Avro, lu par le service et par la suite
docker-compose.yml      sa pile à lui, ports à part de demo-shop (service 3910, Kafka 9196, mocks 9197 et 9198)
test/integration/
  features/http/        la query et les en-têtes d'un acteur et d'un appel, les réponses par type, les corps ;
                        trois API externes, deux sous un même serveur de mocks, une sur le sien
                        une feature en `# language: fr`, jouée par `run`, lue par l'éditeur et par l'analyse comme l'anglaise ;
                        un bouchon du décor relu par son nom après que la suite a rechargé ses mappings
                        une façon de faire qui échoue exprès (@failing-way), jouée seule
  features/bus/         un message Avro, cadré à la Confluent, lu par son decode avec sa clé et ses en-têtes ;
                        un event Avro publié par la suite (fabrique qui rend des octets), sa clé gardant l'ordre (115) ;
                        une tranche qui lit les deux topics du bus ensemble, un message dit une seule fois
  features/push/        une alerte poussée sur un flux SSE ; la coupure (@cut), jouée seule
  report/               la suite du rapport du banc service (test:report) : les tranches du bus, la feature en français
browser/                la suite front, projet à part : un login en sessionStorage, deux acteurs qui alternent ;
                        ce que le navigateur garde (onglet, cookie, IndexedDB) posé puis relu (156 · 2) ;
                        les conditions du navigateur, heure, réseau, écran, permission (156 · 3) ;
                        une route appelée à deux moments, comptée une fois (test:report dans test/report)
```

```bash
npm run ti:run -w @examples/technical-bench
npm run ti:cut -w @examples/technical-bench   # le service coupe son canal push : le scénario doit échouer en le nommant
npm run ti:calls -w @examples/technical-bench # chaque scénario garde les appels qu'il a faits, sur chaque serveur de mocks
npm run ti:failing-way -w @examples/technical-bench # la façon par défaut passe, l'autre échoue : le rapport doit le dire
npm run ti:browser -w @examples/technical-bench
```

À jouer quand un lot touche le transport HTTP (puis le bus, le push, le client navigateur), et une fois avant une
livraison. Hors du site et de `npm run test:report` : il vérifie ce que la lib envoie et lit, pas le rapport.
