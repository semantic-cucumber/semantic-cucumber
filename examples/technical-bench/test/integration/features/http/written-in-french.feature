# language: fr
Fonctionnalité: Une feature écrite en français se joue et se lit comme une feature anglaise

  Les mots-clés sont ceux du français ; les phrases sont celles du banc. Le run la joue, l'éditeur y trouve ses
  steps, ses lenses, ses diagnostics et son arbre, comme dans une feature anglaise.

  Contexte:
    Soit Ada is a client

  Scénario: La clé d'API de l'acteur et la query de l'appel arrivent au service
    Quand Ada reads the echo with the query "page=2"
    Alors Ada receives 200
    Et the service received from Ada the query parameter "api_key" set to "bench-key"
    Et the service received from Ada the query parameter "page" set to "2"

  Plan du scénario: La page <page> arrive au service
    Quand Ada reads the echo with the query "page=<page>"
    Alors the service received from Ada the query parameter "page" set to "<page>"

    Exemples:
      | page |
      | 3    |
      | 4    |
