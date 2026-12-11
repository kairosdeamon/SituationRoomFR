#!/usr/bin/env node
/**
 * Jointure Wikidata ↔ Sirene par SIREN (Phase 1).
 *
 * Lit    data/sample/entreprises.json
 * Écrit  data/sample/referentiel.json     — matchs acceptés (nom exact, confiance ≥ 0,8)
 *        data/sample/journal-match.json   — statistiques + tout ce qui n'est pas accepté
 *
 * Usage : npm run data:match [-- --limit 10]
 * Env   : SIRENE_API_BASE (défaut https://recherche-entreprises.api.gouv.fr)
 *         SIRENE_PAUSE_MS  (défaut 200 ms entre requêtes ; l'API tolère ~7 req/s)
 *         SR_DATA_DIR      (défaut data/sample ; utile pour les tests)
 *
 * Aucun match n'est inventé : les cas ambigus ou partiels sont journalisés, pas retenus.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { API_PAR_DEFAUT, evaluerCandidats, rechercher, versReferentiel } from "./lib/sirene.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const DIR = process.env.SR_DATA_DIR ?? join(ROOT, "data", "sample");
const base = process.env.SIRENE_API_BASE ?? API_PAR_DEFAUT;
const pause = Number(process.env.SIRENE_PAUSE_MS ?? 200);
const iLimit = process.argv.indexOf("--limit");
const limite = iLimit > -1 ? Number(process.argv[iLimit + 1]) : Infinity;

const entreprises = JSON.parse(readFileSync(join(DIR, "entreprises.json"), "utf-8")).slice(0, limite);
const dateISO = new Date().toISOString().slice(0, 10);
const referentiel = [];
const nonMatches = [];
const parMethode = {};

for (const [i, e] of entreprises.entries()) {
  let evaluation;
  try {
    evaluation = evaluerCandidats(e, await rechercher(e.nom, { base }));
  } catch (err) {
    evaluation = { statut: "erreur", motif: err.message, candidats: [] };
  }
  if (evaluation.statut === "match") {
    referentiel.push(versReferentiel(e, evaluation, dateISO));
    parMethode[evaluation.methode] = (parMethode[evaluation.methode] ?? 0) + 1;
  } else {
    nonMatches.push({ id: e.id, nom: e.nom, statut: evaluation.statut, motif: evaluation.motif, candidats: evaluation.candidats });
  }
  process.stdout.write(`\r[${i + 1}/${entreprises.length}] ${e.nom.slice(0, 40).padEnd(40)} → ${evaluation.statut}   `);
  await new Promise((r) => setTimeout(r, pause));
}

referentiel.sort((a, b) => a.id.localeCompare(b.id));
nonMatches.sort((a, b) => a.id.localeCompare(b.id));
const total = entreprises.length;
const statuts = Object.fromEntries(
  ["probable", "ambigu", "aucun", "erreur"].map((s) => [s, nonMatches.filter((n) => n.statut === s).length])
);
const statistiques = {
  total,
  matches: referentiel.length,
  tauxMatch: total ? Math.round((referentiel.length / total) * 1000) / 10 : 0,
  parMethode,
  nonRetenus: statuts
};

writeFileSync(join(DIR, "referentiel.json"), JSON.stringify(referentiel, null, 2) + "\n");
writeFileSync(
  join(DIR, "journal-match.json"),
  JSON.stringify({ genereLe: dateISO, source: `${base}/search`, statistiques, nonMatches }, null, 2) + "\n"
);
console.log(`\n\n${referentiel.length}/${total} rapprochés (${statistiques.tauxMatch} %)`, statistiques.nonRetenus);
