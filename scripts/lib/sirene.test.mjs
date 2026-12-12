import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { execFile } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { alertes, evaluerCandidats, meilleurVerdict, normaliser, normaliserStrict, rechercher } from "./sirene.mjs";

// Fabrique un candidat « Recherche d'Entreprises » ; d = distance approximative au siège Wikidata (via latitude).
const cand = (siren, nom, lat, lon, extra = {}) => ({
  siren, nom_complet: nom, activite_principale: "30.30Z",
  siege: { latitude: String(lat), longitude: String(lon), libelle_commune: "X" }, ...extra
});
const e = (id, nom, employes = 20000, lat = 48.85, lon = 2.35) => ({ id, nom, employes, latitude: lat, longitude: lon });
const PARIS = [48.85, 2.35];

test("normaliser retire accents, ponctuation et formes juridiques ; strict les garde", () => {
  assert.equal(normaliser("Société Générale S.A."), "societe generale");
  assert.equal(normaliser("L'Oréal"), "oreal");
  assert.equal(normaliserStrict("TOTALENERGIES SE"), "totalenergies se");
});

test("match unique, nom exact et siège proche → confiance 1", () => {
  const r = evaluerCandidats(e("Q1", "Airbus", 130000, 43.6, 1.37), [cand("383474814", "AIRBUS SAS", 43.61, 1.36), cand("1", "AIRBUS HELICOPTERS", 43.4, 5.2)]);
  assert.equal(r.statut, "match");
  assert.equal(r.candidat.siren, "383474814");
  assert.equal(r.confiance, 1);
  assert.equal(r.methode, "nom-exact+siege-proche");
});

test("le SIGLE n'est pas un nom : « Groupe PSA » ≠ entreprise agricole (PSA)", () => {
  const r = evaluerCandidats(e("Q2", "Groupe PSA", 200000), [
    cand("300966835", "ETABLISSEMENTS PIVETEAU ET FILS (PIVETEAU SERVICES AGRICOLES)", 46.0, 0.3, { sigle: "PSA", activite_principale: "46.21Z" })
  ]);
  assert.notEqual(r.statut, "match");
});

test("NAF d'association ou de SCI écarté pour un grand groupe (« Airbus Group » en 94.20Z)", () => {
  const r = evaluerCandidats(e("Q3", "Airbus Group", 130000, 43.6, 1.37), [cand("775724792", "AIRBUS GROUP", 48.8, 2.3, { activite_principale: "94.20Z" })]);
  assert.notEqual(r.statut, "match");
  const sci = evaluerCandidats(e("Q4", "LVMH"), [cand("1", "SCI LVMH", 48.86, 2.35, { activite_principale: "68.20B" }), cand("2", "LVMH", 49.0, 2.3, { activite_principale: "68.20B" })]);
  assert.notEqual(sci.statut, "match");
});

test("homonymes : le nom strict départage (Cegid / Cegid Group, Enedis / Enedis-D)", () => {
  const cegid = evaluerCandidats(e("Q5", "Cegid", 5000, 45.76, 4.83), [
    cand("327888111", "CEGID GROUP", 45.77, 4.84, { categorie_entreprise: "ETI" }),
    cand("410218010", "CEGID", 45.76, 4.84, { categorie_entreprise: "ETI", tranche_effectif_salarie: "51" }),
    cand("944225705", "CEGID", 47.4, -0.5)
  ]);
  assert.equal(cegid.statut, "match");
  assert.equal(cegid.candidat.siren, "410218010");
  const enedis = evaluerCandidats(e("Q6", "Enedis", 38000, 48.89, 2.24), [
    cand("793467366", "ENEDIS-D", 48.89, 2.24, { categorie_entreprise: "GE" }),
    cand("444608442", "ENEDIS", 48.89, 2.24, { categorie_entreprise: "GE" })
  ]);
  assert.equal(enedis.candidat.siren, "444608442");
});

test("homonymes : catégorie GE/ETI puis NAF holding départagent (AXA, Vinci, Accor)", () => {
  const axa = evaluerCandidats(e("Q7", "AXA", 90000), [
    cand("332150580", "AXA", 48.86, 2.36, { categorie_entreprise: "PME", activite_principale: "43.32A" }),
    cand("572093920", "AXA", 48.87, 2.30, { categorie_entreprise: "GE", activite_principale: "64.30Z" }),
    cand("411035363", "AXA", 48.86, 2.37, { categorie_entreprise: "PME", activite_principale: "71.12B" })
  ]);
  assert.equal(axa.candidat.siren, "572093920");
  assert.ok(alertes(e("Q7", "AXA", 90000), axa).includes("homonymes-arbitres"));

  const vinci = evaluerCandidats(e("Q8", "Vinci", 200000, 48.87, 2.2), [
    cand("303356976", "VINCI", 48.87, 2.2, { categorie_entreprise: "GE", activite_principale: "41.10B" }),
    cand("552037806", "VINCI", 48.87, 2.2, { categorie_entreprise: "GE", activite_principale: "70.10Z" }),
    cand("335355491", "VINCI", 48.85, 2.35, { categorie_entreprise: "PME", activite_principale: "70.22Z" })
  ]);
  assert.equal(vinci.candidat.siren, "552037806");
  assert.equal(vinci.confiance, 0.8);
});

test("homonymes sans indice suffisant → ambigu, jamais un tirage au sort", () => {
  const r = evaluerCandidats(e("Q9", "Talan", 5000), [
    cand("1", "TALAN", 48.9, 2.3, { categorie_entreprise: "PME" }),
    cand("2", "TALAN", 48.8, 2.4, { categorie_entreprise: "PME" })
  ]);
  assert.equal(r.statut, "ambigu");
  assert.equal(r.candidats.length, 2);
});

test("PME lointaine au nom identique → pas un match (Groupe ADP, Ampère)", () => {
  const adp = evaluerCandidats(e("Q10", "Groupe ADP", 25000, 48.97, 2.55), [
    cand("950896175", "GROUPE ADP", 47.35, 0.68, { categorie_entreprise: "PME", activite_principale: "43.29A" })
  ]);
  assert.equal(adp.statut, "probable");
  const ampere = evaluerCandidats(e("Q11", "Ampère", 5000, 48.8, 2.2), [
    cand("452314800", "AMPERE", 45.6, 5.2, { categorie_entreprise: "ETI", activite_principale: "64.20Z" }),
    cand("844766956", "AMPERE", 43.5, 5.4, { categorie_entreprise: "PME", activite_principale: "49.31Z" })
  ]);
  assert.notEqual(ampere.statut, "match");
});

test("v4 : siège à plus de 300 km → jamais un match, même pour une GE (Gap Inc., Amadeus IT Group)", () => {
  const gap = evaluerCandidats(e("Q20", "Gap", 100000, 37.78, -122.41), [
    cand("398483222", "SAS GAP (JEAN LAIN MOBILITES)", 45.7, 4.9, { categorie_entreprise: "ETI", activite_principale: "45.11Z" })
  ]);
  assert.equal(gap.statut, "probable");
  assert.match(gap.motif, /km/);
});

test("v4 : siège inconnu sans signe de grande entreprise → probable (Hermès en 47.72B, 1-2 salariés)", () => {
  const sans = { id: "Q21", nom: "Hermès", employes: 20000, latitude: null, longitude: null };
  const r = evaluerCandidats(sans, [cand("983146655", "HERMES", 48.8, 2.3, { activite_principale: "47.72B", tranche_effectif_salarie: "01" })]);
  assert.equal(r.statut, "probable");
});

test("v4 : une holding au siège inconnu reste acceptée (Ipsen en 70.10Z), avec distance dans le résultat", () => {
  const sans = { id: "Q22", nom: "Ipsen", employes: 5000, latitude: null, longitude: null };
  const r = evaluerCandidats(sans, [cand("419838529", "IPSEN", 48.8, 2.3, { activite_principale: "70.10Z" })]);
  assert.equal(r.statut, "match");
  assert.equal(r.siege, "inconnu");
  const proche = evaluerCandidats(e("Q23", "Cegid", 5000, 45.76, 4.83), [cand("410218010", "CEGID", 45.77, 4.84)]);
  assert.equal(typeof proche.distanceKm, "number");
});

test("« Société Air France » est reconnue comme « Air France »", () => {
  const r = evaluerCandidats(e("Q12", "Air France", 50000, 49.0, 2.55), [cand("420495178", "SOCIETE AIR FRANCE", 48.98, 2.57, { categorie_entreprise: "GE" })]);
  assert.equal(r.statut, "match");
  assert.equal(r.candidat.siren, "420495178");
});

test("nom partiel seulement → probable, jamais accepté", () => {
  const r = evaluerCandidats(e("Q13", "Airbus", 130000, 43.6, 1.37), [cand("9", "AIRBUS DEFENCE AND SPACE", 43.6, 1.37)]);
  assert.equal(r.statut, "probable");
  assert.equal(r.candidat, undefined);
});

test("aucun résultat ou noms sans rapport → aucun", () => {
  assert.equal(evaluerCandidats(e("Q14", "Airbus"), []).statut, "aucun");
  assert.equal(evaluerCandidats(e("Q14", "Airbus"), [cand("3", "BOULANGERIE DUPONT", 48.85, 2.35)]).statut, "aucun");
});

test("nom exact sans coordonnées : accepté (confiance 0,8) s'il est grand, sinon probable", () => {
  const sans = { id: "Q15", nom: "Airbus", employes: 130000, latitude: null, longitude: null };
  assert.equal(evaluerCandidats(sans, [cand("5", "AIRBUS", 43.6, 1.37, { categorie_entreprise: "GE" })]).confiance, 0.8);
});

test("alertes : effectif Sirene faible ignoré pour un holding ou une GE", () => {
  const ev = (extra) => ({ siege: "proche", candidat: { tranche_effectif_salarie: "12", ...extra } });
  assert.deepEqual(alertes({ employes: 9000 }, ev({})), ["effectif-sirene-faible"]);
  assert.deepEqual(alertes({ employes: 9000 }, ev({ activite_principale: "64.20Z" })), []);
  assert.deepEqual(alertes({ employes: 9000 }, ev({ categorie_entreprise: "GE" })), []);
  assert.deepEqual(alertes({ employes: 9000 }, { siege: "distant", candidat: { categorie_entreprise: "GE" } }), ["siege-distant"]);
});

test("meilleurVerdict préfère match > ambigu > probable > aucun", () => {
  assert.equal(meilleurVerdict({ statut: "aucun" }, { statut: "ambigu" }).statut, "ambigu");
  assert.equal(meilleurVerdict({ statut: "match" }, { statut: "ambigu" }).statut, "match");
});

test("rechercher réessaie sur 429 puis réussit", async () => {
  let appels = 0;
  const srv = createServer((_req, res) => {
    appels++;
    if (appels === 1) { res.writeHead(429); return res.end(); }
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ results: [{ siren: "1" }] }));
  });
  await new Promise((r) => srv.listen(0, r));
  const out = await rechercher("x", { base: `http://127.0.0.1:${srv.address().port}`, pause: 5 });
  srv.close();
  assert.equal(appels, 2);
  assert.equal(out[0].siren, "1");
});

async function lancerCli(dir, reponse) {
  const srv = createServer((req, res) => {
    const q = new URL(req.url, "http://x").searchParams.get("q");
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ results: reponse(q) }));
  });
  await new Promise((r) => srv.listen(0, r));
  await new Promise((resolve, reject) =>
    execFile("node", ["scripts/match-sirene.mjs"], {
      env: { ...process.env, SR_DATA_DIR: dir, SIRENE_PAUSE_MS: "0", SIRENE_API_BASE: `http://127.0.0.1:${srv.address().port}` }
    }, (err) => (err ? reject(err) : resolve()))
  );
  srv.close();
  return {
    ref: JSON.parse(readFileSync(join(dir, "referentiel.json"), "utf-8")),
    journal: JSON.parse(readFileSync(join(dir, "journal-match.json"), "utf-8"))
  };
}

test("CLI de bout en bout contre une API simulée : référentiel + journal cohérents", async () => {
  const dir = mkdtempSync(join(tmpdir(), "sr-"));
  writeFileSync(join(dir, "entreprises.json"), JSON.stringify([
    e("Q1", "Airbus", 130000, 43.6, 1.37),
    e("Q2", "Société Inconnue")
  ]));
  const { ref, journal } = await lancerCli(dir, (q) => (q === "Airbus" ? [cand("383474814", "AIRBUS SAS", 43.61, 1.36, { tranche_effectif_salarie: "53" })] : []));
  assert.deepEqual(ref.map((r) => [r.id, r.siren, r.trancheEffectifLibelle]), [["Q1", "383474814", "10 000 et plus"]]);
  assert.equal(journal.statistiques.matches, 1);
  assert.equal(journal.statistiques.tauxMatch, 50);
  assert.equal(journal.nonMatches[0].id, "Q2");
});

test("validation manuelle par nom : hydratée par SIREN, prioritaire, listée dans le journal", async () => {
  const dir = mkdtempSync(join(tmpdir(), "sr-"));
  writeFileSync(join(dir, "entreprises.json"), JSON.stringify([e("Q2", "France Télécom", 9000)]));
  writeFileSync(join(dir, "validations-manuelles.json"), JSON.stringify([{ nom: "France Télécom", siren: "380129866", motif: "France Télécom = Orange SA" }]));
  const { ref, journal } = await lancerCli(dir, (q) => (q === "380129866" ? [cand("380129866", "ORANGE", 48.82, 2.27)] : []));
  assert.equal(ref[0].methode, "validation-manuelle");
  assert.equal(ref[0].motifValidation, "France Télécom = Orange SA");
  assert.equal(journal.nonMatches.length, 0);
  assert.equal(journal.statistiques.validationsManuelles, 1);
  assert.equal(journal.validations[0].nomSirene, "ORANGE");
});

test("validation « hors périmètre » : retirée des non-matchés, taux recalculé sur le périmètre", async () => {
  const dir = mkdtempSync(join(tmpdir(), "sr-"));
  writeFileSync(join(dir, "entreprises.json"), JSON.stringify([
    e("Q1", "Airbus", 130000, 43.6, 1.37),
    e("Q2", "Chugai Pharmaceutical Co.", 7000, 35.7, 139.7)
  ]));
  writeFileSync(join(dir, "validations-manuelles.json"), JSON.stringify([{ nom: "Chugai Pharmaceutical Co.", horsPerimetre: true, motif: "société japonaise" }]));
  const { journal } = await lancerCli(dir, (q) => (q === "Airbus" ? [cand("383474814", "AIRBUS SAS", 43.61, 1.36)] : []));
  assert.equal(journal.nonMatches.length, 0);
  assert.equal(journal.horsPerimetre[0].nom, "Chugai Pharmaceutical Co.");
  assert.equal(journal.statistiques.tauxMatch, 50);
  assert.equal(journal.statistiques.tauxMatchPerimetre, 100);
});
