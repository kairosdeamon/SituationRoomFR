# Données : sources, qualité, cadre légal

## Sources

| Source | Ce qu'elle apporte | Accès | Licence |
|---|---|---|---|
| **Wikidata** | amorçage du graphe : entités, secteurs (`P452`), effectifs (`P1128`), CA (`P2139`), coordonnées (`P625`), filiales (`P355`), propriétaires (`P127`), prédécesseurs (`P155`/`P156`) | SPARQL public | CC0 |
| **Base Sirene (Insee)** | 25 M d'entreprises, 36 M d'établissements géolocalisés, NAF, effectifs par établissement | API + fichiers parquet | Licence ouverte |
| **API Recherche d'Entreprises** | recherche par nom/SIREN (jointure Wikidata ↔ Sirene) | API publique | — |
| **INPI / RNE** | comptes annuels, dirigeants, dépôts de brevets | API/données ouvertes | Licence ouverte |
| **BODACC** | événements de vie des entreprises (procédures collectives, cessions) — candidat idéal au feed temps réel de la situation room | API | Licence ouverte |
| **Sites corporates** | grain technologique : produits, fournisseurs, partenariats | scraping (worker) | données publiques, respect robots.txt |

## Qualité : les limites connues du squelette

- **Wikipédia/Wikidata biaisé par la notoriété** : couvre bien les grands groupes, mal les PME/ETI
  (les tier-2/3 des filières). Sirene comble ce trou pour la géographie et les effectifs, pas pour
  les relations commerciales.
- **Champs Wikidata hétérogènes** : effectifs et CA sont des snapshots à des dates variables, sans
  unité garantie. Toujours afficher l'ordre de grandeur, pas une précision factice.
- **Relations `P355` incomplètes** : les filiales déclarées sont un sous-ensemble (souvent
  historique). Ne jamais présenter le graphe comme exhaustif.

## Le pas vers le grain technologique

Le squelette Wikidata ne contient presque rien au grain « technologie/fournisseur » (cf. FabKG,
arXiv:2206.10318 : même « metal additive manufacturing » est absent de l'ontologie). Ce grain vient
de l'extraction LLM sur les sources non structurées :

1. schéma JSON de relations fixé à l'avance : `{source, cible, type: fournisseur|client|partenaire|
   concurrent|co-entreprise, objet, technologie, confiance, provenance}` ;
2. extraction par passage, avec **provenance obligatoire** (URL + extrait) ;
3. entity resolution : matcher vers SIREN quand possible, sinon créer une entité candidate
   marquée `résolution: manuelle` ;
4. revue humaine échantillonnée avant promotion dans le graphe public.

## Carte : fonds de plan

Le squelette utilise OpenStreetMap raster (démo). Cible : **tuiles vecteur IGN Géoplateforme**
(clé gratuite, service public) — cohérence institutionnelle et rendu net à tout zoom.

## Éviter le fourre-tout

Règle de conception : **une vue par question stratégique**, pas un catalogue de sources. Toute
nouvelle donnée doit répondre à : « quelle question d'analyse sectorielle cela permet-elle de
poser ? »

## Rapprochement Wikidata ↔ Sirene (Phase 1)

- Source : API Recherche d'Entreprises (`recherche-entreprises.api.gouv.fr`, licence ouverte), requêtes sur le nom, unités légales actives uniquement.
- Règle de décision (`scripts/lib/sirene.mjs`) : nom normalisé identique (accents, ponctuation et formes juridiques ignorés). Siège à ≤ 25 km des coordonnées Wikidata → confiance 1 ; siège distant ou coordonnées absentes → confiance 0,8 ; homonymes départagés par la proximité, sinon `ambigu`.
- Un nom seulement contenu dans l'autre (« Airbus » / « Airbus Defence and Space ») est classé `probable` et **jamais retenu** : il reste dans `journal-match.json` pour validation humaine.
- Sorties commitées et régénérables : `data/sample/referentiel.json` (SIREN, NAF, tranche d'effectif, siège, méthode, confiance, URL source) et `data/sample/journal-match.json` (statistiques + non-matchés avec candidats).
- Décision : `NEXT_PUBLIC_IGN_KEY` sert d'interrupteur du fond IGN ; les services « essentiels » de data.geopf.fr (style `PLAN.IGN/standard.json`) ne demandent pas de clé dans l'URL.

### Itération 2 du rapprochement

- Recherche élargie à 25 résultats, puis seconde passe restreinte aux grandes entreprises et ETI (`categorie_entreprise=GE,ETI`) quand la première ne conclut pas : les homonymes de PME noient sinon les grands groupes. Un match obtenu ainsi a la confiance 0,9 et la méthode `…+ge-eti`.
- Un mot initial générique (« Société », « Compagnie », « Automobiles »…) est ignoré côté Sirene : « Société Air France » ↔ « Air France ».
- `journal-match.json` liste les matchs **à relire** (`aVerifier` : siège distant ou inconnu, effectif Sirene incohérent avec Wikidata), les SIREN attribués à plusieurs entités (`doublonsSiren`) et, pour chaque cas ambigu, tous les candidats exacts avec catégorie, tranche d'effectif, nature juridique et date de création.
- **Validations manuelles** : `data/sample/validations-manuelles.json`, décision humaine prioritaire sur l'automatique, hydratée par SIREN auprès de l'API :
  ```json
  [{ "id": "Q…", "siren": "380129866", "motif": "France Télécom = Orange SA" }]
  ```

### Itération 3 du rapprochement (retours sur données réelles)

Premier passage réel : 55/95 (57,9 %) avec des faux positifs (« Groupe PSA » ↔ entreprise agricole via le sigle ; « Airbus Group » en NAF 94.20Z) et des homonymes résolus à tort ou non résolus (Vinci, AXA, Renault, Accor…).

- **Le sigle n'est plus un nom** ; « SCI » n'est plus une forme juridique ignorée ; les NAF d'association, de location immobilière ou de SCI (94, 96–99, 68) sont écartés pour une entreprise de plus de 1 000 salariés.
- **Échelle de départage des homonymes**, appliquée dans l'ordre, chaque indice ne comptant que s'il réduit la liste sans la vider : nom strict (« Cegid » ≠ « Cegid Group »), siège ≤ 25 km, catégorie GE/ETI, NAF de holding (70.10Z, 64.20Z). Un candidat unique obtenu ainsi a la confiance 0,8 à 0,9 et l'alerte `homonymes-arbitres`. Sans conclusion : `ambigu`.
- **Une PME au siège lointain n'est jamais un match** (statut `probable`), même au nom identique.
- Alertes : `effectif-sirene-faible` ignoré pour les GE/ETI et les holdings (un holding déclare peu de salariés).
- `validations-manuelles.json` accepte `nom` (nom Wikidata exact) en plus de `id` ; le journal liste chaque validation avec le nom Sirene retrouvé (`validations`) pour contrôle visuel. Les propositions livrées sont **à vérifier** avant commit.

### Itération 4 du rapprochement (80/95, 84,2 % au passage v3)

Relecture du journal réel : trois faux matchs résiduels (« Gap » ↔ concessionnaire de Gap, « Ampère » ↔ ETI à 443 km, « Hermès » ↔ unité de commerce de détail de 1-2 salariés) et deux sources de bruit (entités étrangères, libellés manquants).

- **Distance maximale de 300 km** entre le siège Sirene et les coordonnées Wikidata : au-delà, `probable` (jamais accepté), même pour une GE (Gap Inc., Amadeus IT Group).
- **Siège inconnu** : accepté seulement avec un signe de grande entreprise (GE/ETI ou NAF holding).
- **La passe GE/ETI ne peut conclure que par la proximité** du siège.
- `aVerifier` et `referentiel.json` portent `distanceKm` / `distanceSiegeKm` pour juger d'un coup d'œil.
- `validations-manuelles.json` accepte `{ "nom": "…", "horsPerimetre": true, "motif": "…" }` : l'entité sort des non-matchés et `tauxMatchPerimetre` est calculé hors ces entités.

### Itération 5 du rapprochement (73/95, 76,8 % ; 80,2 % hors périmètre)

- La relecture confirme que la baisse du taux vient d'un tri plus strict : les 10 matchs « à relire » restants (Thales, Vinci, AXA, Accor, Orange, Sodexo, Ipsen, Pluxee, Talan, Fiducial) sont tous cohérents.
- Les cas qui restent sont des décisions humaines : homonymes étrangers (Gap Inc.), groupes dont la tête est hors de France (Amadeus), marques (Sofitel, Quiksilver), libellés manquants. Ils sont déclarés `horsPerimetre` dans `validations-manuelles.json`.
- À rechercher à la main sur l'annuaire des entreprises : SNCF Mobilités (SNCF Voyageurs), Airbus Group, Groupe Raja, L'Occitane, Espace Aubade, Ampère, Saint Frères, Unimétal, Alcatel.

## Schéma v1 : énoncés, fiches, contrôle

Voir [SCHEMA.md](SCHEMA.md). Ordre d'exécution : `data:migrer` → `data:capital` → `data:fiches` → `data:gleif` → `data:controle`, puis `data:approvisionnement` avec un tableur de curation.
