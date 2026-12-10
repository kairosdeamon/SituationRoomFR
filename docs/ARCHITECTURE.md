# Architecture

## Principes

1. **Un graphe, deux vues.** Le graphe de connaissances est la source de vérité ; les deux
   interfaces ne sont que des projections.
2. **API sous-graphes.** Le front consomme des sous-graphes JSON filtrés (`/api/graph?filiere=…`),
   pas le graphe entier. C'est le pattern des dashboards temps réel (type OSIRIS/MTS) appliqué à
   des données de référence.
3. **Provenance sur chaque arête.** Toute relation porte sa source (Wikidata, site corporate,
   presse) et un score de confiance. Une carte sans provenance n'est pas défendable.

## État actuel (squelette)

```
Next.js 16 (App Router) + @codegouvfr/react-dsfr
├── /               Vue analyse : carte MapLibre + panneau de couches + table + briefing
├── /situation      Situation room : HUD sombre, bascule carte/graphe (C/G), panneau entité
├── /api/graph      Sous-graphe JSON (?filiere=…)
└── src/components  MapView (MapLibre GL), GraphView (Sigma.js), LayerPanel, Briefing
```

Données : `data/sample/*.json` générées par `scripts/fetch-wikidata.mjs` (requêtes SPARQL réelles
sur l'endpoint Wikidata, cf. commentaires du script).

## Cible

| Brique | Choix | Rôle |
|---|---|---|
| Référentiel + vecteurs | Neon (Postgres) + pgvector | Sirene, INPI, embeddings des contenus |
| Graphe | Neo4j (Aura free tier) | projection du KG, traversées multi-niveaux |
| Extraction | LLM (Mistral / Claude) en structured output | typage des relations, score de confiance, entity resolution |
| Scraping | worker Python (Render/Fly) | sites corporates, robots.txt respecté |
| Orchestration | GitHub Actions | ré-ingestions planifiées, export sous-graphes statiques |
| Front | Next.js sur Vercel | les deux vues |

## Décision Postgres + Neo4j (et pas l'un ou l'autre)

- Les requêtes qui font la valeur (chemins de la matière première au produit, fournisseurs communs
  à deux groupes, analyse de coupure d'une filière) sont naturelles en Cypher, pénibles en SQL
  récursif.
- Les données brutes volumineuses (36 M d'établissements Sirene) et les vecteurs restent dans
  Postgres.
- Le graphe Neo4j est une **projection régénérable** depuis Postgres : pas de source de vérité
  dupliquée.

## Briques réutilisables à extraire

Deux composants n'existent pas dans l'écosystème DSFR et mériteraient d'être publiés séparément
(catalogue code.gouv.fr) :

1. **Graphe Sigma thémé DSFR** (couleurs/typographie issues des variables CSS du système).
2. **HUD layer-panel** accessible (couches activables avec compteurs, navigation clavier).
