"use client";

import { useEffect, useMemo, useRef } from "react";
import * as maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { fondDePlan, POLICE_OSM } from "@/lib/fond-de-plan";
import { configurerWorkerMapLibre } from "@/lib/maplibre-worker";
import { formatSiren, urlAnnuaire, type Entreprise, type Filiere } from "@/lib/types";

type Props = {
  entreprises: Entreprise[];
  filieres: Filiere[];
  filieresActives: Set<string>;
};

const SOURCE = "entreprises";

const versGeoJSON = (points: Entreprise[]) => ({
  type: "FeatureCollection" as const,
  features: points.map((e) => ({
    type: "Feature" as const,
    geometry: { type: "Point" as const, coordinates: [e.longitude as number, e.latitude as number] },
    properties: {
      id: e.id,
      nom: e.nom,
      secteur: e.secteur,
      filiere: e.filiere,
      employes: e.employes ?? 0,
      siren: e.siren ?? "",
      naf: e.naf ?? ""
    }
  }))
});

/** Police des étiquettes : celle du style IGN s'il en déclare une, sinon celle du fallback OSM. */
function policeDuStyle(map: maplibregl.Map): string[] {
  for (const l of map.getStyle().layers ?? []) {
    const f = (l.layout as Record<string, unknown> | undefined)?.["text-font"];
    if (Array.isArray(f)) {
      const liste = f[0] === "literal" ? f[1] : f;
      if (Array.isArray(liste) && liste.every((x) => typeof x === "string")) return liste as string[];
    }
  }
  return POLICE_OSM;
}

/** Contenu du popup construit via le DOM : les libellés Wikidata ne sont jamais injectés en HTML. */
function contenuPopup(p: Record<string, unknown>): HTMLElement {
  const racine = document.createElement("div");
  const ligne = (texte: string, gras = false) => {
    const el = document.createElement(gras ? "strong" : "span");
    el.textContent = texte;
    racine.append(el, document.createElement("br"));
  };
  const lien = (href: string, texte: string) => {
    const a = document.createElement("a");
    a.href = href;
    a.target = "_blank";
    a.rel = "noreferrer";
    a.textContent = texte;
    return a;
  };
  ligne(String(p.nom), true);
  ligne(String(p.secteur));
  ligne(`Effectif : ${Number(p.employes).toLocaleString("fr-FR")}`);
  if (p.siren) ligne(`SIREN : ${formatSiren(String(p.siren))}${p.naf ? ` · NAF ${p.naf}` : ""}`);
  racine.append(lien(`https://www.wikidata.org/wiki/${p.id}`, "Fiche Wikidata"));
  if (p.siren) racine.append(" · ", lien(urlAnnuaire(String(p.siren)), "Annuaire des entreprises"));
  return racine;
}

/**
 * Carte des sièges d'entreprises (coordonnées Wikidata).
 * Fonds de plan : IGN Géoplateforme si NEXT_PUBLIC_IGN_KEY est définie, OSM sinon.
 * La carte est créée une fois ; le filtrage par filière ne fait que mettre à jour la source.
 */
export default function MapView({ entreprises, filieres, filieresActives }: Props) {
  const conteneur = useRef<HTMLDivElement>(null);
  const carte = useRef<maplibregl.Map | null>(null);
  const chargee = useRef(false);

  const points = useMemo(
    () => entreprises.filter((e) => e.latitude !== null && e.longitude !== null && filieresActives.has(e.filiere)),
    [entreprises, filieresActives]
  );
  const pointsRef = useRef(points);
  pointsRef.current = points;

  useEffect(() => {
    if (!conteneur.current) return;
    configurerWorkerMapLibre();
    const { style } = fondDePlan();
    const map = new maplibregl.Map({ container: conteneur.current, style, center: [2.6, 46.8], zoom: 5 });
    carte.current = map;
    chargee.current = false;
    map.addControl(new maplibregl.NavigationControl(), "bottom-right");

    map.on("load", () => {
      map.addSource(SOURCE, { type: "geojson", data: versGeoJSON(pointsRef.current) });

      const rayon = ["interpolate", ["linear"], ["sqrt", ["coalesce", ["get", "employes"], 0]], 70, 5, 800, 16];
      const couleur = ["match", ["get", "filiere"], ...filieres.flatMap((f) => [f.id, f.couleur]), "#666666"];
      map.addLayer({
        id: "entreprises-cercles",
        type: "circle",
        source: SOURCE,
        paint: {
          "circle-radius": rayon,
          "circle-color": couleur,
          "circle-stroke-color": "#ffffff",
          "circle-stroke-width": 1.5,
          "circle-opacity": 0.9
        }
      } as unknown as maplibregl.AddLayerObject);

      map.addLayer({
        id: "entreprises-labels",
        type: "symbol",
        source: SOURCE,
        minzoom: 7,
        layout: {
          "text-field": ["get", "nom"],
          "text-font": policeDuStyle(map),
          "text-size": 11,
          "text-offset": [0, 1.2],
          "text-anchor": "top"
        },
        paint: { "text-halo-color": "#ffffff", "text-halo-width": 1.5 }
      } as unknown as maplibregl.AddLayerObject);

      map.on("click", "entreprises-cercles", (ev: maplibregl.MapLayerMouseEvent) => {
        const p = ev.features?.[0]?.properties;
        if (!p) return;
        new maplibregl.Popup({ maxWidth: "300px" }).setLngLat(ev.lngLat).setDOMContent(contenuPopup(p)).addTo(map);
      });
      map.on("mouseenter", "entreprises-cercles", () => (map.getCanvas().style.cursor = "pointer"));
      map.on("mouseleave", "entreprises-cercles", () => (map.getCanvas().style.cursor = ""));
      chargee.current = true;
      // les filtres ont pu changer pendant le chargement du style
      (map.getSource(SOURCE) as maplibregl.GeoJSONSource).setData(versGeoJSON(pointsRef.current));
    });

    return () => {
      chargee.current = false;
      carte.current = null;
      map.remove();
    };
  }, [filieres]);

  useEffect(() => {
    if (!chargee.current || !carte.current) return;
    (carte.current.getSource(SOURCE) as maplibregl.GeoJSONSource | undefined)?.setData(versGeoJSON(points));
  }, [points]);

  return <div ref={conteneur} className="sr-carte-conteneur" />;
}
