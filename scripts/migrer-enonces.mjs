#!/usr/bin/env node
/**
 * data/sample/relations.json (modèle v0) → data/sample/enonces/wikidata.json (modèle v1 : provenance, confiance, type).
 * Usage : npm run data:migrer       (relations.json reste la source de /api/graph jusqu'à la bascule de l'API)
 */
import { join } from "node:path";
import { ecrireJson, lireJson, relationsVersEnonces } from "./lib/enonces.mjs";
import { validerEnonce } from "../src/lib/schema.mjs";

const DIR = process.env.SR_DATA_DIR ?? join(import.meta.dirname, "..", "data", "sample");
const relations = lireJson(join(DIR, "relations.json"), []);
const enonces = relationsVersEnonces(relations, new Date().toISOString().slice(0, 10));
const erreurs = enonces.flatMap((e) => validerEnonce(e).map((m) => `${e.id} : ${m}`));
if (erreurs.length) {
  console.error(erreurs.slice(0, 20).join("\n"));
  process.exit(1);
}
ecrireJson(join(DIR, "enonces", "wikidata.json"), enonces);
const parType = Object.groupBy(enonces, (e) => e.type);
console.log(`${relations.length} relations → ${enonces.length} énoncés de capital`, Object.fromEntries(Object.entries(parType).map(([k, v]) => [k, v.length])));
