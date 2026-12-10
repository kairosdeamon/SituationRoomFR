#!/usr/bin/env node
/**
 * Extraction d'un jeu de données d'amorçage depuis Wikidata (SPARQL).
 *
 * Produit :
 *   data/sample/entreprises.json — entreprises industrielles françaises
 *   data/sample/filieres.json    — nomenclature de filières
 *   data/sample/relations.json   — relations filiale/propriétaire issues de Wikidata
 *
 * Usage : npm run data:fetch
 *
 * Stratégie en 3 requêtes (l'endpoint Wikidata timeout sur les jointures larges,
 * on borne d'abord les candidats par effectif puis on détaille par lots) :
 *   1. candidats : entités françaises avec P1128 (effectif) >= 5 000
 *   2. détails par lots de QIDs : secteur (P452), CA (P2139), coordonnées (P625/P159),
 *      filtre P31/P279* Q4830453 (entreprise)
 *   3. relations par lots de QIDs : filiales (P355) et propriétaires (P127)
 *
 * NB : c'est la brique « amorçage » du pipeline décrit dans docs/DATA.md.
 */

import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = join(ROOT, "data", "sample");

const ENDPOINT = "https://query.wikidata.org/sparql";
const USER_AGENT = "SituationRoomFR/0.1 (https://github.com/kairosdeamon/SituationRoomFR)";
const LABEL_SERVICE = `SERVICE wikibase:label { bd:serviceParam wikibase:language "fr,en". }`;
const TAILLE_LOT = 20;

async function sparql(query, { silencieux = false, reessais = 0 } = {}) {
  const url = `${ENDPOINT}?query=${encodeURIComponent(query)}&format=json`;
  for (let essai = 0; essai <= reessais; essai++) {
    const res = await fetch(url, {
      headers: { "User-Agent": USER_AGENT, Accept: "application/sparql-results+json" }
    });
    if (res.ok) return (await res.json()).results.bindings;
    const t = await res.text();
    if (essai === reessais) {
      if (silencieux) return [];
      throw new Error(`SPARQL ${res.status}: ${t.slice(0, 300)}`);
    }
    await new Promise((r) => setTimeout(r, 3000));
  }
  return [];
}

const num = (b) => (b ? Number(b.value) : null);
const qid = (uri) => uri?.split("/").pop();
const parLots = (arr, n) => Array.from({ length: Math.ceil(arr.length / n) }, (_, i) => arr.slice(i * n, (i + 1) * n));

const FILIERES = [
  { id: "aeronautique", nom: "Aéronautique & spatial", couleur: "#000091", mots: ["aéronaut", "aeronaut", "spatial", "avion", "aéronef", "aviation"] },
  { id: "automobile", nom: "Automobile & mobilité", couleur: "#E1000F", mots: ["automobile", "véhicule", "vehicule", "camion", "moteur", "pneu"] },
  { id: "energie", nom: "Énergie & nucléaire", couleur: "#FFCA00", mots: ["énergie", "energie", "électri", "electri", "nuclé", "nucle", "gaz", "pétrole", "petrole"] },
  { id: "defense", nom: "Défense & sécurité", couleur: "#18753C", mots: ["défense", "defense", "armement", "militaire", "armée", "armee"] },
  { id: "chimie", nom: "Chimie & matériaux", couleur: "#6E445A", mots: ["chimie", "chimique", "plastique", "verre", "ciment", "matéria", "materia"] },
  { id: "metallurgie", nom: "Métallurgie & acier", couleur: "#3A3A3A", mots: ["acier", "métal", "metal", "métallurg", "metallurg", "fonderie", "mine"] },
  { id: "ferroviaire", nom: "Ferroviaire", couleur: "#0063CB", mots: ["ferrovia", "train", "rail"] },
  { id: "agro", nom: "Agroalimentaire", couleur: "#C8AA39", mots: ["agroaliment", "aliment", "lait", "sucre", "boisson"] }
];

function filiereDe(secteur) {
  const s = (secteur || "").toLowerCase();
  for (const f of FILIERES) {
    if (f.mots.some((m) => s.includes(m))) return f.id;
  }
  return "autre";
}

async function main() {
  console.log("> Étape 1/3 : candidats (entreprises françaises, effectif >= 5 000)…");
  const candidats = await sparql(`
SELECT ?c (MAX(?emp) AS ?m) WHERE {
  ?c wdt:P1128 ?emp .
  FILTER(?emp >= 5000)
  ?c wdt:P17 wd:Q142 .
}
GROUP BY ?c
LIMIT 400
`);
  const qids = candidats.map((r) => qid(r.c.value));
  console.log(`  ${qids.length} candidats.`);

  console.log("> Étape 2/3 : détails par lots (secteur, CA, coordonnées, type entreprise)…");
  const detailRows = [];
  const coords = new Map();
  for (const [i, lot] of parLots(qids, TAILLE_LOT).entries()) {
    const values = lot.map((id) => `wd:${id}`).join(" ");
    const lignes = await sparql(
      `
SELECT ?c ?cLabel ?indLabel (MAX(?emp) AS ?employes) (MAX(?rev) AS ?ca)
WHERE {
  VALUES ?c { ${values} }
  ?c wdt:P31/wdt:P279* wd:Q4830453 .
  OPTIONAL { ?c wdt:P1128 ?emp . }
  OPTIONAL { ?c wdt:P452 ?ind . }
  OPTIONAL { ?c wdt:P2139 ?rev . }
  ${LABEL_SERVICE}
}
GROUP BY ?c ?cLabel ?indLabel
`,
      { silencieux: false, reessais: 2 }
    );
    if (lignes.length === 0) console.log(`  ⚠ lot ${i + 1} vide après échec/timeout, ignoré`);
    detailRows.push(...lignes);

    const coordRows = await sparql(
      `
SELECT ?c ?coord WHERE {
  VALUES ?c { ${values} }
  { ?c wdt:P625 ?coord . } UNION { ?c wdt:P159/wdt:P625 ?coord . }
}
`,
      { silencieux: true, reessais: 2 }
    );
    for (const cr of coordRows) {
      const cid = qid(cr.c.value);
      if (cid && !coords.has(cid)) coords.set(cid, cr.coord.value);
    }
    if ((i + 1) % 5 === 0) console.log(`  lot ${i + 1}/${Math.ceil(qids.length / TAILLE_LOT)}…`);
  }

  const parseWktPoint = (wkt) => {
    const m = /Point\(([-0-9.]+) ([-0-9.]+)\)/.exec(wkt ?? "");
    return m ? [Number(m[2]), Number(m[1])] : [null, null];
  };

  const entreprises = detailRows
    .map((r) => {
      const id = qid(r.c.value);
      const [lat, lon] = parseWktPoint(coords.get(id));
      return {
        id,
        nom: r.cLabel?.value ?? id,
        secteur: r.indLabel?.value ?? "Non renseigné",
        filiere: filiereDe(r.indLabel?.value),
        employes: num(r.employes),
        chiffreAffaires: num(r.ca),
        latitude: lat,
        longitude: lon,
        wikidata: r.c.value
      };
    })
    .filter((e, i, arr) => arr.findIndex((x) => x.id === e.id) === i);

  const idsSet = new Set(entreprises.map((e) => e.id));
  console.log(`> Étape 3/3 : relations (P355 filiales, P127 propriétaires)…`);

  const relations = [];
  for (const lot of parLots(entreprises.map((e) => e.id), TAILLE_LOT)) {
    const values = lot.map((id) => `wd:${id}`).join(" ");
    const lignes = await sparql(
      `
SELECT ?p ?s ?sLabel ?prop WHERE {
  VALUES ?p { ${values} }
  {
    ?p wdt:P355 ?s .
    BIND("filiale" AS ?prop)
  }
  UNION
  {
    ?s wdt:P127 ?p .
    BIND("propriétaire" AS ?prop)
  }
  ${LABEL_SERVICE}
}
LIMIT 800
`,
      { silencieux: true }
    );
    for (const r of lignes) {
      const rel = {
        source: qid(r.p.value),
        cible: qid(r.s.value),
        cibleNom: r.sLabel?.value ?? qid(r.s.value),
        type: r.prop.value,
        confiance: 1,
        interne: idsSet.has(qid(r.s.value)),
        sourceWikidata: r.p.value,
        cibleWikidata: r.s.value
      };
      if (!relations.some((x) => x.source === rel.source && x.cible === rel.cible && x.type === rel.type)) {
        relations.push(rel);
      }
    }
  }

  const filieres = [
    ...FILIERES.map((f) => ({ id: f.id, nom: f.nom, couleur: f.couleur })),
    { id: "autre", nom: "Autre industrie", couleur: "#666666" }
  ];

  mkdirSync(OUT, { recursive: true });
  writeFileSync(join(OUT, "entreprises.json"), JSON.stringify(entreprises, null, 2));
  writeFileSync(join(OUT, "filieres.json"), JSON.stringify(filieres, null, 2));
  const relationsFinales = [
    ...relations.filter((r) => r.interne),
    ...relations.filter((r) => !r.interne)
  ].slice(0, 400);
  writeFileSync(join(OUT, "relations.json"), JSON.stringify(relationsFinales, null, 2));

  const internes = relations.filter((r) => r.interne).length;
  console.log(
    `> Écrit : ${entreprises.length} entreprises, ${relationsFinales.length} relations (${internes} internes au jeu de données) → data/sample/`
  );
}

main().catch((err) => {
  console.error("Échec de l'extraction :", err.message);
  process.exit(1);
});
