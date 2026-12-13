import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { lireDossier, lireJson, relationsVersEnonces } from "./enonces.mjs";
import { dateCourte, enPourcent, fusionner } from "./capital-wikidata.mjs";
import { evenementsDepuisSirene, ficheDepuisSirene, gouvernanceDepuisSirene } from "./fiche-sirene.mjs";
import { ligneVersEnonce, parserCsv } from "./approvisionnement.mjs";
import { validerEnonce, validerEvenement } from "../../src/lib/schema.mjs";

const DATA = join(import.meta.dirname, "..", "..", "data", "sample");
const D = "2026-12-13";

test("migration : P355 + P127 fusionnés, propriétaire seul = participation (pas un contrôle)", () => {
  const rel = (type, source, cible) => ({ source, cible, cibleNom: cible, type, sourceWikidata: `http://wd/${source}` });
  const e = relationsVersEnonces([rel("filiale", "Q1", "Q2"), rel("propriétaire", "Q1", "Q2"), rel("propriétaire", "Q3", "Q4")], D);
  assert.equal(e.length, 2);
  const a = e.find((x) => x.cible === "Q2"), b = e.find((x) => x.cible === "Q4");
  assert.equal(a.type, "filiale"); assert.equal(a.sources.length, 2); assert.equal(a.confiance, 0.85);
  assert.equal(b.type, "participation"); assert.equal(b.confiance, 0.6);
  assert.ok(e.every((x) => validerEnonce(x).length === 0));
});

test("qualificatifs Wikidata : parts (0-1 → %), dates à l'année, période en cours prioritaire", () => {
  assert.equal(enPourcent("0.255"), 25.5);
  assert.equal(enPourcent("30"), 30);
  assert.equal(dateCourte("2011-01-01T00:00:00Z"), "2011");
  assert.equal(dateCourte("2013-06-30T00:00:00Z"), "2013-06-30");
  const base = [
    { id: "capital:Q1>Q2", categorie: "capital", type: "participation", sujet: "Q1", cible: "Q2", sources: [{ type: "wikidata", recupereLe: D }], confiance: 0.6, methode: "structure" },
    { id: "capital:Q1>Q3", categorie: "capital", type: "filiale", sujet: "Q1", cible: "Q3", sources: [{ type: "wikidata", recupereLe: D }], confiance: 0.8, methode: "structure" },
    { id: "capital:Q1>Q4", categorie: "capital", type: "filiale", sujet: "Q1", cible: "Q4", sources: [{ type: "wikidata", recupereLe: D }], confiance: 0.8, methode: "structure" }
  ];
  const v = (x) => ({ value: x });
  const lignes = [
    { p: v("http://wd/Q1"), s: v("http://wd/Q2"), part: v("0.6"), debut: v("2015-01-01T00:00:00Z") },
    { p: v("http://wd/Q1"), s: v("http://wd/Q3"), part: v("0.25") },
    { p: v("http://wd/Q1"), s: v("http://wd/Q4"), debut: v("2005-01-01T00:00:00Z"), fin: v("2013-01-01T00:00:00Z") }
  ];
  const { enonces, stats } = fusionner(base, lignes);
  assert.equal(enonces[0].type, "controle"); assert.deepEqual(enonces[0].part, { exacte: 60 }); assert.equal(enonces[0].debut, "2015");
  assert.equal(enonces[1].type, "participation");
  assert.equal(enonces[2].fin, "2013");
  assert.deepEqual(stats, { avecPart: 2, avecDebut: 2, terminees: 1, controle: 1 });
  assert.ok(enonces.every((x) => validerEnonce(x).length === 0));
});

test("fiche Sirene : dates, finances, événements de fiche ; jamais de personne physique", () => {
  const c = {
    siren: "542048574", nom_complet: "SCHNEIDER ELECTRIC SE", nature_juridique: "5699", categorie_entreprise: "GE", etat_administratif: "A",
    date_creation: "1871-01-01", date_fermeture: null, finances: { 2023: { ca: 1, resultat_net: 2 }, 2024: { ca: 3, resultat_net: 4 } },
    dirigeants: [
      { type_dirigeant: "personne physique", nom: "DUPONT", prenoms: "MARIE", qualite: "Directeur général", annee_de_naissance: "1970" },
      { type_dirigeant: "personne morale", siren: "123456789", denomination: "HOLDING X", qualite: "Président" }
    ]
  };
  const e = { id: "Q49053", nom: "Schneider Electric" };
  const f = ficheDepuisSirene(e, c, D);
  assert.equal(f.finances[0].annee, 2024);
  const ev = evenementsDepuisSirene(e, c, D);
  assert.deepEqual(ev.map((x) => x.type), ["creation"]);
  assert.ok(ev.every((x) => validerEvenement(x).length === 0));
  const g = gouvernanceDepuisSirene(e, c, D, new Map());
  assert.equal(g.length, 1);
  assert.equal(g[0].sujet, "siren:123456789");
  assert.ok(validerEnonce(g[0]).length === 0);
  assert.ok(!JSON.stringify({ f, ev, g }).match(/DUPONT|MARIE|1970/), "aucune donnée de personne physique");
});

test("import d'approvisionnement : CSV → énoncé valide avec produit, étape, parts, provenance manuelle", () => {
  const csv = 'fournisseur;client;produit;produit_systeme;produit_code;produit_niveau;etape;rang;sourcing;part_achats_client_pct;source_url;source_extrait;confiance\n' +
    '123456789;Q2;"Cellule Li-ion";NC8;85076000;composant;composant;1;limite;"35,5";https://exemple.fr/ur;"fournisseur unique de cellules";0.8\n';
  const [ligne] = parserCsv(csv);
  const resoudre = (r) => (/^\d{9}$/.test(r) ? `siren:${r}` : r);
  const { enonce, produit, erreurs } = ligneVersEnonce(ligne, resoudre, D);
  assert.deepEqual(erreurs, []);
  assert.deepEqual(validerEnonce(enonce), []);
  assert.equal(enonce.sujet, "siren:123456789");
  assert.equal(enonce.partDesAchatsClient, 35.5);
  assert.equal(enonce.sources[0].type, "manuel");
  assert.equal(produit.nomenclature.systeme, "NC8");
  const mauvais = ligneVersEnonce({ ...ligne, produit_niveau: "bidule", etape: "fabrication" }, resoudre, D);
  assert.ok(mauvais.erreurs.length + validerEnonce(mauvais.enonce).length >= 2);
});

test("données versionnées : tous les énoncés et événements de data/sample sont valides, ids uniques", () => {
  const enonces = lireDossier(join(DATA, "enonces"));
  const evenements = lireDossier(join(DATA, "evenements"));
  const erreurs = [...enonces.flatMap((e) => validerEnonce(e).map((m) => `${e.id} : ${m}`)), ...evenements.flatMap((e) => validerEvenement(e).map((m) => `${e.id} : ${m}`))];
  assert.deepEqual(erreurs, []);
  assert.equal(new Set(enonces.map((e) => e.id)).size, enonces.length, "ids d'énoncés uniques");
  assert.ok(readdirSync(join(DATA, "enonces")).includes("wikidata.json"));
  assert.ok(lireJson(join(DATA, "enonces", "wikidata.json"), []).length > 0);
});
