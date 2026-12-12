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

/**
 * Fond du globe « situation room » : 100 % open source (MapLibre + OpenFreeMap, données OpenStreetMap, schéma OpenMapTiles).
 * Aucune clé. Le style est recoloré en sombre côté client (cf. style-sombre.ts).
 * Surchargeable : NEXT_PUBLIC_FOND_GLOBE_STYLE_URL (autre style MapLibre, par exemple auto-hébergé).
 */
export const STYLE_GLOBE_URL =
  process.env.NEXT_PUBLIC_FOND_GLOBE_STYLE_URL || "https://tiles.openfreemap.org/styles/positron";

/** Style de démonstration du projet MapLibre (pays uniquement), utilisé si le fond principal est injoignable. */
export const STYLE_GLOBE_SECOURS = "https://demotiles.maplibre.org/style.json";
