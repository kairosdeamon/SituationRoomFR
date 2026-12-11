# Brief de passation — Situation Room France

> Document destiné à un agent IA (ou humain) prenant la main sur ce dépôt.
> Lis-le en entier avant d'écrire la moindre ligne de code. Il contient l'état exact
> du projet, les décisions déjà prises (à ne pas contester sans raison), les pièges
> rencontrés et le résultat attendu de ta manche.

---

## 1. Le projet en une phrase

**Construire un graphe de connaissances des filières industrielles françaises
(entreprises, relations, technologies, fournisseurs) à partir de données ouvertes,
exploré via deux interfaces : une « vue analyse » sobre en charte DSFR et une
« situation room » plein écran type console.**

Deux vues, un seul graphe. La vue analyse est la contribution « culture des outils
publics » (propre, accessible, réutilisable par une administration) ; la situation
room est le facteur d'attention pour réunions et communication. Aucune nouvelle
feature ne doit créer un écart entre les deux : mêmes données, même API.

### Ce que le projet N'EST PAS

- Ce n'est **pas un site officiel de l'État**. Le bloc-marque « République
  Française » est réglementé : ne pas l'ajouter tant qu'il n'y a pas d'endossement
  public. Header DSFR avec identité propre uniquement.
- Ce n'est **pas un agrégateur fourre-tout** (le reproche fait aux outils publics
  existants et à certains dashboards OSINT). Règle de conception : **une vue par
  question stratégique**. Toute donnée nouvelle doit répondre à « quelle question
  d'analyse sectorielle cela permet-elle de poser ? ».
- Ce n'est **pas un scraper sans cadre** : pas de scraping de sources sensibles
  (CCTV, réseaux sociaux), respect de robots.txt, licences des données affichées.

## 2. Dépôt et conventions

- Dépôt : `https://github.com/kairosdeamon/SituationRoomFR` (public, branche `main`).
- Licence code : MIT (`LICENSE`). Données extraites : Wikidata (CC0), Sirene/INPI
  (licence ouverte) — toute réutilisation doit citer la source.
- Commits : messages en français, préfixe optionnel du domaine
  (`data:` / `ui:` / `ci:` / `docs:`). Un commit = une unité cohérente. **La CI doit
  être verte avant chaque push** (GitHub Actions : `npm ci` + `npm run typecheck` +
  `npm run build`, workflow `.github/workflows/ci.yml`).
- Branche de travail : travaille directement sur des branches courtes
  (`feat/…`, `fix/…`, `data/…`) + PR vers `main`, ou sur `main` pour les changements
  triviaux (docs, CI). Ne jamais forcer `main`.
- Aucun secret dans le dépôt. Les clés API (IGN, INSEE, LLM) vont dans des variables
  d'environnement, avec un `.env.example` documenté.

## 3. État exact du code (à la date de passation)

### Stack et versions (figées par `package.json`, ne pas monter sans raison)

| Brique | Version | Rôle |
|---|---|---|
| Next.js | 16.5.1 (App Router, Turbopack) | front + API routes |
| @codegouvfr/react-dsfr | 1.36.2 | design system de l'État |
| maplibre-gl | ^6.22.0 | carte WebGL |
| sigma + graphology | ^4.0.6 / ^0.26.0 | graphe interactif |
| React | 19.3.1 | — |
| sass | devDep **requis** | react-dsfr importe du SCSS à la compilation |

Node 22. CI : ubuntu-latest + Node 22.

### Arborescence

```
data/sample/            # jeu de données d'amorçage (commité, réel — voir §4)
├── entreprises.json    #   95 entreprises industrielles françaises
├── relations.json      #   400 relations (filiales/propriétaires Wikidata)
└── filieres.json       #   9 filières (8 + « autre ») avec couleurs DSFR

scripts/fetch-wikidata.mjs   # extraction SPARQL réelle → data/sample/ (npm run data:fetch)

src/lib/types.ts        # types partagés : Entreprise, Relation, Filiere, formatCA/formatEffectif
src/lib/data.ts         # chargement des JSON de data/sample (sera remplacé par l'API DB)

src/app/layout.tsx      # intégration react-dsfr App Router (DsfrHeadBase/DsfrProviderBase)
src/app/link.tsx        # getLink() — pont react-dsfr ↔ next/link
src/app/page.tsx        # page analyse (server component) → AccueilClient
src/app/AccueilClient.tsx
src/app/situation/{page,SituationClient}.tsx
src/app/api/graph/route.ts   # GET /api/graph?filiere=… → sous-graphe JSON
src/app/globals.css     # styles custom minimaux (dont .situation-room)

src/components/
├── DsfrProvider.tsx    # wrapper client de DsfrProviderBase (passe getLink + next/link)
├── AppChrome.tsx       # AppHeader / AppFooter (DSFR)
├── MapView.tsx         # carte MapLibre (fonds OSM raster pour l'instant), cercles par filière,
│                       # tailles ∝ √effectif, popups avec lien Wikidata
├── GraphView.tsx       # graphe Sigma (projection équirectangulaire des sièges, gris = filiales externes)
├── LayerPanel.tsx      # couches activables par filière (2 habillages : DSFR / HUD sombre)
└── Briefing.tsx        # briefing statistique statique (placeholder du LLM de briefing)

docs/ARCHITECTURE.md    # cible infra (Neon+pgvector / Neo4j / extraction LLM)
docs/DATA.md            # sources, limites de qualité, cadre légal, protocole d'extraction LLM
docs/ROADMAP.md         # 4 phases ; la Phase 0 (squelette) est FAITE
```

### Schemas de données (source de vérité : `src/lib/types.ts`)

```ts
type Entreprise = {
  id: string;                  // QID Wikidata, ex. "Q835293"
  nom: string;
  secteur: string;             // libellé Wikidata de P452, ex. "construction aéronautique"
  filiere: string;             // id de Filiere, déduit par mots-clés du secteur
  employes: number | null;     // P1128 (snapshot à date variable — ordre de grandeur, pas de précision factice)
  chiffreAffaires: number | null;  // P2139 en euros
  latitude: number | null;     // P625 ou P159/P625 (siège)
  longitude: number | null;
  wikidata: string;            // URI
};

type Relation = {
  source: string;              // QID parent
  cible: string;               // QID enfant (peut être hors jeu de données)
  cibleNom: string;
  type: "filiale" | "propriétaire";
  confiance: number;           // 1 = Wikidata structuré ; < 1 = extraction LLM (à venir)
  interne: boolean;            // true si les deux bouts sont dans entreprises.json
  sourceWikidata: string;
  cibleWikidata: string;
};
```

Relations stockées : **internes d'abord** (17), puis filiales externes triées par
importance jusqu'à 400. `cibleNom` permet d'afficher les nœuds hors jeu.

### Pièges déjà rencontrés — ne les re-découvre pas

1. **Wikidata Query Service** : les jointures larges (`P31/P279*` sur tout un pays)
   timeout (500 `TimeoutException`). Stratégie imposée : (a) requête bornante
   (candidats par `P1128 >= 5000` + `P17 France`), (b) requêtes par **lots de QIDs
   via `VALUES`** (20 par lot, `reessais: 2`, backoff 3 s). Toute nouvelle requête
   SPARQL doit suivre ce pattern.
2. **Blazegraph** plante (500) sur `OPTIONAL { ?c wdt:P625 ?co . BIND(geof:…) }`.
   Les coordonnées se récupèrent dans une **requête séparée sans agrégat**, et
   reviennent au format **WKT** : `Point(lon lat)` → parser
   `/Point\(([-0-9.]+) ([-0-9.]+)\)/` (attention, lon d'abord).
3. **react-dsfr 1.36.2** : pas de champ `exports` dans son package.json ; les
   sous-chemins réels sont `@codegouvfr/react-dsfr/next-app-router` (pas
   `next-appdir` ni `ssr`), `.../next-app-router/DsfrHead`, `.../next-app-router/server-only-index`
   et `@codegouvfr/react-dsfr/link` (`RegisteredLinkProps`).
   - L'API est celle de `DsfrHeadBase` / `DsfrProviderBase` avec prop `Link`
     (voir `src/app/layout.tsx` et `src/components/DsfrProvider.tsx`).
   - Les assets DSFR sont **bundlés** via imports SCSS — il ne faut **aucun** script
     `copy-dsfr-to-public` / `copy-static-assets` (le bin fourni exige un
     `index.html`, casse `npm ci` sur CI). Ça a déjà coûté un run CI rouge : ne
     réintroduis pas de postinstall.
   - `Footer` exige `accessibility` ("non compliant" | "partially compliant" |
     "fully compliant") et utilise `contentDescription`, `bottomItems`,
     `termsLinkProps` (pas `content` ni `bottomLinks`).
4. **maplibre-gl 6** : pas d'export par défaut (`import * as maplibregl from "maplibre-gl"`),
   pas de `ExpressionSpecification` exporté → caster les expressions data-driven
   via `as unknown as maplibregl.AddLayerObject` (voir `MapView.tsx`). Les handlers
   de clic sur layer prennent `maplibregl.MapLayerMouseEvent` (a `features`).
5. **Sigma 4** : options passées sous `{ settings: Partial<Settings> }` (pas à plat),
   et pas de `defaultEdgeType` dans Settings v4.
6. **Next 16 + `dynamic(..., { ssr: false })`** : uniquement depuis un composant
   client (c'est le rôle des `*Client.tsx`). Les composants serveur lisent les JSON
   via `src/lib/data.ts` et passent les props.

### Vérification locale (obligatoire avant tout push)

```bash
npm install
npm run typecheck   # tsc --noEmit, strict
npm run build       # doit produire /, /situation, /api/graph, /_not-found
npm run dev         # smoke test manuel des deux vues
npm run data:fetch  # régénère data/sample (réseau requis, ~1-2 min, peut échouer sur timeout Wikidata → relancer)
```

Résultat attendu : `/` et `/situation` en 200, CSS DSFR servi depuis
`/_next/static/chunks/*.css` (≈800 Ko, contient « Marianne »), `/api/graph` renvoie
95 entreprises / 400 relations, `/api/graph?filiere=aeronautique` renvoie un
sous-graphe filtré.

## 4. Vision produit et architecture cible

```
Wikidata (SPARQL) ─┐
Sirene / INPI ─────┼─→ pipeline ingestion (Python) ─→ Postgres (Neon) + pgvector
Sites web (scraping)│                                  │
BODACC / presse ───┘        extraction LLM (relations fournisseurs/technologies)
                                    │
                             Neo4j (projection régénérable du KG)
                                    │
                    API sous-graphes JSON (Next.js route handlers)
                                    │
                ┌───────────────────┴──────────────────┐
         Vue analyse (DSFR)                      Situation room (HUD)
```

- **Postgres/Neon = source de vérité** (référentiel Sirene ~36 M d'établissements,
  vecteurs pgvector des contenus). **Neo4j = projection régénérable**, jamais
  source de vérité dupliquée : traversées multi-niveaux (fournisseurs communs,
  chemins matière première → produit, analyse de coupure) en Cypher.
- **Chaque relation porte sa provenance** (URL + extrait) et un **score de
  confiance**. Une arête sans provenance n'entre pas dans le graphe public.
- **Entity resolution** = le goulot principal. Clé de jointure visée : **SIREN**
  (via API Recherche d'Entreprises pour matcher Wikidata ↔ Sirene). Entités non
  résolues = « candidates » marquées `résolution: manuelle`.
- Le grain « technologie/fournisseur » n'existe presque pas dans Wikidata (cf.
  FabKG, arXiv:2206.10318) : il vient de l'extraction LLM sur sites corporates,
  rapports annuels, presse. Protocole détaillé dans `docs/DATA.md` § « Le pas vers
  le grain technologique » : schéma JSON fixé, provenance obligatoire, revue
  humaine échantillonnée avant promotion.

## 5. Mission de cette manche — Phase 1 : « Amorçage complet »

Résultat attendu (critères d'acceptation explicites) :

1. **Jointure Wikidata ↔ Sirene par SIREN**
   - Pour chaque entreprise de `data/sample/entreprises.json` : interroger l'API
     Recherche d'Entreprises (`https://recherche-entreprises.api.gouv.fr`, sans clé
     pour l'essentiel) pour obtenir SIREN, NAF, tranche d'effectif, adresse du siège.
   - Stocker le résultat dans un nouveau fichier `data/sample/referentiel.json`
     (même style que les autres : commité, régénérable). Ajouter `siren` et `naf`
     au type `Entreprise` (optionnels) et afficher le SIREN dans les panneaux
     entreprise (vue analyse et situation room).
   - Taux de match attendu : ~60-90 % (les entités Wikidata sans `P2002`/nom exact
     ne matcheront pas). Journaliser les non-matchés dans
     `data/sample/journal-match.json` — ne pas inventer de matchs.
2. **Fonds de plan IGN**
   - Remplacer OSM raster par les tuiles vecteur de l'IGN Géoplateforme quand une
     clé est fournie (`NEXT_PUBLIC_IGN_KEY` dans `.env.example` + doc). Fallback :
     conserver OSM si la clé est absente (build et preview doivent marcher sans clé).
3. **Déploiement Vercel**
   - Préparer le déploiement (le build Next 16 passe déjà) : vérifier que
     `npm run build` fonctionne sans aucune clé d'environnement, documenter les
     variables dans `.env.example`, et noter l'URL déployée dans le README si
     déployé. Ne pas committer de token.
4. **CI verte** sur chaque push, typecheck strict OK, aucun fichier généré committé
   par erreur (`data/sample/*.json` et `next-env.d.ts` sont les seuls artefacts
   volontairement commités).

**Hors périmètre de cette manche** (ne pas commencer sans nouvelle instruction du
humain) : extraction LLM des fournisseurs/technologies (Phase 2), feed BODACC et
briefing LLM (Phase 3),Neo4j (le JSON statique reste la source de `/api/graph` tant
que la Phase 1 n'est pas validée).

### Definition of done

- [ ] `npm run typecheck && npm run build` verts en local ET en CI
- [ ] Les deux vues affichent SIREN + NAF quand disponibles, sans régression visuelle
- [ ] `/api/graph` expose les nouveaux champs (`siren`, `naf`)
- [ ] `referentiel.json` + `journal-match.json` commités avec statistiques de match
      dans le message de commit ou le PR
- [ ] `.env.example` documenté (IGN, et place réservée INSEE/LLM)
- [ ] README et ROADMAP mis à jour (cases Phase 1 cochées après validation humaine)

## 6. Style de collaboration

- Si une instruction du humain contredit ce document, **l'instruction du humain
  gagne** ; mets à jour ce fichier dans le même commit pour qu'il reste vrai.
- Toute décision structurante (nouvelle dépendance, changement de schéma de
  données, nouvelle source) se documente dans `docs/` au moment du commit.
- Les données affichées restent des **ordres de grandeur** : jamais de précision
  factice, toujours la source cliquable.
- En cas de doute de périmètre : préférer une PR décrite à un gros commit direct.
