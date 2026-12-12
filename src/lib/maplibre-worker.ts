import * as maplibregl from "maplibre-gl";

let configure = false;

/**
 * maplibre-gl 6 déduit l'URL de son worker de `import.meta.url` et exige du http(s) ;
 * une fois bundlé par Turbopack ce n'est pas le cas → « Worker failed to load ».
 * On fournit donc explicitement le worker, émis comme asset statique par le bundler
 * (le fichier est autonome, sans import relatif). À appeler côté navigateur uniquement.
 */
export function configurerWorkerMapLibre(): void {
  if (configure) return;
  const asset = new URL("maplibre-gl/dist/maplibre-gl-worker.mjs", import.meta.url);
  // garde-fou : maplibre refuse tout ce qui n'est pas http(s) absolu
  const url = /^https?:/.test(asset.href) ? asset.href : new URL(asset.pathname, window.location.origin).href;
  maplibregl.setWorkerUrl(url);
  configure = true;
}
