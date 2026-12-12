/**
 * Habillage sombre « console » appliqué à un style MapLibre open source (OpenFreeMap/OpenMapTiles,
 * ou le style de démonstration MapLibre). On ne connaît pas à l'avance les identifiants de couches :
 * on recolore par type de couche et par mots-clés dans l'identifiant, ce qui reste valable d'un style à l'autre.
 */

export type Modification = { id: string; type: "paint" | "layout"; prop: string; valeur: string };

export type CoucheMinimale = { id: string; type: string; layout?: Record<string, unknown> };

export const COULEURS = {
  espace: "#05080c",
  terre: "#0b1117",
  eau: "#0a1e29",
  batiment: "#10171e",
  frontiere: "#2f6f7e",
  route: "#141c24",
  texte: "#8fa3ad",
  halo: "#05080c"
} as const;

/** Étiquettes de détail inutiles (et bruyantes) sur un globe : routes, POI, transports… */
const MASQUEES = /poi|road|highway|shield|housenumber|aero|airport|waterway|transit|rail|ferry|oneway|tunnel|bridge/i;

export const CIEL = {
  "sky-color": "#05080c",
  "horizon-color": "#1d5a66",
  "fog-color": "#05080c",
  "sky-horizon-blend": 0.6,
  "horizon-fog-blend": 0.6,
  "fog-ground-blend": 0.4,
  "atmosphere-blend": ["interpolate", ["linear"], ["zoom"], 0, 1, 5, 1, 7, 0]
};

export function modificationsSombres(couches: CoucheMinimale[]): Modification[] {
  const m: Modification[] = [];
  for (const l of couches) {
    const id = l.id.toLowerCase();
    if (l.type === "background") {
      m.push({ id: l.id, type: "paint", prop: "background-color", valeur: COULEURS.espace });
    } else if (l.type === "fill") {
      const c = /water|ocean|sea|lake/.test(id) ? COULEURS.eau : /building/.test(id) ? COULEURS.batiment : COULEURS.terre;
      m.push({ id: l.id, type: "paint", prop: "fill-color", valeur: c });
      m.push({ id: l.id, type: "paint", prop: "fill-outline-color", valeur: c });
    } else if (l.type === "line") {
      const c = /boundary|admin|border|countr|state|coast/.test(id) ? COULEURS.frontiere : /water|river|stream/.test(id) ? COULEURS.eau : COULEURS.route;
      m.push({ id: l.id, type: "paint", prop: "line-color", valeur: c });
    } else if (l.type === "symbol" && l.layout && "text-field" in l.layout) {
      if (MASQUEES.test(id)) {
        m.push({ id: l.id, type: "layout", prop: "visibility", valeur: "none" });
      } else {
        m.push({ id: l.id, type: "paint", prop: "text-color", valeur: COULEURS.texte });
        m.push({ id: l.id, type: "paint", prop: "text-halo-color", valeur: COULEURS.halo });
      }
    } else if (l.type === "hillshade" || l.type === "fill-extrusion" || l.type === "heatmap") {
      m.push({ id: l.id, type: "layout", prop: "visibility", valeur: "none" });
    }
  }
  return m;
}
