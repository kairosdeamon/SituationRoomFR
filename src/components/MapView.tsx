"use client";

import { useEffect, useMemo } from "react";
import * as maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import type { Entreprise, Filiere } from "@/lib/types";

type Props = {
  entreprises: Entreprise[];
  filieres: Filiere[];
  filieresActives: Set<string>;
};

/**
 * Carte des établissements des entreprises (coordonnées de siège issues de Wikidata).
 * Fonds de plan : OpenStreetMap pour le squelette — à remplacer par les tuiles
 * vecteur de l'IGN Géoplateforme (service public, cf. docs/DATA.md).
 */
export default function MapView({ entreprises, filieres, filieresActives }: Props) {
  const points = useMemo(
    () =>
      entreprises.filter(
        (e) =>
          e.latitude !== null &&
          e.longitude !== null &&
          filieresActives.has(e.filiere)
      ),
    [entreprises, filieresActives]
  );

  useEffect(() => {
    const map = new maplibregl.Map({
      container: "sr-map",
      style: {
        version: 8,
        sources: {
          osm: {
            type: "raster",
            tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
            tileSize: 256,
            attribution: "© OpenStreetMap contributors"
          }
        },
        layers: [{ id: "fond", type: "raster", source: "osm" }]
      },
      center: [2.6, 46.8],
      zoom: 5
    });
    map.addControl(new maplibregl.NavigationControl(), "bottom-right");

    const geojson = {
      type: "FeatureCollection" as const,
      features: points.map((e) => ({
        type: "Feature" as const,
        geometry: {
          type: "Point" as const,
          coordinates: [e.longitude as number, e.latitude as number]
        },
        properties: {
          id: e.id,
          nom: e.nom,
          secteur: e.secteur,
          filiere: e.filiere,
          employes: e.employes ?? 0
        }
      }))
    };

    map.on("load", () => {
      map.addSource("entreprises", { type: "geojson", data: geojson });

      const rayon = [
        "interpolate",
        ["linear"],
        ["sqrt", ["coalesce", ["get", "employes"], 0]],
        70,
        5,
        800,
        16
      ];
      const couleur = [
        "match",
        ["get", "filiere"],
        ...filieres.flatMap((f) => [f.id, f.couleur]),
        "#666666"
      ];
      const couche = {
        id: "entreprises-cercles",
        type: "circle",
        source: "entreprises",
        paint: {
          "circle-radius": rayon,
          "circle-color": couleur,
          "circle-stroke-color": "#ffffff",
          "circle-stroke-width": 1.5,
          "circle-opacity": 0.9
        }
      } as unknown as maplibregl.AddLayerObject;
      map.addLayer(couche);

      map.addLayer({
        id: "entreprises-labels",
        type: "symbol",
        source: "entreprises",
        minzoom: 7,
        layout: {
          "text-field": ["get", "nom"],
          "text-font": ["Open Sans Bold", "Arial Unicode MS Bold"],
          "text-size": 11,
          "text-offset": [0, 1.2],
          "text-anchor": "top"
        },
        paint: {
          "text-halo-color": "#ffffff",
          "text-halo-width": 1.5
        }
      });

      map.on("click", "entreprises-cercles", (ev: maplibregl.MapLayerMouseEvent) => {
        const p = ev.features?.[0]?.properties;
        if (!p) return;
        new maplibregl.Popup({ maxWidth: "280px" })
          .setLngLat(ev.lngLat)
          .setHTML(
            `<strong>${p.nom}</strong><br/>
             ${p.secteur}<br/>
             Effectif : ${Number(p.employes).toLocaleString("fr-FR")}<br/>
             <a href="https://www.wikidata.org/wiki/${p.id}" target="_blank" rel="noreferrer">Fiche Wikidata</a>`
          )
          .addTo(map);
      });

      map.on("mouseenter", "entreprises-cercles", () => {
        map.getCanvas().style.cursor = "pointer";
      });
      map.on("mouseleave", "entreprises-cercles", () => {
        map.getCanvas().style.cursor = "";
      });
    });

    return () => map.remove();
  }, [points, filieres]);

  return <div id="sr-map" className="sr-carte-conteneur" />;
}
