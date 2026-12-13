#!/usr/bin/env node
/**
 * Calcule data/sample/controle.json (contrôleur ultime par entité) et souverainete.json (agrégats par filière).
 * Lit entreprises.json, filieres.json, enonces/*.json, lei.json et referentiel.json (facultatifs).
 * Usage : npm run data:controle
 */
import { join } from "node:path";
import { ecrireJson, lireDossier, lireJson } from "./lib/enonces.mjs";
import { calculerControle, calculerSouverainete } from "./lib/controle.mjs";

const DIR = process.env.SR_DATA_DIR ?? join(import.meta.dirname, "..", "data", "sample");
const entreprises = lireJson(join(DIR, "entreprises.json"), []);
const filieres = lireJson(join(DIR, "filieres.json"), []);
const enonces = lireDossier(join(DIR, "enonces"));
const lei = lireJson(join(DIR, "lei.json"), []);
const sirensConnus = new Set(lireJson(join(DIR, "referentiel.json"), []).map((r) => r.id));
const date = new Date().toISOString().slice(0, 10);

const controle = calculerControle({ entreprises, enonces, lei, sirensConnus, date });
const souverainete = calculerSouverainete({ entreprises, controle, filieres });
ecrireJson(join(DIR, "controle.json"), { calculeLe: date, controle });
ecrireJson(join(DIR, "souverainete.json"), { calculeLe: date, ...souverainete });
const g = souverainete.global;
console.log(`${entreprises.length} entités · couverture ${g.couverturePct} % · `, Object.fromEntries(Object.entries(g.parStatut).map(([k, v]) => [k, v.n])));
