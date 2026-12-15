import { test } from "node:test";
import assert from "node:assert/strict";
import { calculerControle, calculerSouverainete } from "./controle.mjs";

const src = [{ type: "wikidata", recupereLe: "2026-12-13" }];
const cap = (sujet, cible, type, extra = {}) => ({ id: `${sujet}>${cible}`, categorie: "capital", type, sujet, cible, sources: src, confiance: 0.8, methode: "structure", ...extra });
const ents = (...ids) => ids.map((id) => ({ id, nom: id, filiere: "f1", employes: 1000 }));
const DATE = "2026-12-13";

test("chaîne de contrôle : filiale → filiale → tête, part effective = produit des parts", () => {
  const r = calculerControle({
    entreprises: ents("QC"), date: DATE,
    enonces: [cap("QB", "QC", "controle", { part: { exacte: 60 } }), cap("QA", "QB", "controle", { part: { exacte: 50.5 }, confiance: 0.9 })],
    sirensConnus: new Set(["QA"])
  });
  assert.deepEqual(r.QC.chaine, ["QC", "QB", "QA"]);
  assert.equal(r.QC.terminal, "groupe-tete");
  assert.equal(r.QC.partEffective, 30.3);
  assert.equal(r.QC.confiance, 0.8);
  assert.equal(r.QC.pays, "FR");
  assert.equal(r.QC.statut, "france");
});

test("une participation minoritaire ne contrôle pas (Dassault Aviation → Thales) : actionnaire non contrôlant", () => {
  const r = calculerControle({ entreprises: ents("QT"), date: DATE, enonces: [cap("QD", "QT", "participation", { part: { exacte: 25 } })] });
  assert.equal(r.QT.terminal, "inconnu");
  assert.equal(r.QT.chaine.length, 1);
  assert.deepEqual(r.QT.actionnairesNonControlants, [{ ref: "QD", part: { exacte: 25 }, libelle: null }]);
});

test("un énoncé terminé n'entre pas dans le calcul (historique = fiche seulement)", () => {
  const r = calculerControle({ entreprises: ents("QF"), date: DATE, enonces: [cap("QK", "QF", "filiale", { debut: "2005", fin: "2013" })] });
  assert.equal(r.QF.terminal, "inconnu");
});

test("deux contrôleurs distincts → co-contrôle ; cycle → inconnu", () => {
  const co = calculerControle({ entreprises: ents("QX"), date: DATE, enonces: [cap("QA", "QX", "controle"), cap("QB", "QX", "controle")] });
  assert.equal(co.QX.terminal, "co-controle");
  assert.equal(co.QX.statut, "indetermine");
  const cy = calculerControle({ entreprises: ents("QA"), date: DATE, enonces: [cap("QB", "QA", "filiale"), cap("QA", "QB", "filiale")] });
  assert.equal(cy.QA.terminal, "inconnu");
  assert.match(cy.QA.motif, /cycle/);
});

test("arbitrage : la consolidation GLEIF l'emporte sur un ancien parent Wikidata (Citroën : Stellantis / ex-Groupe PSA)", () => {
  const enonces = [
    cap("QPSA", "QCIT", "filiale"),
    cap("QSTL", "QCIT", "controle", { base: "consolidation-comptable", confiance: 0.85 })
  ];
  const r = calculerControle({ entreprises: ents("QCIT"), enonces, date: DATE });
  assert.deepEqual(r.QCIT.chaine, ["QCIT", "QSTL"]);
  assert.notEqual(r.QCIT.terminal, "co-controle");
  const sans = calculerControle({ entreprises: ents("QCIT"), enonces: [cap("QPSA", "QCIT", "filiale"), cap("QSTL", "QCIT", "filiale")], date: DATE });
  assert.equal(sans.QCIT.terminal, "co-controle", "sans arbitre fiable, on ne tranche pas");
});

test("terminal confirmé par GLEIF : le statut suit le pays du groupe tête, avec réserve", () => {
  const lei = [
    { id: "QA", lei: "L".repeat(20), pays: "FR", terminal: { categorie: "capital-disperse", groupeTete: null } },
    { id: "QB", lei: "M".repeat(20), pays: "FR", terminal: { categorie: "personne-physique", raison: "NATURAL_PERSONS", groupeTete: { lei: "P".repeat(20), nom: "Holding", pays: "NL" } } },
    { id: "QC", lei: "N".repeat(20), pays: "FR", terminal: { categorie: "groupe-tete", groupeTete: { lei: "G".repeat(20), nom: "Group Inc", pays: "US" } } },
    { id: "QD", lei: "O".repeat(20), pays: "FR", terminal: { categorie: "chaine-interrompue", raison: "NO_LEI", groupeTete: null } }
  ];
  const enonces = [cap(`lei:${"G".repeat(20)}`, "QC", "controle", { base: "consolidation-comptable" })];
  const r = calculerControle({ entreprises: ents("QA", "QB", "QC", "QD"), enonces, lei, date: DATE });
  assert.equal(r.QA.statut, "france");
  assert.equal(r.QA.reserve, "capital-disperse");
  assert.equal(r.QB.pays, "NL");
  assert.equal(r.QB.statut, "ue");
  assert.equal(r.QB.reserve, "personne-physique");
  assert.equal(r.QC.terminal, "groupe-tete");
  assert.equal(r.QC.statut, "hors-ue");
  assert.equal(r.QC.reserve, null);
  assert.equal(r.QC.completude, 0.5);
  assert.equal(r.QD.statut, "indetermine", "chaîne interrompue : jamais « France » par défaut");
  assert.equal(r.QD.statutSiege, "indetermine");
  assert.equal(r.QB.statutSiege, "ue");
});

test("NON_CONSOLIDATING : contrôle par des personnes morales sans comptes consolidés — ni France ni chaîne interrompue", () => {
  const lei = [
    { id: "QN", lei: "N".repeat(20), pays: "FR", terminal: { categorie: "chaine-interrompue", raison: "NON_CONSOLIDATING", groupeTete: null } },
    { id: "QI", lei: "I".repeat(20), pays: "FR", terminal: { categorie: "chaine-interrompue", raison: "NO_LEI", groupeTete: null } }
  ];
  const r = calculerControle({ entreprises: ents("QN", "QI"), enonces: [], lei, date: DATE });
  assert.equal(r.QN.terminal, "controle-non-consolide");
  assert.equal(r.QN.statut, "indetermine");
  assert.equal(r.QN.statutSiege, "france", "siège français, contrôleur inconnu");
  assert.equal(r.QN.completude, 0.5);
  assert.equal(r.QI.terminal, "chaine-interrompue");
  assert.equal(r.QI.completude, 0.2, "une chaîne interrompue n'est jamais « complète »");
});

test("gouvernance : indice listé, jamais un contrôleur", () => {
  const gouv = { id: "g1", categorie: "gouvernance", type: "dirigeant-personne-morale", sujet: "siren:123456789", cible: "QS", sujetLibelle: "HOLDING X", qualite: "Président", sources: src, confiance: 0.6, methode: "structure" };
  const r = calculerControle({ entreprises: ents("QS"), enonces: [gouv], date: DATE });
  assert.equal(r.QS.terminal, "inconnu");
  assert.deepEqual(r.QS.indicesGouvernance, [{ ref: "siren:123456789", libelle: "HOLDING X", qualite: "Président" }]);
});

test("souveraineté par filière : répartition, pondération par effectif, couverture", () => {
  const entreprises = [{ id: "A", filiere: "f1", employes: 3000 }, { id: "B", filiere: "f1", employes: 1000 }, { id: "C", filiere: "f2", employes: 500 }];
  const controle = {
    A: { statut: "france", statutSiege: "france", terminal: "capital-disperse" },
    B: { statut: "hors-ue", statutSiege: "hors-ue", terminal: "groupe-tete" },
    C: { statut: "indetermine", statutSiege: "france", terminal: "controle-non-consolide" }
  };
  const s = calculerSouverainete({ entreprises, controle, filieres: [{ id: "f1", nom: "F1" }, { id: "f2", nom: "F2" }, { id: "f3", nom: "F3" }] });
  const f1 = s.parFiliere.find((f) => f.filiere === "f1");
  assert.equal(f1.parStatut.france.pctEffectif, 75);
  assert.equal(f1.parStatut.france.dontReserve, 1);
  assert.equal(f1.parStatut["hors-ue"].dontReserve, 0);
  assert.equal(f1.parTerminal["capital-disperse"], 1);
  const f2 = s.parFiliere.find((f) => f.filiere === "f2");
  assert.equal(f2.couverturePct, 0, "contrôle inconnu");
  assert.equal(f2.couvertureSiegePct, 100, "mais siège connu");
  assert.equal(f2.parStatutSiege.france.dontReserve, 1);
  assert.equal(f1.parStatut["hors-ue"].pctN, 50);
  assert.equal(f1.couverturePct, 100);
  assert.equal(s.parFiliere.some((f) => f.filiere === "f3"), false);
  assert.equal(s.global.couverturePct, 66.7);
  assert.equal(s.global.couvertureSiegePct, 100);
});
