#!/usr/bin/env node
/**
 * Jointure Wikidata ↔ Sirene par SIREN (Phase 1).
 *
 * Lit    data/sample/entreprises.json
 *        data/sample/validations-manuelles.json (optionnel) : [{ "id"|"nom": …, "siren": "9 chiffres", "motif": "…" }]
 * Écrit  data/sample/referentiel.json     — matchs acceptés (automatiques puis validations manuelles)
 *        data/sample/journal-match.json   — statistiques, matchs à relire, doublons, non-retenus avec candidats détaillés
 *
 * Usage : npm run data:match [-- --limit 10]
 * Env   : SIRENE_API_BASE (défaut https://recherche-entreprises.api.gouv.fr)
 *         SIRENE_PAUSE_MS  (défaut 200 ms entre requêtes ; l'API tolère ~7 req/s)
 *         SR_DATA_DIR      (défaut data/sample ; utile pour les tests)
 *
 * Une validation peut aussi déclarer une entité hors périmètre : { "nom": "…", "horsPerimetre": true, "motif": "…" }.
 * Aucun match n'est inventé : sans nom identique (et départage fiable), le cas est journalisé.
 * Deuxième passe : si la recherche libre ne conclut pas, on relance restreinte aux GE/ETI
 * (les homonymes de PME noient sinon les grands groupes).
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  API_PAR_DEFAUT, alertes, evaluerCandidats, meilleurVerdict, rechercher, rechercherParSiren, versReferentiel
} from "./lib/sirene.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const DIR = process.env.SR_DATA_DIR ?? join(ROOT, "data", "sample");
const base = process.env.SIRENE_API_BASE ?? API_PAR_DEFAUT;
const pause = Number(process.env.SIRENE_PAUSE_MS ?? 200);
const iLimit = process.argv.indexOf("--limit");
const limite = iLimit > -1 ? Number(process.argv[iLimit + 1]) : Infinity;
const attendre = (ms) => new Promise((r) => setTimeout(r, ms));

const entreprises = JSON.parse(readFileSync(join(DIR, "entreprises.json"), "utf-8")).slice(0, limite);
const dateISO = new Date().toISOString().slice(0, 10);
const parId = new Map();
const nonMatches = new Map();
const aVerifier = [];
const parMethode = {};
let passeFiltreeOk = true;

for (const [i, e] of entreprises.entries()) {
  let verdict;
  try {
    verdict = evaluerCandidats(e, await rechercher(e.nom, { base }));
    if (verdict.statut !== "match" && passeFiltreeOk) {
      await attendre(pause);
      try {
        const v2 = evaluerCandidats(e, await rechercher(e.nom, { base, filtres: { categorie_entreprise: "GE,ETI" } }));
        if (v2.statut === "match" && v2.siege === "proche") { // la passe GE/ETI ne peut conclure que par la proximité
          verdict = { ...v2, methode: `${v2.methode}+ge-eti`, confiance: Math.min(v2.confiance, 0.9) };
        } else {
          const meilleur = meilleurVerdict(verdict, v2);
          verdict = meilleur === v2 ? { ...v2, candidats: v2.candidats } : verdict;
        }
      } catch (err) {
        passeFiltreeOk = false; // filtre refusé par l'API : on continue en recherche libre
        console.warn(`\n⚠ passe GE/ETI désactivée : ${err.message}`);
      }
    }
  } catch (err) {
    verdict = { statut: "erreur", motif: err.message, candidats: [] };
  }
  if (verdict.statut === "match") {
    const rec = { ...versReferentiel(e, verdict, dateISO), alertes: alertes(e, verdict) };
    parId.set(e.id, rec);
    parMethode[verdict.methode] = (parMethode[verdict.methode] ?? 0) + 1;
  } else {
    nonMatches.set(e.id, { id: e.id, nom: e.nom, statut: verdict.statut, motif: verdict.motif, candidats: verdict.candidats });
  }
  process.stdout.write(`\r[${i + 1}/${entreprises.length}] ${e.nom.slice(0, 40).padEnd(40)} → ${verdict.statut}   `);
  await attendre(pause);
}

// Validations manuelles : décision humaine, prioritaire sur l'automatique.
// Entrée : { "id": "Q…" } ou { "nom": "nom exact Wikidata" }, plus "siren" et "motif".
const fichierValidations = join(DIR, "validations-manuelles.json");
const validations = existsSync(fichierValidations) ? JSON.parse(readFileSync(fichierValidations, "utf-8")) : [];
const validationsJournal = [];
const horsPerimetre = [];
let validationsAppliquees = 0;
for (const v of validations) {
  const candidats = entreprises.filter((x) => (v.id ? x.id === v.id : x.nom === v.nom));
  const e = candidats[0];
  if (!e || candidats.length > 1) {
    console.warn(`\n⚠ validation ${v.id ?? v.nom} : ${e ? "plusieurs entreprises de ce nom, utiliser id" : "entreprise introuvable"}`);
    continue;
  }
  if (v.horsPerimetre) { // décision humaine : entité hors du champ Sirene (étrangère, marque, libellé manquant…)
    parId.delete(e.id);
    nonMatches.delete(e.id);
    horsPerimetre.push({ id: e.id, nom: e.nom, motif: v.motif ?? null });
    continue;
  }
  try {
    const c = await rechercherParSiren(v.siren, { base });
    if (!c) throw new Error(`SIREN ${v.siren} introuvable`);
    parId.set(e.id, {
      ...versReferentiel(e, { candidat: c, methode: "validation-manuelle", confiance: 1 }, dateISO),
      alertes: [],
      motifValidation: v.motif ?? null
    });
    nonMatches.delete(e.id);
    parMethode["validation-manuelle"] = (parMethode["validation-manuelle"] ?? 0) + 1;
    validationsAppliquees++;
    validationsJournal.push({ id: e.id, nom: e.nom, siren: c.siren, nomSirene: c.nom_complet, naf: c.activite_principale ?? null, motif: v.motif ?? null });
  } catch (err) {
    console.warn(`\n⚠ validation ${v.id ?? v.nom} : ${err.message}`);
  }
  await attendre(pause);
}

const referentiel = [...parId.values()].sort((a, b) => a.id.localeCompare(b.id));
for (const r of referentiel) {
  if (r.alertes.length) {
    aVerifier.push({ id: r.id, nom: entreprises.find((x) => x.id === r.id)?.nom, siren: r.siren, nomSirene: r.nomSirene, naf: r.naf, tranche: r.trancheEffectifLibelle, distanceKm: r.distanceSiegeKm, alertes: r.alertes });
  }
}
const parSiren = Map.groupBy(referentiel, (r) => r.siren);
const doublonsSiren = [...parSiren].filter(([, l]) => l.length > 1).map(([siren, l]) => ({ siren, ids: l.map((r) => r.id) }));

const liste = [...nonMatches.values()].sort((a, b) => a.id.localeCompare(b.id));
const total = entreprises.length;
const statistiques = {
  total,
  matches: referentiel.length,
  tauxMatch: total ? Math.round((referentiel.length / total) * 1000) / 10 : 0,
  horsPerimetre: horsPerimetre.length,
  tauxMatchPerimetre: total - horsPerimetre.length ? Math.round((referentiel.length / (total - horsPerimetre.length)) * 1000) / 10 : 0,
  parMethode,
  nonRetenus: Object.fromEntries(["probable", "ambigu", "aucun", "erreur"].map((s) => [s, liste.filter((n) => n.statut === s).length])),
  aRelire: aVerifier.length,
  validationsManuelles: validationsAppliquees
};

writeFileSync(join(DIR, "referentiel.json"), JSON.stringify(referentiel, null, 2) + "\n");
writeFileSync(
  join(DIR, "journal-match.json"),
  JSON.stringify({ genereLe: dateISO, source: `${base}/search`, statistiques, validations: validationsJournal, horsPerimetre, aVerifier, doublonsSiren, nonMatches: liste }, null, 2) + "\n"
);
console.log(`\n\n${referentiel.length}/${total} rapprochés (${statistiques.tauxMatch} %)`, statistiques.nonRetenus, `· à relire : ${aVerifier.length}`);
