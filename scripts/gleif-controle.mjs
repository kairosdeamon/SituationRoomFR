#!/usr/bin/env node
/**
 * Test de faisabilité ET alimentation : entreprises → LEI → parent comptable ultime / exception de déclaration (GLEIF niveau 2).
 *
 * Écrit  data/sample/lei.json · data/sample/enonces/gleif.json · <out>/rapport.md
 * Usage  npm run data:gleif [-- --limit 10] [--out /tmp/gleif]       Env : GLEIF_API_BASE, GLEIF_PAUSE_MS (défaut 1100 : ~60 requêtes/min)
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ecrireJson, lireJson } from "./lib/enonces.mjs";
import { configurer, enonceGleif, resoudreTerminal, resume, synthese, trouverLei } from "./lib/gleif.mjs";
import { validerEnonce } from "../src/lib/schema.mjs";

const DIR = process.env.SR_DATA_DIR ?? join(import.meta.dirname, "..", "data", "sample");
configurer({ base: process.env.GLEIF_API_BASE ?? "https://api.gleif.org/api/v1", pause: Number(process.env.GLEIF_PAUSE_MS ?? 1100) });
const arg = (nom, def) => { const i = process.argv.indexOf(nom); return i > -1 ? process.argv[i + 1] : def; };
const out = arg("--out", join(tmpdir(), "gleif-faisabilite"));
const limite = Number(arg("--limit", Infinity));

const entreprises = lireJson(join(DIR, "entreprises.json"), []).slice(0, limite);
const referentiel = lireJson(join(DIR, "referentiel.json"), []);
const sirens = new Map(referentiel.map((r) => [r.id, r.siren]));
const nomsLegaux = new Map(referentiel.map((r) => [r.id, r.nomSirene]));
const dateISO = new Date().toISOString().slice(0, 10);
const resultats = [];

for (const [i, e] of entreprises.entries()) {
  const siren = sirens.get(e.id) ?? null;
  let res;
  try {
    const t = await trouverLei(e, siren, [nomsLegaux.get(e.id)]);
    if (t.item) {
      const r = resume(t.item);
      res = { ...(await resoudreTerminal(t.item)), lei: r.lei, pays: r.pays, methodeLei: t.methode, conflitIdentite: t.conflit };
    } else res = { categorie: "sans-lei", motif: t.motif };
  } catch (err) {
    res = { categorie: "inconnu", motif: `erreur : ${err.message}` };
  }
  resultats.push({ id: e.id, nom: e.nom, siren, ...res });
  process.stdout.write(`\r[${i + 1}/${entreprises.length}] ${e.nom.slice(0, 38).padEnd(38)} → ${res.categorie}   `);
}

const idParLei = new Map(resultats.filter((r) => r.lei).map((r) => [r.lei, r.id]));
const enonces = resultats.flatMap((r) => {
  const e = r.lei ? enonceGleif({ id: r.id }, r.lei, r, dateISO, idParLei) : null;
  return e ? [e] : [];
});
const erreurs = enonces.flatMap((e) => validerEnonce(e).map((m) => `${e.id} : ${m}`));
if (erreurs.length) { console.error(erreurs.slice(0, 20).join("\n")); process.exit(1); }

const lei = resultats.map((r) => ({
  id: r.id, lei: r.lei ?? null, pays: r.pays ?? null, methodeLei: r.methodeLei ?? null, conflitIdentite: r.conflitIdentite,
  terminal: { categorie: r.categorie, raison: r.raison ?? null, groupeTete: r.groupeTete ?? null, motif: r.motif ?? null }, recupereLe: dateISO
}));
ecrireJson(join(DIR, "lei.json"), lei);
ecrireJson(join(DIR, "enonces", "gleif.json"), enonces);

const s = synthese(resultats);
const etrangers = resultats.filter((r) => r.groupeTete?.pays && r.groupeTete.pays !== "FR");
const conflits = resultats.filter((r) => r.conflitIdentite);
mkdirSync(out, { recursive: true });
const md = [
  `# Faisabilité de la lentille « Contrôle » — ${s.total} entreprises`, "",
  "| Terminal | n | % |", "|---|---:|---:|",
  ...Object.entries(s.groupes).map(([k, v]) => `| ${k} | ${v.n} | ${v.pct} % |`), "",
  "Détail : " + Object.entries(s.parCategorie).map(([k, v]) => `${k} ${v}`).join(" · "), "",
  `LEI retrouvés par SIREN : ${resultats.filter((r) => r.methodeLei === "siren").length} · par nom légal Sirene : ${resultats.filter((r) => r.methodeLei === "nom-legal").length} · par nom Wikidata : ${resultats.filter((r) => r.methodeLei === "nom-exact").length}`, "",
  `## Groupes têtes hors de France (${etrangers.length})`, ...etrangers.map((r) => `- ${r.nom} → ${r.groupeTete.nom} (${r.groupeTete.pays})`), "",
  `## Conflits d'identité SIREN ↔ LEI (${conflits.length})`, ...conflits.map((r) => `- ${r.nom} : SIREN ${r.conflitIdentite.siren} ≠ registeredAs ${r.conflitIdentite.registeredAs}`), ""
].join("\n");
writeFileSync(join(out, "rapport.md"), md);
// un conflit SIREN ↔ LEI est souvent une erreur de rapprochement Sirene : on propose la validation correspondante (à vérifier avant fusion)
const suggestions = conflits
  .map((r) => ({ nom: r.nom, siren: String(r.conflitIdentite.registeredAs).replace(/\D/g, ""), motif: `À vérifier : le LEI GLEIF de « ${r.nom} » est enregistré sous un autre SIREN que le référentiel (${r.conflitIdentite.siren})` }))
  .filter((x) => /^\d{9}$/.test(x.siren));
writeFileSync(join(out, "validations-suggerees.json"), JSON.stringify(suggestions, null, 2) + "\n");
console.log(`\n\n${md}\nRapport : ${join(out, "rapport.md")}`);
