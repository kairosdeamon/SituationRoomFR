import { test } from "node:test";
import assert from "node:assert/strict";
import { estActif, reserveControle, statutControle, statutSiege, surfacesDe, validerEnonce, validerEvenement } from "../../src/lib/schema.mjs";

const src = [{ type: "wikidata", recupereLe: "2026-12-13" }];
const capital = (extra = {}) => ({ id: "c1", categorie: "capital", type: "filiale", sujet: "Q1", cible: "Q2", sources: src, confiance: 0.8, methode: "structure", ...extra });
const appro = (extra = {}) => ({ id: "a1", categorie: "approvisionnement", type: "fournit", sujet: "siren:123456789", cible: "Q2", produit: "prod:cellule-li-ion", etape: "composant", sources: [{ type: "manuel", recupereLe: "2026-12-13" }], confiance: 0.7, methode: "validation-manuelle", ...extra });

test("énoncé de capital valide ; erreurs de référence, de type, de source et de confiance", () => {
  assert.deepEqual(validerEnonce(capital()), []);
  assert.ok(validerEnonce(capital({ sujet: "Paris" })).some((m) => m.includes("sujet")));
  assert.ok(validerEnonce(capital({ type: "fournit" })).some((m) => m.includes("invalide pour capital")));
  assert.ok(validerEnonce(capital({ sources: [] })).some((m) => m.includes("sans provenance")));
  assert.ok(validerEnonce(capital({ confiance: 1.2 })).some((m) => m.includes("confiance")));
  assert.ok(validerEnonce(capital({ part: { min: 60, max: 40 } })).some((m) => m.includes("part")));
  assert.ok(validerEnonce(capital({ cible: "Q1" })).some((m) => m.includes("sujet = cible")));
});

test("approvisionnement : un fournisseur doit fournir un produit, avec étape et parts cohérentes", () => {
  assert.deepEqual(validerEnonce(appro()), []);
  assert.ok(validerEnonce(appro({ produit: undefined })).some((m) => m.includes("sans produit")));
  assert.ok(validerEnonce(appro({ etape: "fabrication" })).some((m) => m.includes("étape")));
  assert.ok(validerEnonce(appro({ partDesAchatsClient: 140 })).some((m) => m.includes("hors de [0, 100]")));
  assert.ok(validerEnonce(appro({ produit: "Cellule Li-ion" })).some((m) => m.includes("produit")));
});

test("estActif : début, fin et dates partielles", () => {
  assert.equal(estActif({ debut: "2019", fin: "2021" }, "2020-05-01"), true);
  assert.equal(estActif({ fin: "2021-03" }, "2021-03-31"), true);
  assert.equal(estActif({ fin: "2021-03" }, "2021-04-01"), false);
  assert.equal(estActif({ debut: "2030" }, "2026-12-13"), false);
});

test("l'historique ne sort jamais de la fiche : énoncé terminé, invalidé ou de gouvernance", () => {
  assert.deepEqual(surfacesDe(capital(), "2026-12-13"), ["carte", "graphe", "fiche"]);
  assert.deepEqual(surfacesDe(capital({ fin: "2013" }), "2026-12-13"), ["fiche"]);
  assert.deepEqual(surfacesDe(capital({ statut: "invalide" }), "2026-12-13"), ["fiche"]);
  assert.deepEqual(surfacesDe({ ...capital(), categorie: "gouvernance" }, "2026-12-13"), ["fiche"]);
  assert.deepEqual(surfacesDe(capital({ affichage: ["graphe"] }), "2026-12-13"), ["graphe"]);
  assert.ok(validerEnonce(capital({ fin: "2013", affichage: ["carte"] })).some((m) => m.includes("fiche")));
});

test("événements : fiche uniquement", () => {
  const ev = { id: "e1", entite: "Q1", type: "changement-forme-juridique", date: "2009", sources: src };
  assert.deepEqual(validerEvenement(ev), []);
  assert.ok(validerEvenement({ ...ev, affichage: ["carte"] }).some((m) => m.includes("fiche")));
  assert.ok(validerEvenement({ ...ev, type: "rachat" }).length > 0);
});

test("statut de souveraineté = pays du siège du groupe tête, avec réserves ; chaîne inconnue = indéterminé", () => {
  assert.equal(statutControle("groupe-tete", "FR"), "france");
  assert.equal(statutControle("groupe-tete", "NL"), "ue");
  assert.equal(statutControle("groupe-tete", "US"), "hors-ue");
  assert.equal(statutControle("capital-disperse", "FR"), "france");
  assert.equal(statutControle("personne-physique", "CH"), "hors-ue");
  assert.equal(statutControle("groupe-tete", null), "indetermine");
  assert.equal(statutControle("chaine-interrompue", "FR"), "indetermine", "une filiale française d'un groupe étranger n'est pas « France »");
  assert.equal(statutControle("inconnu", "FR"), "indetermine");
  assert.equal(statutControle("co-controle", "FR"), "indetermine");
  assert.equal(reserveControle("capital-disperse"), "capital-disperse");
  assert.equal(reserveControle("personne-physique"), "personne-physique");
  assert.equal(reserveControle("groupe-tete"), null);
});

test("statut du siège : couvre aussi le contrôle non consolidé, jamais la chaîne inconnue", () => {
  assert.equal(statutSiege("controle-non-consolide", "FR"), "france");
  assert.equal(statutControle("controle-non-consolide", "FR"), "indetermine", "le contrôle reste indéterminé : les entités qui contrôlent peuvent être étrangères");
  assert.equal(statutSiege("capital-disperse", "NL"), "ue");
  assert.equal(statutSiege("personne-physique", "CH"), "hors-ue");
  assert.equal(statutSiege("chaine-interrompue", "FR"), "indetermine");
  assert.equal(statutSiege("inconnu", "FR"), "indetermine");
  assert.equal(statutSiege("co-controle", "FR"), "indetermine");
  assert.equal(statutSiege("groupe-tete", null), "indetermine");
});
