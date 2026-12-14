# Schéma des données — version 1

Source unique des constantes et des règles : [`src/lib/schema.mjs`](../src/lib/schema.mjs) (scripts Node et application). Types TypeScript : [`src/lib/enonces.ts`](../src/lib/enonces.ts).

## 1. Principes

1. **Trois couches.** Entités (qui), énoncés (qui est lié à qui, et pourquoi on le croit), calculés (contrôle ultime, souveraineté : régénérables, jamais saisis).
2. **Une relation sans provenance n'entre pas dans le graphe** : au moins une source datée, une méthode et une confiance.
3. **Le présent se dessine, l'historique se lit.** Carte, globe et graphe ne montrent que les énoncés actifs ; transformations, changements de statut et relations terminées vivent dans la fiche (§5).
4. **Aucune personne physique.** Dirigeants et bénéficiaires personnes physiques ne sont ni lus ni stockés ; seules des catégories (« personne physique non nominative ») apparaissent.
5. **schema.org en vocabulaire d'entités, pas en modèle de relations** (§2).

## 2. Entités et alignement schema.org

`entreprises.json` (v0, inchangé) porte l'identité Wikidata ; `fiches.json` (script `data:fiches`) porte l'identité administrative.

| Notre champ | schema.org (`Organization`) | Remarque |
|---|---|---|
| `nom` / `nomSirene` | `name` / `legalName` | |
| `siren` | `iso6523Code` (`0002:` + SIREN, à vérifier), `taxID` | l'ISO 6523 est moins ambigu que `taxID` |
| `lei` | `leiCode` | |
| `dateCreation` | `foundingDate` | |
| `siege` | `legalAddress` | |
| `employes` + date | `numberOfEmployees` | on y ajoute la date et la source |
| `wikidata` | `sameAs` | |
| énoncé `capital` | `parentOrganization` / `subOrganization` | **lien nu** : ni part, ni date, ni source |
| énoncé `approvisionnement` | — | `Offer` / `seller` ne modélisent pas un graphe fournisseur ↔ client |
| `produit` | `Product` | nomenclature (NC8/HS, CPA, PRODCOM) en plus |

Hors schema.org : toutes les relations (§3), la provenance, la confiance, les parts, les dates de période. On s'inspire de Wikidata (énoncé + qualificatifs + références) et du standard d'Open Ownership (BODS) pour la structure.

## 3. Énoncés (relations)

Fichiers : `data/sample/enonces/<source>.json` — un fichier par source, régénérable (`wikidata`, `sirene`, `gleif`, `manuel`). Références de nœuds : `Q123` (Wikidata), `siren:123456789`, `lei:XXXXXXXXXXXXXXXXXXXX`.

Sens unique : la relation va de celui qui **donne** à celui qui **reçoit**.

| Catégorie | Lecture `sujet → cible` | Types |
|---|---|---|
| `capital` | sujet détient cible (parent → filiale) | `filiale` (contrôle probable), `controle` (> 50 %, ou consolidation), `participation`, `co-controle` |
| `approvisionnement` | sujet fournit cible (fournisseur → client) | `fournit`, `sous-traite`, `licence`, `service` |
| `partenariat` | sujet s'associe à cible (symétrique) | `co-entreprise`, `r-et-d`, `consortium`, `distribution` |
| `gouvernance` | sujet dirige cible (personne **morale**) | `dirigeant-personne-morale` : un indice de contrôle, pas une preuve de capital |

### Capital
`part` (`exacte` ou `min`/`max`, en %), `partVote`, `base` (`detention-capital`, `consolidation-comptable`, `droits-de-vote`), `directe`, `debut`, `fin`. Une détention Wikidata sans pourcentage est une **participation**, pas un contrôle (« Dassault Aviation → Thales » est minoritaire) ; le pourcentage (P1107) la requalifie.

### Approvisionnement
Un fournisseur fournit **un produit** à un client, à une **étape** de la chaîne, avec de quoi mesurer la dépendance :

```json
{ "id": "approvisionnement:siren:123456789>Q2:prod:cellule-li-ion-85076000",
  "categorie": "approvisionnement", "type": "fournit",
  "sujet": "siren:123456789", "cible": "Q2",
  "produit": "prod:cellule-li-ion-85076000", "etape": "composant", "rang": 1,
  "sourcing": "limite", "partDesAchatsClient": 35.5, "partDuCAFournisseur": 12,
  "site": { "pays": "FR" }, "debut": "2021",
  "sources": [{ "type": "rapport", "url": "https://…", "extrait": "…", "recupereLe": "2026-12-13" }],
  "confiance": 0.8, "methode": "validation-manuelle" }
```
`produits.json` : `{ id: "prod:…", libelle, nomenclature: { systeme: NC8|HS|CPA|PRODCOM|NAF, code }, niveau: matiere|composant|sous-ensemble|systeme|produit-fini|service }`. `etape` : `matiere-premiere`, `composant`, `sous-ensemble`, `systeme`, `integration`, `distribution`, `service`. `sourcing` : `unique`, `limite`, `multiple`. Un `fournit` sans produit est refusé.

## 4. Provenance et confiance

`sources[]` : `type` (`wikidata`, `sirene`, `gleif`, `bodacc`, `rapport`, `site`, `marche-public`, `brevet`, `manuel`), `url`, `identifiant`, `extrait`, `recupereLe` (obligatoire). `methode` : `structure`, `extraction-llm`, `validation-manuelle`, `calcule`.

**La `confiance` change de sens** : elle estime désormais la probabilité que l'énoncé soit exact *et actuel* (v0 : 1 pour tout Wikidata structuré). Valeurs de départ : P355 0,8 ; P127 sans part 0,6 ; deux sources concordantes 0,85 ; avec part 0,9 ; consolidation GLEIF 0,85 ; gouvernance Sirene 0,6 ; saisie manuelle 0,7 par défaut.

## 5. Historique et surfaces d'affichage

Un énoncé est **actif** s'il a commencé (`debut`) et n'est pas terminé (`fin`) ; dates partielles acceptées (`2019`, `2019-03`). `surfacesDe(e)` rend `["carte","graphe","fiche"]` pour un actif, `["fiche"]` pour un énoncé terminé, invalidé ou de gouvernance. Les **événements** (`evenements/<source>.json` : création, cessation, changement de dénomination ou de forme juridique, acquisition, procédure collective…) ne s'affichent que dans la fiche. L'API applique la règle : `/api/enonces?surface=carte` ne sert que des relations actives ; `/api/entreprise/{id}` sert tout, historique compris.

## 6. Contrôle ultime et souveraineté (calculés)

`npm run data:controle` écrit `controle.json` et `souverainete.json`.

- **Remontée** : seuls `filiale` et `controle` actifs contrôlent ; plusieurs contrôleurs distincts → `co-controle` ; cycle → `inconnu` ; profondeur ≤ 8.
- **Terminal** : `groupe-tete`, `capital-disperse` (GLEIF `NO_KNOWN_PERSON`), `personne-physique` (non nominative, `NATURAL_PERSONS`), `controle-non-consolide` (`NON_CONSOLIDATING` : dirigée par des personnes morales qui ne publient pas de comptes consolidés — le contrôle existe mais GLEIF ne le détaille pas), `chaine-interrompue` (`NO_LEI`, `NON_PUBLIC`, obstacles juridiques), `co-controle`, `inconnu`. `completude` : 1 pour capital dispersé ou personne physique confirmés, 0,5 pour un groupe tête sans confirmation, un contrôle non consolidé ou un co-contrôle, 0,2 sinon. La raison d'exception stockée dans `lei.json` fait foi.
- **Statut de souveraineté** : `france`, `ue`, `hors-ue` ou `indetermine`, selon le **pays du siège du groupe tête** (centre de décision), pour les terminaux `groupe-tete`, `capital-disperse` et `personne-physique`. Une `reserve` (`capital-disperse`, `personne-physique`) dit ce que l'on ne sait pas au-dessus : nationalité des actionnaires finaux ou des personnes physiques. Chaîne interrompue, co-contrôle ou inconnu → `indetermine`, même pour une entité de siège français (une filiale française d'un groupe étranger n'est pas « France »). L'indéterminé est toujours affiché, avec la `couverturePct`.
- **Deux mesures, à ne pas confondre** : `statut` (qui **contrôle** : indéterminé tant que le contrôleur n'est pas identifié, y compris pour un contrôle par des entités sans comptes consolidés, qui peuvent être étrangères — fonds d'investissement par exemple) et `statutSiege` (où se trouve le **siège du groupe tête**, couverture plus large, à lire avec ses réserves). L'écart entre les deux est un résultat en soi.
- **Par filière** : `parStatut` et `parStatutSiege`, en nombre d'entités et en effectifs (ordre de grandeur, effectifs Wikidata), avec `dontReserve`, `parTerminal`, `couverturePct` et `couvertureSiegePct`.

**Niveau de visualisation** : un *mode transversal*, pas un niveau de zoom. Il remplace la famille d'arêtes affichée (capital au lieu d'approvisionnement) sur les mêmes nœuds, car mélanger les deux familles produit une pelote illisible. Il a sa propre vue de synthèse au niveau filières (tableau de souveraineté), et se manifeste ailleurs par une coloration des nœuds et la chaîne de capital dans la colonne de droite.

## 7. Alimentation par source

| Source | Script (`npm run …`) | Écrit | Apporte | Ne donne pas |
|---|---|---|---|---|
| Wikidata (existant) | `data:migrer` | `enonces/wikidata.json` | relations de capital sans part | parts, dates |
| Wikidata (qualificatifs) | `data:capital` | idem (mis à jour) | part (P1107), début/fin (P580/P582) | couverture faible |
| Sirene (API Recherche d'Entreprises) | `data:fiches` | `fiches.json`, `evenements/sirene.json`, `enonces/sirene.json` | dates, nature juridique, catégorie, finances, dirigeants **personnes morales** | **aucun lien de capital** |
| GLEIF niveau 2 | `data:gleif` | `lei.json`, `enonces/gleif.json` | parent comptable ultime, exceptions (terminaux), pays | consolidation ≠ propriété ; couverture partielle |
| Tableur de curation | `data:approvisionnement` | `enonces/manuel.json`, `produits.json` | fournisseur → client avec produit, étape, parts | — |
| Calcul | `data:controle` | `controle.json`, `souverainete.json` | contrôleur ultime, statut, souveraineté | — |

À venir (non fait) : BODACC (événements), documents d'enregistrement universel (actionnariat daté, extraction LLM), marchés publics (acheteur ↔ titulaire), pays et coordonnées des filiales.
