#!/usr/bin/env node
/**
 * Fiches d'identité (dates, nature juridique, catégorie, finances publiées, établissements), événements de fiche
 * et dirigeants personnes morales, pour chaque entreprise rapprochée par SIREN (referentiel.json).
 *
 * Écrit  data/sample/fiches.json · data/sample/evenements/sirene.json · data/sample/enonces/sirene.json
 * Usage  npm run data:fiches [-- --limit 10]      Env : SIRENE_API_BASE, SIRENE_PAUSE_MS
 */
import { join } from "node:path";
import { ecrireJson, lireJson } from "./lib/enonces.mjs";
import { evenementsDepuisSirene, ficheDepuisSirene, gouvernanceDepuisSirene } from "./lib/fiche-sirene.mjs";
import { API_PAR_DEFAUT, rechercherParSiren } from "./lib/sirene.mjs";
import { validerEnonce, validerEvenement } from "../src/lib/schema.mjs";

const DIR = process.env.SR_DATA_DIR ?? join(import.meta.dirname, "..", "data", "sample");
const base = process.env.SIRENE_API_BASE ?? API_PAR_DEFAUT;
const pause = Number(process.env.SIRENE_PAUSE_MS ?? 200);
const i = process.argv.indexOf("--limit");
const limite = i > -1 ? Number(process.argv[i + 1]) : Infinity;

const entreprises = lireJson(join(DIR, "entreprises.json"), []);
const referentiel = lireJson(join(DIR, "referentiel.json"), []).slice(0, limite);
const parId = new Map(entreprises.map((e) => [e.id, e]));
const idParSiren = new Map(lireJson(join(DIR, "referentiel.json"), []).map((r) => [r.siren, r.id]));
const dateISO = new Date().toISOString().slice(0, 10);
const fiches = [], evenements = [], enonces = [], echecs = [];

for (const [n, r] of referentiel.entries()) {
  const e = parId.get(r.id);
  if (!e) continue;
  try {
    const c = await rechercherParSiren(r.siren, { base });
    if (!c) throw new Error("SIREN introuvable");
    fiches.push(ficheDepuisSirene(e, c, dateISO));
    evenements.push(...evenementsDepuisSirene(e, c, dateISO));
    enonces.push(...gouvernanceDepuisSirene(e, c, dateISO, idParSiren));
  } catch (err) {
    echecs.push({ id: r.id, nom: e.nom, siren: r.siren, erreur: err.message });
  }
  process.stdout.write(`\r[${n + 1}/${referentiel.length}] ${e.nom.slice(0, 40).padEnd(40)}`);
  await new Promise((res) => setTimeout(res, pause));
}
const erreurs = [...enonces.flatMap((x) => validerEnonce(x).map((m) => `${x.id} : ${m}`)), ...evenements.flatMap((x) => validerEvenement(x).map((m) => `${x.id} : ${m}`))];
if (erreurs.length) { console.error(erreurs.slice(0, 20).join("\n")); process.exit(1); }
ecrireJson(join(DIR, "fiches.json"), fiches.sort((a, b) => a.id.localeCompare(b.id)));
ecrireJson(join(DIR, "evenements", "sirene.json"), evenements.sort((a, b) => a.id.localeCompare(b.id)));
ecrireJson(join(DIR, "enonces", "sirene.json"), enonces.sort((a, b) => a.id.localeCompare(b.id)));
console.log(`\n${fiches.length} fiches · ${evenements.length} événements · ${enonces.length} relations de gouvernance (personnes morales) · échecs : ${echecs.length}`);
if (echecs.length) console.log(echecs.slice(0, 10));
