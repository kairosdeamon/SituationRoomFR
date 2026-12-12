import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

// style-sombre.ts est en TypeScript : on le transpile à la volée avec le compilateur du projet.
const require = createRequire(import.meta.url);
const ts = require("typescript");
const source = readFileSync(new URL("../../src/lib/style-sombre.ts", import.meta.url), "utf-8");
const sortie = ts.transpileModule(source, { compilerOptions: { module: "commonjs" } }).outputText;
const mod = { exports: {} };
new Function("module", "exports", sortie)(mod, mod.exports);
const { modificationsSombres, COULEURS } = mod.exports;

const trouver = (ms, id, prop) => ms.find((m) => m.id === id && m.prop === prop);

test("recolore fond, eau, terre, frontières et textes", () => {
  const ms = modificationsSombres([
    { id: "background", type: "background" },
    { id: "water", type: "fill" },
    { id: "landcover_wood", type: "fill" },
    { id: "boundary_country_outline", type: "line" },
    { id: "label_country", type: "symbol", layout: { "text-field": "{name}" } }
  ]);
  assert.equal(trouver(ms, "background", "background-color").valeur, COULEURS.espace);
  assert.equal(trouver(ms, "water", "fill-color").valeur, COULEURS.eau);
  assert.equal(trouver(ms, "landcover_wood", "fill-color").valeur, COULEURS.terre);
  assert.equal(trouver(ms, "boundary_country_outline", "line-color").valeur, COULEURS.frontiere);
  assert.equal(trouver(ms, "label_country", "text-color").valeur, COULEURS.texte);
});

test("masque les étiquettes de routes/POI mais pas les noms de pays ni de villes", () => {
  const ms = modificationsSombres([
    { id: "poi_r20", type: "symbol", layout: { "text-field": "{name}" } },
    { id: "highway-name-major", type: "symbol", layout: { "text-field": "{name}" } },
    { id: "label_city", type: "symbol", layout: { "text-field": "{name}" } }
  ]);
  assert.equal(trouver(ms, "poi_r20", "visibility").valeur, "none");
  assert.equal(trouver(ms, "highway-name-major", "visibility").valeur, "none");
  assert.equal(trouver(ms, "label_city", "visibility"), undefined);
  assert.ok(trouver(ms, "label_city", "text-color"));
});

test("masque relief et extrusions ; ignore les symboles sans texte (icônes)", () => {
  const ms = modificationsSombres([
    { id: "hillshade", type: "hillshade" },
    { id: "building-3d", type: "fill-extrusion" },
    { id: "icone", type: "symbol", layout: { "icon-image": "x" } }
  ]);
  assert.equal(trouver(ms, "hillshade", "visibility").valeur, "none");
  assert.equal(trouver(ms, "building-3d", "visibility").valeur, "none");
  assert.equal(ms.filter((m) => m.id === "icone").length, 0);
});
