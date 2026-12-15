# ◈ Situation Room France

**Cartographie et graphe de connaissances des filières industrielles françaises.**

Deux vues, un seul jeu de données :

| Vue | Usage | Habillage |
|---|---|---|
| **Vue analyse** (`/`) | exploration sobre : carte géographique, tableau, briefing | 100 % DSFR (Système de Design de l'État) |
| **Situation room** (`/situation`) | démonstration / communication : HUD sombre, couches activables, graphe interactif | DSFR + habillage console custom |

La vue analyse est la contribution « culture des outils publics » (propre, accessible, réutilisable
par une administration) ; la situation room est le facteur d'attention. Les deux consomment
exactement le même graphe.

## Démarrage

```bash
npm install          # les assets DSFR sont bundlés via react-dsfr (aucune copie manuelle)
npm run data:fetch   # extrait le jeu de données d'amorçage depuis Wikidata (SPARQL)
npm run dev          # http://localhost:3000
```

Checks : `npm run typecheck` && `npm test` && `npm run build`.

### Variables d'environnement

Aucune n'est obligatoire : le build et la preview fonctionnent sans clé. Voir [`.env.example`](.env.example).
`NEXT_PUBLIC_IGN_KEY` (non vide) active le fond Plan IGN (Géoplateforme) ; sans elle, repli sur OpenStreetMap.

### Rapprochement Sirene (SIREN / NAF)

```
npm run data:match   # ~1-2 min, API Recherche d'Entreprises (sans clé) → referentiel.json + journal-match.json
```

Seuls les noms strictement identiques sont retenus ; les cas ambigus ou partiels restent dans `data/sample/journal-match.json` pour revue manuelle.

## D'où viennent les données ?

Le squelette est alimenté par une **extraction réelle de Wikidata** (script
[`scripts/fetch-wikidata.mjs`](scripts/fetch-wikidata.mjs)) : entreprises industrielles françaises
de plus de 5 000 salariés, avec secteur, effectif, chiffre d'affaires, coordonnées de siège
et relations filiales / propriétaires (propriétés `P1128`, `P2139`, `P625`, `P355`, `P127`).
Voir [docs/DATA.md](docs/DATA.md) pour les sources et le cadre légal.

## Architecture (cible)

```
Wikidata (SPARQL) ─┐
Sirene / INPI ─────┼─→ pipeline d'ingestion (Python) ─→ Postgres (Neon) + pgvector
Sites web (scraping)│                                   │
BODACC / presse ───┘         extraction LLM (relations fournisseurs/technologies)
                                     │
                              Neo4j (projection graphe)
                                     │
                     API sous-graphes JSON (Next.js route handlers)
                                     │
                 ┌───────────────────┴───────────────────┐
          Vue analyse (DSFR)                      Situation room (HUD)
```

Détails : [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) ·
feuille de route : [docs/ROADMAP.md](docs/ROADMAP.md)

## Avertissement bloc-marque

Le header utilise la structure DSFR mais ce service **n'est pas un site officiel de l'État**.
L'usage du bloc-marque « République Française » est réglementé : à réserver au cas où le projet
serait hébergé ou endossé par une administration.

## Licence

Code : MIT (voir [LICENSE](LICENSE)).
Données extraites : Wikidata (CC0), à citer selon la politique Wikimedia.


### Situation room : globe et calques

La situation room (`/situation`) affiche par défaut un **globe 3D** (MapLibre, projection globe) sur fond sombre, avec étiquettes, arcs de grand cercle entre entreprises liées et rotation douce jusqu'à la première interaction.
Raccourcis : `C` carte · `G` graphe · `P` globe/plat · `L` liens · `E` étiquettes · `S` lentille (filières → contrôle → siège) · `R` recentrer · `Échap` désélectionner.
Le fond du globe est **100 % open source** : MapLibre GL JS + [OpenFreeMap](https://openfreemap.org) (tuiles vectorielles des données OpenStreetMap, schéma OpenMapTiles, sans clé), recoloré en sombre côté client (`src/lib/style-sombre.ts`). Attribution ajoutée automatiquement par MapLibre. Si le fond est injoignable, repli sur le style de démonstration de MapLibre. `NEXT_PUBLIC_FOND_GLOBE_STYLE_URL` permet de pointer un autre style, par exemple auto-hébergé (OpenFreeMap fournit des planisphères complets téléchargeables).
La conception en couches activables avec compteurs s'inspire d'OSIRIS (MIT, https://github.com/simplifaisoul/osiris) ; aucun code n'en est repris, et ses couches sensibles (CCTV, Telegram, scans) ne sont volontairement pas reprises.


### Chaîne de données v1 (énoncés, fiches, contrôle)

```
npm run data:migrer      # relations.json → enonces/wikidata.json (provenance, confiance, type)
npm run data:capital     # parts et dates Wikidata (réseau)
npm run data:fiches      # fiches Sirene, événements, dirigeants personnes morales (réseau)
npm run data:gleif       # LEI et parents ultimes GLEIF (réseau, ~10-15 min)
npm run data:controle    # contrôleur ultime et souveraineté par filière
```
API : `/api/enonces?surface=carte|graphe|fiche`, `/api/entreprise/{id}`, `/api/souverainete`. Spécification : [docs/SCHEMA.md](docs/SCHEMA.md).

La **lentille « Contrôle »** colore les entités selon deux mesures distinctes, affichées côte à côte : *qui contrôle* et *où est le siège du groupe tête* (indéterminé toujours visible, avec la couverture). La colonne de droite affiche la **chaîne de capital** de l'entité sélectionnée (du groupe tête à l'entité, avec parts, dates, sources, confiance, réserves) et son **historique**, qui n'est jamais dessiné sur la carte. Les arcs de la carte viennent de `/api/enonces?surface=carte` (relations actives uniquement). La page d'accueil ajoute un tableau de souveraineté par filière.
