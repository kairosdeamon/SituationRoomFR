"use client";

import { useEffect, useMemo, useRef } from "react";
import * as maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { fondDePlan, POLICE_OSM, STYLE_GLOBE_SECOURS, STYLE_GLOBE_URL } from "@/lib/fond-de-plan";
import { arcGrandCercle } from "@/lib/geo";
import { configurerWorkerMapLibre } from "@/lib/maplibre-worker";
import { CIEL, modificationsSombres } from "@/lib/style-sombre";
import { formatSiren, urlAnnuaire, type Entreprise, type Filiere, type LienCarte } from "@/lib/types";

type Props = {
  entreprises: Entreprise[];
  filieres: Filiere[];
  filieresActives: Set<string>;
  /** « analyse » : carte plane sobre (DSFR) ; « situation » : globe sombre type console. */
  mode?: "analyse" | "situation";
  /** Relations ACTIVES à dessiner (GET /api/enonces?surface=carte) : l'historique n'est jamais tracé. */
  liensCarte?: LienCarte[];
  /** Couleur par entité (lentille Contrôle / Siège) ; sans entrée, la couleur de la filière. */
  couleursEntites?: Record<string, string>;
  globe?: boolean;
  liens?: boolean;
  etiquettes?: boolean;
  rotation?: boolean;
  /** Incrémenter pour recentrer la vue sur la France. */
  recentrage?: number;
  onSelection?: (e: Entreprise | null) => void;
  onRotationChange?: (actif: boolean) => void;
};

const SOURCE = "entreprises";
const SOURCE_LIENS = "liens";
const FRANCE = { center: [2.6, 46.8] as [number, number] };

const versGeoJSON = (points: Entreprise[], couleurs: Record<string, string> = {}) => ({
  type: "FeatureCollection" as const,
  features: points.map((e) => ({
    type: "Feature" as const,
    geometry: { type: "Point" as const, coordinates: [e.longitude as number, e.latitude as number] },
    properties: {
      id: e.id,
      nom: e.nom,
      secteur: e.secteur,
      filiere: e.filiere,
      couleur: couleurs[e.id] ?? "",
      employes: e.employes ?? 0,
      siren: e.siren ?? "",
      naf: e.naf ?? ""
    }
  }))
});

/** Famille visuelle d'un lien : un capital qui contrôle, une participation, un approvisionnement, un partenariat. */
const familleDe = (l: LienCarte) =>
  l.categorie === "capital" ? (l.type === "participation" ? "participation" : "controle") : l.categorie;

/** Arcs de grand cercle entre les sièges d'entités du jeu de données (les nœuds externes n'ont pas de coordonnées). */
function versArcs(entreprises: Entreprise[], liens: LienCarte[], actives: Set<string>) {
  const parId = new Map(entreprises.map((e) => [e.id, e]));
  const ok = (e?: Entreprise): e is Entreprise =>
    !!e && e.latitude !== null && e.longitude !== null && actives.has(e.filiere);
  return {
    type: "FeatureCollection" as const,
    features: liens.flatMap((l) => {
      const a = parId.get(l.sujet);
      const b = parId.get(l.cible);
      if (!ok(a) || !ok(b)) return [];
      return [{
        type: "Feature" as const,
        properties: { famille: familleDe(l) },
        geometry: {
          type: "LineString" as const,
          coordinates: arcGrandCercle([a.longitude as number, a.latitude as number], [b.longitude as number, b.latitude as number])
        }
      }];
    })
  };
}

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
 * - mode « analyse » : fond IGN (NEXT_PUBLIC_IGN_KEY) ou OSM, projection plane.
 * - mode « situation » : globe sombre, étiquettes, arcs entre entreprises liées, rotation douce.
 * La carte est créée une fois ; filtres et calques ne font que mettre à jour sources et propriétés.
 */
export default function MapView({
  entreprises, filieres, filieresActives, mode = "analyse", liensCarte = [], couleursEntites = {},
  globe = true, liens = true, etiquettes = true, rotation = false, recentrage = 0,
  onSelection, onRotationChange
}: Props) {
  const conteneur = useRef<HTMLDivElement>(null);
  const carte = useRef<maplibregl.Map | null>(null);
  const chargee = useRef(false);
  const situation = mode === "situation";

  const points = useMemo(
    () => entreprises.filter((e) => e.latitude !== null && e.longitude !== null && filieresActives.has(e.filiere)),
    [entreprises, filieresActives]
  );
  const arcs = useMemo(() => versArcs(entreprises, liensCarte, filieresActives), [entreprises, liensCarte, filieresActives]);

  // dernières valeurs lisibles depuis les handlers sans recréer la carte
  const etat = useRef({ points, arcs, entreprises, globe, liens, etiquettes, couleurs: couleursEntites, onSelection, onRotationChange });
  etat.current = { points, arcs, entreprises, globe, liens, etiquettes, couleurs: couleursEntites, onSelection, onRotationChange };

  useEffect(() => {
    if (!conteneur.current) return;
    configurerWorkerMapLibre();
    const style = situation ? STYLE_GLOBE_URL : fondDePlan().style;
    const map = new maplibregl.Map({
      container: conteneur.current,
      style,
      center: FRANCE.center,
      zoom: situation ? 2.6 : 5,
      attributionControl: { compact: true }
    });
    carte.current = map;
    chargee.current = false;
    map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), "bottom-right");

    const arreterRotation = () => etat.current.onRotationChange?.(false);
    for (const ev of ["mousedown", "touchstart", "wheel"] as const) map.on(ev, arreterRotation);

    // Si le fond principal est injoignable avant son chargement, repli sur le style de démonstration MapLibre.
    let styleCharge = false;
    let secoursUtilise = false;
    map.on("error", (ev) => {
      if (!situation || styleCharge || secoursUtilise) return;
      secoursUtilise = true;
      console.warn("Fond du globe indisponible, repli sur le style de démonstration MapLibre.", ev.error);
      map.setStyle(STYLE_GLOBE_SECOURS);
    });

    // Installé à chaque chargement de style (le repli ci-dessus recharge un style : nos couches sont à remettre).
    map.on("style.load", () => {
      styleCharge = true;
      if (map.getSource(SOURCE)) return;
      if (situation) {
        for (const m of modificationsSombres(map.getStyle().layers as never)) {
          try {
            if (m.type === "paint") map.setPaintProperty(m.id, m.prop as never, m.valeur as never);
            else map.setLayoutProperty(m.id, m.prop as never, m.valeur as never);
          } catch {
            /* propriété non applicable à cette couche : on l'ignore */
          }
        }
        map.setSky(CIEL as unknown as Parameters<maplibregl.Map["setSky"]>[0]);
      }
      map.addSource(SOURCE, { type: "geojson", data: versGeoJSON(etat.current.points, etat.current.couleurs) });
      map.addSource(SOURCE_LIENS, { type: "geojson", data: etat.current.arcs });

      const rayon = ["interpolate", ["linear"], ["sqrt", ["coalesce", ["get", "employes"], 0]], 70, 5, 800, 16];
      const parFiliere = ["match", ["get", "filiere"], ...filieres.flatMap((f) => [f.id, f.couleur]), "#666666"];
      // lentille Contrôle / Siège : la couleur calculée de l'entité prime sur celle de la filière
      const couleur = ["case", ["!=", ["get", "couleur"], ""], ["get", "couleur"], parFiliere];

      if (situation) {
        map.addLayer({
          id: "liens-arcs",
          type: "line",
          source: SOURCE_LIENS,
          layout: { visibility: etat.current.liens ? "visible" : "none", "line-cap": "round" },
          paint: {
            "line-color": ["match", ["get", "famille"], "participation", "#ffb454", "approvisionnement", "#c58cff", "partenariat", "#a0a0a0", "#5dc0cf"],
            "line-width": 1.4,
            "line-opacity": 0.75
          }
        } as unknown as maplibregl.AddLayerObject);
        map.addLayer({
          id: "entreprises-halo",
          type: "circle",
          source: SOURCE,
          paint: { "circle-radius": ["*", rayon, 2], "circle-color": couleur, "circle-opacity": 0.18, "circle-blur": 1 }
        } as unknown as maplibregl.AddLayerObject);
      }

      map.addLayer({
        id: "entreprises-cercles",
        type: "circle",
        source: SOURCE,
        paint: {
          "circle-radius": rayon,
          "circle-color": couleur,
          "circle-stroke-color": situation ? "#05080c" : "#ffffff",
          "circle-stroke-width": 1.5,
          "circle-opacity": 0.92
        }
      } as unknown as maplibregl.AddLayerObject);

      map.addLayer({
        id: "entreprises-labels",
        type: "symbol",
        source: SOURCE,
        minzoom: situation ? 2.8 : 7,
        layout: {
          visibility: etat.current.etiquettes ? "visible" : "none",
          "text-field": ["get", "nom"],
          "text-font": policeDuStyle(map),
          "text-size": 11,
          "text-offset": [0, 1.2],
          "text-anchor": "top",
          "symbol-sort-key": ["-", 0, ["get", "employes"]] // les plus grosses entreprises d'abord
        },
        paint: {
          "text-color": situation ? "#f6f6f6" : "#161616",
          "text-halo-color": situation ? "#05080c" : "#ffffff",
          "text-halo-width": 1.5
        }
      } as unknown as maplibregl.AddLayerObject);

      if (situation) map.setProjection({ type: etat.current.globe ? "globe" : "mercator" });
      chargee.current = true;
      // les filtres ont pu changer pendant le chargement du style
      (map.getSource(SOURCE) as maplibregl.GeoJSONSource).setData(versGeoJSON(etat.current.points, etat.current.couleurs));
      (map.getSource(SOURCE_LIENS) as maplibregl.GeoJSONSource).setData(etat.current.arcs);
    });

    // Enregistrés une fois : un changement de style (repli) ne les duplique pas.
    map.on("click", (ev: maplibregl.MapMouseEvent) => {
      if (!map.getLayer("entreprises-cercles")) return;
      const f = map.queryRenderedFeatures(ev.point, { layers: ["entreprises-cercles"] })[0];
      if (!f) return etat.current.onSelection?.(null);
      const p = f.properties as Record<string, unknown>;
      etat.current.onSelection?.(etat.current.entreprises.find((e) => e.id === p.id) ?? null);
      new maplibregl.Popup({ maxWidth: "300px", className: situation ? "sr-popup-hud" : "sr-popup-clair" })
        .setLngLat(ev.lngLat)
        .setDOMContent(contenuPopup(p))
        .addTo(map);
    });
    map.on("mouseenter", "entreprises-cercles", () => (map.getCanvas().style.cursor = "pointer"));
    map.on("mouseleave", "entreprises-cercles", () => (map.getCanvas().style.cursor = ""));

    return () => {
      chargee.current = false;
      carte.current = null;
      map.remove();
    };
  }, [filieres, situation]);

  useEffect(() => {
    if (!chargee.current || !carte.current) return;
    (carte.current.getSource(SOURCE) as maplibregl.GeoJSONSource | undefined)?.setData(versGeoJSON(points, couleursEntites));
    (carte.current.getSource(SOURCE_LIENS) as maplibregl.GeoJSONSource | undefined)?.setData(arcs);
  }, [points, arcs, couleursEntites]);

  useEffect(() => {
    const map = carte.current;
    if (!chargee.current || !map || !situation) return;
    map.setProjection({ type: globe ? "globe" : "mercator" });
  }, [globe, situation]);

  useEffect(() => {
    const map = carte.current;
    if (!chargee.current || !map) return;
    if (map.getLayer("liens-arcs")) map.setLayoutProperty("liens-arcs", "visibility", liens ? "visible" : "none");
    if (map.getLayer("entreprises-labels")) map.setLayoutProperty("entreprises-labels", "visibility", etiquettes ? "visible" : "none");
  }, [liens, etiquettes]);

  useEffect(() => {
    if (recentrage > 0 && carte.current) carte.current.flyTo({ center: FRANCE.center, zoom: situation ? 4 : 5, duration: 1500 });
  }, [recentrage, situation]);

  // rotation douce du globe tant que l'utilisateur n'a pas touché la carte
  useEffect(() => {
    if (!situation || !rotation || !globe) return;
    let actif = true;
    let raf = 0;
    const tick = () => {
      const map = carte.current;
      if (actif && map && chargee.current && !map.isMoving() && map.getZoom() < 4) {
        const c = map.getCenter();
        map.setCenter([c.lng + 0.08, c.lat]);
      }
      if (actif) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      actif = false;
      cancelAnimationFrame(raf);
    };
  }, [situation, rotation, globe]);

  return <div ref={conteneur} className="sr-carte-conteneur" />;
}
