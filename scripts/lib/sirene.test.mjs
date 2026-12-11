import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { execFile } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { alertes, evaluerCandidats, meilleurVerdict, normaliser, rechercher } from "./sirene.mjs";

const airbus = { id: "Q67", nom: "Airbus", latitude: 43.6, longitude: 1.37 };
const cand = (siren, nom, lat, lon, extra = {}) => ({
  siren, nom_complet: nom, activite_principale: "30.30Z",
  siege: { latitude: String(lat), longitude: String(lon), libelle_commune: "X" }, ...extra
});

test("normaliser retire accents, ponctuation et formes juridiques", () => {
  assert.equal(normaliser("Société Générale S.A."), "societe generale");
  assert.equal(normaliser("L'Oréal"), "oreal");
  assert.equal(normaliser("Air Liquide & Cie"), "air liquide cie");
});

test("match unique, nom exact et siège proche → confiance 1", () => {
  const r = evaluerCandidats(airbus, [cand("383474814", "AIRBUS SAS", 43.61, 1.36), cand("1", "AIRBUS HELICOPTERS", 43.4, 5.2)]);
  assert.equal(r.statut, "match");
  assert.equal(r.candidat.siren, "383474814");
  assert.equal(r.confiance, 1);
});

test("homonymes : le siège proche départage, sinon ambigu", () => {
  const proche = evaluerCandidats(airbus, [cand("1", "AIRBUS", 48.8, 2.3), cand("2", "AIRBUS SAS", 43.6, 1.4)]);
  assert.equal(proche.statut, "match");
  assert.equal(proche.candidat.siren, "2");
  const ambigu = evaluerCandidats(airbus, [cand("1", "AIRBUS", 48.8, 2.3), cand("2", "AIRBUS SAS", 45.7, 4.8)]);
  assert.equal(ambigu.statut, "ambigu");
});

test("nom partiel seulement → probable, jamais accepté", () => {
  const r = evaluerCandidats(airbus, [cand("9", "AIRBUS DEFENCE AND SPACE", 43.6, 1.37)]);
  assert.equal(r.statut, "probable");
  assert.equal(r.candidat, undefined);
});

test("aucun résultat ou noms sans rapport → aucun", () => {
  assert.equal(evaluerCandidats(airbus, []).statut, "aucun");
  assert.equal(evaluerCandidats(airbus, [cand("3", "BOULANGERIE DUPONT", 43.6, 1.37)]).statut, "aucun");
});

test("nom exact sans coordonnées : accepté avec confiance réduite", () => {
  const r = evaluerCandidats({ ...airbus, latitude: null, longitude: null }, [cand("5", "AIRBUS", 43.6, 1.37)]);
  assert.equal(r.statut, "match");
  assert.equal(r.confiance, 0.8);
});

test("« Société Air France » est reconnue comme « Air France »", () => {
  const r = evaluerCandidats({ id: "Q1", nom: "Air France", latitude: 49.0, longitude: 2.55 }, [cand("420495178", "SOCIETE AIR FRANCE", 48.98, 2.57)]);
  assert.equal(r.statut, "match");
  assert.equal(r.candidat.siren, "420495178");
});

test("ambigu : tous les candidats exacts sont détaillés (catégorie, tranche) pour arbitrage", () => {
  const r = evaluerCandidats(airbus, [
    cand("1", "AIRBUS", 43.6, 1.4, { categorie_entreprise: "PME", tranche_effectif_salarie: "11" }),
    cand("2", "AIRBUS", 43.7, 1.4, { categorie_entreprise: "GE", tranche_effectif_salarie: "53" })
  ]);
  assert.equal(r.statut, "ambigu");
  assert.deepEqual(r.candidats.map((c) => [c.siren, c.categorie, c.tranche]), [["1", "PME", "11"], ["2", "GE", "53"]]);
});

test("meilleurVerdict préfère match > ambigu > probable > aucun", () => {
  assert.equal(meilleurVerdict({ statut: "aucun" }, { statut: "ambigu" }).statut, "ambigu");
  assert.equal(meilleurVerdict({ statut: "match" }, { statut: "ambigu" }).statut, "match");
});

test("alertes : siège distant et effectif Sirene incohérent avec Wikidata", () => {
  const ev = { methode: "nom-exact+siege-distant", candidat: { tranche_effectif_salarie: "12" } };
  assert.deepEqual(alertes({ employes: 9000 }, ev), ["siege-distant", "effectif-sirene-faible"]);
  assert.deepEqual(alertes({ employes: 100 }, ev), ["siege-distant"]);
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

test("CLI de bout en bout contre une API simulée : référentiel + journal cohérents", async () => {
  const dir = mkdtempSync(join(tmpdir(), "sr-"));
  writeFileSync(join(dir, "entreprises.json"), JSON.stringify([
    { id: "Q1", nom: "Airbus", latitude: 43.6, longitude: 1.37 },
    { id: "Q2", nom: "Société Inconnue", latitude: 48.8, longitude: 2.3 }
  ]));
  const srv = createServer((req, res) => {
    const q = new URL(req.url, "http://x").searchParams.get("q");
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ results: q === "Airbus" ? [cand("383474814", "AIRBUS SAS", 43.61, 1.36, { tranche_effectif_salarie: "53" })] : [] }));
  });
  await new Promise((r) => srv.listen(0, r));
  await new Promise((resolve, reject) =>
    execFile("node", ["scripts/match-sirene.mjs"], {
      env: { ...process.env, SR_DATA_DIR: dir, SIRENE_PAUSE_MS: "0", SIRENE_API_BASE: `http://127.0.0.1:${srv.address().port}` }
    }, (err) => (err ? reject(err) : resolve()))
  );
  srv.close();
  const ref = JSON.parse(readFileSync(join(dir, "referentiel.json"), "utf-8"));
  const journal = JSON.parse(readFileSync(join(dir, "journal-match.json"), "utf-8"));
  assert.deepEqual(ref.map((r) => [r.id, r.siren, r.trancheEffectifLibelle]), [["Q1", "383474814", "10 000 et plus"]]);
  assert.equal(journal.statistiques.matches, 1);
  assert.equal(journal.statistiques.tauxMatch, 50);
  assert.equal(journal.nonMatches[0].id, "Q2");
});

test("validation manuelle : hydratée par SIREN, prioritaire, retirée des non-matchés", async () => {
  const dir = mkdtempSync(join(tmpdir(), "sr-"));
  writeFileSync(join(dir, "entreprises.json"), JSON.stringify([{ id: "Q2", nom: "France Télécom", employes: 9000, latitude: 48.8, longitude: 2.3 }]));
  writeFileSync(join(dir, "validations-manuelles.json"), JSON.stringify([{ id: "Q2", siren: "380129866", motif: "France Télécom = Orange SA" }]));
  const srv = createServer((req, res) => {
    const q = new URL(req.url, "http://x").searchParams.get("q");
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ results: q === "380129866" ? [cand("380129866", "ORANGE", 48.82, 2.27)] : [] }));
  });
  await new Promise((r) => srv.listen(0, r));
  await new Promise((resolve, reject) =>
    execFile("node", ["scripts/match-sirene.mjs"], {
      env: { ...process.env, SR_DATA_DIR: dir, SIRENE_PAUSE_MS: "0", SIRENE_API_BASE: `http://127.0.0.1:${srv.address().port}` }
    }, (err) => (err ? reject(err) : resolve()))
  );
  srv.close();
  const ref = JSON.parse(readFileSync(join(dir, "referentiel.json"), "utf-8"));
  const journal = JSON.parse(readFileSync(join(dir, "journal-match.json"), "utf-8"));
  assert.equal(ref[0].methode, "validation-manuelle");
  assert.equal(ref[0].motifValidation, "France Télécom = Orange SA");
  assert.equal(journal.nonMatches.length, 0);
  assert.equal(journal.statistiques.validationsManuelles, 1);
});
