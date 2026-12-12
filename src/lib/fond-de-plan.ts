import type { StyleSpecification } from "maplibre-gl";

/** Style vectoriel Plan IGN publié par la Géoplateforme (service public, tuiles pbf). */
export const STYLE_IGN =
  "https://data.geopf.fr/annexes/ressources/vectorTiles/styles/PLAN.IGN/standard.json";

/** Polices servies par le serveur de glyphes de démonstration MapLibre (fallback OSM). */
export const GLYPHES_OSM = "https://demotiles.maplibre.org/font/{fontstack}/{range}.pbf";
export const POLICE_OSM = ["Open Sans Regular", "Arial Unicode MS Regular"];

const STYLE_OSM: StyleSpecification = {
  version: 8,
  glyphs: GLYPHES_OSM,
  sources: {
    osm: {
      type: "raster",
      tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
      tileSize: 256,
      maxzoom: 19,
      attribution: "© OpenStreetMap contributors"
    }
  },
  layers: [{ id: "fond", type: "raster", source: "osm" }]
};

/**
 * Fond de plan : IGN quand NEXT_PUBLIC_IGN_KEY est renseignée, OSM sinon.
 * Le build et la preview fonctionnent sans clé (cf. .env.example).
 */
export function fondDePlan(): { style: string | StyleSpecification; fournisseur: "ign" | "osm" } {
  const cle = process.env.NEXT_PUBLIC_IGN_KEY;
  return cle && cle.trim() !== ""
    ? { style: STYLE_IGN, fournisseur: "ign" }
    : { style: STYLE_OSM, fournisseur: "osm" };
}

/** Tuiles raster sombres du fond « situation room » (surchargeables : NEXT_PUBLIC_FOND_SOMBRE_URL). */
const TUILES_SOMBRES =
  process.env.NEXT_PUBLIC_FOND_SOMBRE_URL || "https://basemaps.cartocdn.com/dark_nolabels/{z}/{x}/{y}.png";

/**
 * Fond sombre en projection globe pour la situation room : sources raster sans étiquettes
 * (les étiquettes sont les nôtres), ciel/atmosphère, glyphes pour nos propres textes.
 */
export function fondSombre(): StyleSpecification {
  return {
    version: 8,
    glyphs: GLYPHES_OSM,
    projection: { type: "globe" },
    sky: {
      "sky-color": "#05080c",
      "horizon-color": "#1d5a66",
      "fog-color": "#05080c",
      "sky-horizon-blend": 0.6,
      "horizon-fog-blend": 0.6,
      "fog-ground-blend": 0.4,
      "atmosphere-blend": ["interpolate", ["linear"], ["zoom"], 0, 1, 5, 1, 7, 0]
    },
    sources: {
      sombre: {
        type: "raster",
        tiles: [TUILES_SOMBRES],
        tileSize: 256,
        maxzoom: 18,
        attribution: "© OpenStreetMap contributors © CARTO"
      }
    },
    layers: [
      { id: "espace", type: "background", paint: { "background-color": "#05080c" } },
      { id: "fond-sombre", type: "raster", source: "sombre" }
    ]
  };
}
