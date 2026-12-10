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
