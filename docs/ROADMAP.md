# Feuille de route

## Phase 0 — Squelette (fait)

- [x] Next.js + DSFR (react-dsfr), deux vues (analyse / situation room)
- [x] Carte MapLibre + graphe Sigma.js + panneau de couches filtrantes
- [x] Extraction réelle Wikidata → `data/sample/` (entreprises, relations, filières)
- [x] API sous-graphes `/api/graph?filiere=…`
- [x] CI (typecheck + build)

## Phase 1 — Amorçage complet

> Livré en revue (branche `feat/phase1-sirene-ign`) : script `data:match`, SIREN/NAF dans les vues et `/api/graph`, fond IGN avec repli OSM, `.env.example`. Cases cochées après validation humaine et exécution réelle du rapprochement.

- [ ] Requête Wikidata élargie (prédécesseurs `P155`, consortiums, produits `P1056`)
- [ ] Jointure Wikidata ↔ Sirene via l'API Recherche d'Entreprises (SIREN comme clé)
- [ ] Couche établissements Sirene (parquet → Postgres/Neon), clusters viewport sur la carte
- [ ] Déploiement Vercel (front) + Neon (données) ; export sous-graphes statiques en GitHub Actions

## Phase 2 — Filiale pilote

- [ ] Choisir une filière pilote (candidats : hydrogène, électronique de défense, batteries)
- [ ] Scraping sites corporates (worker Python, robots.txt, 5–10 pages/acteur)
- [ ] Extraction LLM structured output (relations fournisseurs/technologies, provenance, confiance)
- [ ] Interface de revue des relations extraites (validation humaine avant promotion)
- [ ] Neo4j Aura : projection du graphe, `/api/graph` bascule sur Cypher

## Phase 3 — Situation room vivante

- [ ] Feed d'événements BODACC (procédures collectives, cessions) en polling
- [ ] Briefing LLM quotidien (nouveaux entrants, évolutions du graphe, alertes de dépendance)
- [ ] Analyse de scénario : simulation de coupure (« que se passe-t-il si ce site ferme ? »)
- [ ] Extraction des composants de viz réutilisables (Sigma thémé DSFR, HUD layer-panel)

## Phase 4 — Ouverture

- [ ] Documentation d'API publique des sous-graphes
- [ ] Publication des briques réutilisables (code.gouv.fr)
- [ ] Dossier de conformité : accessibilité RGAA, mentions, usage bloc-marque si endossement public
