import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { execFile } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { categorieDepuisRaison, normaliser, synthese } from "./gleif.mjs";
import { validerEnonce } from "../../src/lib/schema.mjs";

test("raisons d'exception → catégories du schéma", () => {
  assert.equal(categorieDepuisRaison("NATURAL_PERSONS"), "personne-physique");
  assert.equal(categorieDepuisRaison("NO_KNOWN_PERSON"), "capital-disperse");
  assert.equal(categorieDepuisRaison("NO_LEI"), "chaine-interrompue");
  assert.equal(categorieDepuisRaison("NON_CONSOLIDATING"), "controle-non-consolide", "contrôlée par des personnes morales sans comptes consolidés");
  assert.equal(categorieDepuisRaison(undefined), "inconnu");
  assert.equal(normaliser("Schneider Electric SE"), "schneider electric");
  const s = synthese([{ categorie: "groupe-tete" }, { categorie: "capital-disperse" }, { categorie: "personne-physique" }, { categorie: "sans-lei" }, { categorie: "chaine-interrompue" }]);
  assert.equal(s.groupes["terminal identifié (groupe tête ou capital dispersé)"].n, 2);
});

test("CLI contre une API GLEIF simulée : lei.json, énoncés de capital, rapport", async () => {
  let origin = "";
  const rec = (lei, nom, reg, rel, pays = "FR") => ({ id: lei, attributes: { lei, entity: { legalName: { name: nom }, registeredAs: reg, status: "ACTIVE", jurisdiction: pays, legalAddress: { country: pays } } }, ...(rel ? { relationships: rel } : {}) });
  const exc = (c) => `${origin}/exc/${c}`;
  const base = {
    A: rec("LEIA0000000000000000", "SE-A SE", "542048574", { "ultimate-parent": { links: {} } }),
    B: rec("LEIB0000000000000000", "FILLE-B", "111111111", { "ultimate-parent": { links: {} } }),
    D: rec("LEID0000000000000000", "OPAQUE-D", "333333333", { "ultimate-parent": { links: {} } }),
    E: rec("LEIE0000000000000000", "VIDE-E", "444444444", undefined),
    F: rec("LEIF0000000000000000", "NOM SEUL", "999999999", { "ultimate-parent": { links: {} } }),
    G: rec("LEIG0000000000000000", "LEGAL-G SA", "RCS Paris 777 777 777", { "ultimate-parent": { links: {} } })
  };
  const srv = createServer((req, res) => {
    const u = new URL(req.url, "http://x");
    res.setHeader("content-type", "application/vnd.api+json");
    const ok = (data) => res.end(JSON.stringify({ data }));
    if (u.pathname === "/lei-records") {
      const reg = u.searchParams.get("filter[entity.registeredAs]"), nom = u.searchParams.get("filter[entity.legalName]");
      return ok(Object.values(base).filter((r) => (reg ? r.attributes.entity.registeredAs === reg : normaliser(r.attributes.entity.legalName.name) === normaliser(nom))));
    }
    if (u.pathname === "/lei-records/LEIP0000000000000000") return ok(rec("LEIP0000000000000000", "HOLDING NL", "X1", { "ultimate-parent": { links: { "reporting-exception": exc("NATURAL_PERSONS") } } }, "NL"));
    if (u.pathname.startsWith("/exc/")) return ok({ attributes: { reason: u.pathname.slice(5) } });
    res.statusCode = 404; res.end("{}");
  });
  await new Promise((r) => srv.listen(0, r));
  origin = `http://127.0.0.1:${srv.address().port}`;
  base.A.relationships["ultimate-parent"].links["reporting-exception"] = exc("NO_KNOWN_PERSON");
  base.B.relationships["ultimate-parent"].links["lei-record"] = `${origin}/lei-records/LEIP0000000000000000`;
  base.D.relationships["ultimate-parent"].links["reporting-exception"] = exc("NO_LEI");
  base.F.relationships["ultimate-parent"].links["reporting-exception"] = exc("NATURAL_PERSONS");
  base.G.relationships["ultimate-parent"].links["reporting-exception"] = exc("NON_CONSOLIDATING");

  const dir = mkdtempSync(join(tmpdir(), "gl-"));
  writeFileSync(join(dir, "entreprises.json"), JSON.stringify([
    { id: "Q1", nom: "SE-A" }, { id: "Q2", nom: "Fille-B" }, { id: "Q3", nom: "Sans-LEI" }, { id: "Q4", nom: "Opaque-D" }, { id: "Q5", nom: "Vide-E" }, { id: "Q6", nom: "Nom Seul" }, { id: "Q7", nom: "Alias Wikidata" }
  ]));
  writeFileSync(join(dir, "referentiel.json"), JSON.stringify([
    { id: "Q1", siren: "542048574" }, { id: "Q2", siren: "111111111" }, { id: "Q3", siren: "222222222" }, { id: "Q4", siren: "333333333" }, { id: "Q5", siren: "444444444" }, { id: "Q6", siren: "555555555" }, { id: "Q7", siren: "777777777", nomSirene: "LEGAL-G SA" }
  ]));
  const out = join(dir, "sortie");
  try {
    await new Promise((resolve, reject) =>
      execFile("node", ["scripts/gleif-controle.mjs", "--out", out], {
        cwd: join(import.meta.dirname, "..", ".."), timeout: 20000,
        env: { ...process.env, SR_DATA_DIR: dir, GLEIF_API_BASE: origin, GLEIF_PAUSE_MS: "0" }
      }, (err, _o, stderr) => (err ? reject(new Error(`${err.message}\n${stderr}`)) : resolve()))
    );
  } finally {
    srv.close();
  }
  const lei = JSON.parse(readFileSync(join(dir, "lei.json"), "utf-8"));
  const cat = Object.fromEntries(lei.map((r) => [r.id, r.terminal.categorie]));
  assert.deepEqual(cat, { Q1: "capital-disperse", Q2: "personne-physique", Q3: "sans-lei", Q4: "chaine-interrompue", Q5: "inconnu", Q6: "personne-physique", Q7: "controle-non-consolide" });
  assert.equal(lei.find((r) => r.id === "Q7").methodeLei, "nom-legal");
  assert.equal(lei.find((r) => r.id === "Q7").conflitIdentite, undefined);
  assert.equal(lei.find((r) => r.id === "Q2").terminal.groupeTete.pays, "NL");
  assert.ok(lei.find((r) => r.id === "Q6").conflitIdentite);
  const enonces = JSON.parse(readFileSync(join(dir, "enonces", "gleif.json"), "utf-8"));
  assert.equal(enonces.length, 1);
  assert.match(enonces[0].sujet, /^lei:LEIP0{16}$/);
  assert.deepEqual(validerEnonce(enonces[0]), []);
  assert.equal(enonces[0].cible, "Q2");
  assert.match(readFileSync(join(out, "rapport.md"), "utf-8"), /Groupes têtes hors de France \(1\)/);
});
