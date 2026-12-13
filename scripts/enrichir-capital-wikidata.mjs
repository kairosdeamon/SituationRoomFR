#!/usr/bin/env node
/**
 * Ajoute aux énoncés de capital (enonces/wikidata.json) la part détenue (P1107) et les dates (P580/P582).
 * Une participation terminée (fin) disparaît de la carte et du globe mais reste dans la fiche.
 * Usage : npm run data:capital     (réseau requis, ~1-2 min ; relancer en cas de timeout Wikidata)
 */
import { join } from "node:path";
import { ecrireJson, lireJson } from "./lib/enonces.mjs";
import { fusionner, interroger } from "./lib/capital-wikidata.mjs";
import { validerEnonce } from "../src/lib/schema.mjs";

const DIR = process.env.SR_DATA_DIR ?? join(import.meta.dirname, "..", "data", "sample");
const chemin = join(DIR, "enonces", "wikidata.json");
const enonces = lireJson(chemin, []);
if (!enonces.length) throw new Error("enonces/wikidata.json absent : lancer d'abord npm run data:migrer");
const parents = [...new Set(enonces.map((e) => e.sujet))];
const lignes = [];
for (let i = 0; i < parents.length; i += 20) { // lots de 20 QIDs, comme fetch-wikidata
  lignes.push(...(await interroger(parents.slice(i, i + 20), { pause: Number(process.env.WD_PAUSE_MS ?? 3000) })));
  process.stdout.write(`\r${Math.min(i + 20, parents.length)}/${parents.length} parents interrogés   `);
}
const { enonces: maj, stats } = fusionner(enonces, lignes);
const erreurs = maj.flatMap((e) => validerEnonce(e).map((m) => `${e.id} : ${m}`));
if (erreurs.length) { console.error(erreurs.slice(0, 20).join("\n")); process.exit(1); }
ecrireJson(chemin, maj);
console.log(`\n${maj.length} énoncés ; avec part : ${stats.avecPart} (dont contrôle > 50 % : ${stats.controle}) ; avec début : ${stats.avecDebut} ; terminés : ${stats.terminees}`);
