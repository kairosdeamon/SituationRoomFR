import { test } from "node:test";
import assert from "node:assert/strict";
import { couleursParMesure, couverture, repartition, STATUT_COULEURS } from "../../src/lib/souverainete.mjs";

const ents = [{ id: "A", employes: 3000 }, { id: "B", employes: 1000 }, { id: "C" }];
const controle = {
  A: { statut: "france", statutSiege: "france", terminal: "capital-disperse" },
  B: { statut: "indetermine", statutSiege: "ue", terminal: "controle-non-consolide" }
};

test("répartition : nombres, effectifs pondérés, réserves ; entité sans contrôle calculé = indéterminé", () => {
  const c = repartition(ents, controle, "statut");
  assert.equal(c.france.n, 1);
  assert.equal(c.france.pctEffectif, 75);
  assert.equal(c.france.dontReserve, 1);
  assert.equal(c.indetermine.n, 2);
  const s = repartition(ents, controle, "statutSiege");
  assert.equal(s.ue.n, 1);
  assert.equal(s.ue.dontReserve, 1);
});

test("couverture = part des entités dont le statut est connu ; les deux mesures diffèrent", () => {
  assert.equal(couverture(repartition(ents, controle, "statut")), 33.3);
  assert.equal(couverture(repartition(ents, controle, "statutSiege")), 66.7);
});

test("couleurs par mesure : une couleur par entité, gris pour l'indéterminé", () => {
  const c = couleursParMesure(ents, controle, "siege");
  assert.equal(c.A, STATUT_COULEURS.france);
  assert.equal(c.B, STATUT_COULEURS.ue);
  assert.equal(c.C, STATUT_COULEURS.indetermine);
});
