#!/usr/bin/env node
/**
 * Importe un CSV de relations fournisseur → client dans data/sample/enonces/manuel.json (+ produits.json).
 * Colonnes : fournisseur, client (SIREN, « siren:… » ou QID), produit, produit_systeme (NC8|HS|CPA|PRODCOM|NAF), produit_code,
 *   produit_niveau, etape, rang, sourcing, part_achats_client_pct, part_ca_fournisseur_pct, site_pays, debut, fin, type,
 *   source_type, source_url, source_extrait, source_date, confiance.
 * Usage : npm run data:approvisionnement -- ~/Downloads/approvisionnement.csv
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ecrireJson, lireJson } from "./lib/enonces.mjs";
import { ligneVersEnonce, parserCsv } from "./lib/approvisionnement.mjs";
import { validerEnonce } from "../src/lib/schema.mjs";

const DIR = process.env.SR_DATA_DIR ?? join(import.meta.dirname, "..", "data", "sample");
const fichier = process.argv[2];
if (!fichier) { console.error("usage : npm run data:approvisionnement -- fichier.csv"); process.exit(2); }
const idParSiren = new Map(lireJson(join(DIR, "referentiel.json"), []).map((r) => [r.siren, r.id]));
const resoudre = (ref) => (/^Q\d+$/.test(ref) ? ref : /^siren:\d{9}$/.test(ref) ? ref : /^\d{9}$/.test(ref.replace(/\s/g, "")) ? idParSiren.get(ref.replace(/\s/g, "")) ?? `siren:${ref.replace(/\s/g, "")}` : null);
const dateISO = new Date().toISOString().slice(0, 10);

const enonces = [], produits = new Map(), problemes = [];
for (const [i, l] of parserCsv(readFileSync(fichier, "utf-8")).entries()) {
  const { enonce, produit, erreurs } = ligneVersEnonce(l, resoudre, dateISO);
  const toutes = [...erreurs, ...validerEnonce(enonce)];
  if (toutes.length) problemes.push(`ligne ${i + 2} : ${toutes.join(" ; ")}`);
  else { enonces.push(enonce); if (produit) produits.set(produit.id, produit); }
}
if (problemes.length) { console.error(`${problemes.length} ligne(s) refusée(s) :\n` + problemes.join("\n")); process.exit(1); }
ecrireJson(join(DIR, "enonces", "manuel.json"), enonces);
ecrireJson(join(DIR, "produits.json"), [...produits.values()].sort((a, b) => a.id.localeCompare(b.id)));
console.log(`${enonces.length} relations d'approvisionnement · ${produits.size} produits`);
