"use client";

import { useEffect, useMemo, useRef } from "react";
import Graph from "graphology";
import Sigma, { DEFAULT_STYLES } from "sigma";
import type { Attributes } from "graphology-types";
import type { Entreprise, Filiere, Relation } from "@/lib/types";

type Props = {
  entreprises: Entreprise[];
  filieres: Filiere[];
  relations: Relation[];
  filieresActives: Set<string>;
  onSelection?: (e: Entreprise | null) => void;
  /** Habillage console : étiquettes claires (Sigma les dessine en noir par défaut). */
  modeSombre?: boolean;
  /** Couleur par entité (lentille Contrôle / Siège) ; sans entrée, la couleur de la filière. */
  couleursEntites?: Record<string, string>;
};

/** Décalage pseudo-aléatoire stable dérivé de l'identifiant (le rendu ne « saute » plus à chaque filtre). */
function jitter(id: string, amplitude: number): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  return (((h >>> 0) % 10000) / 10000 - 0.5) * amplitude;
}

/**
 * Graphe des relations inter-entreprises rendu avec Sigma.js.
 * Positionnement : projection équirectangulaire des coordonnées de siège,
 * les nœuds sans coordonnée (filiales externes) sont placés autour de leur parent.
 */
export default function GraphView({ entreprises, filieres, relations, filieresActives, onSelection, modeSombre = false, couleursEntites }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const couleurParFiliere = useMemo(
    () => Object.fromEntries(filieres.map((f) => [f.id, f.couleur])),
    [filieres]
  );

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const visible = new Set(entreprises.filter((e) => filieresActives.has(e.filiere)).map((e) => e.id));

    const parId = new Map(entreprises.map((e) => [e.id, e]));
    const graph = new Graph({ multi: false, type: "directed" });

    for (const e of entreprises) {
      if (!visible.has(e.id)) continue;
      const x = e.longitude !== null ? (e.longitude as number) * 12 : 20 + jitter(e.id + "x", 60);
      const y = e.latitude !== null ? -(e.latitude as number) * 18 : -800 + jitter(e.id + "y", 60);
      graph.addNode(e.id, {
        label: e.nom,
        x,
        y,
        size: e.employes ? Math.max(4, Math.log2(e.employes) * 1.6) : 3,
        color: couleursEntites?.[e.id] ?? couleurParFiliere[e.filiere] ?? "#666666"
      });
    }

    for (const r of relations) {
      if (!r.interne) {
        if (!graph.hasNode(r.cible)) {
          const parent = parId.get(r.source);
          const visibleParent = parent && visible.has(parent.id);
          if (!visibleParent) continue;
          graph.addNode(r.cible, {
            label: r.cibleNom,
            x: (parent!.longitude ?? 0) * 12 + jitter(r.cible + "x", 8),
            y: -(parent!.latitude ?? 0) * 18 + jitter(r.cible + "y", 8),
            size: 3,
            color: "#858585"
          });
        }
      }
      if (graph.hasNode(r.source) && graph.hasNode(r.cible) && !graph.hasEdge(r.source, r.cible)) {
        graph.addDirectedEdge(r.source, r.cible, {
          color: r.type === "filiale" ? (modeSombre ? "#6b7b8c" : "#AAAAAA") : modeSombre ? "#8c8cff" : "#000091",
          size: 1,
          label: r.type
        });
      }
    }

    const renderer = new Sigma(graph, container, {
      styles: modeSombre
        ? {
            nodes: { ...DEFAULT_STYLES.nodes, labelColor: "#f6f6f6", backdropColor: "#242424" },
            edges: DEFAULT_STYLES.edges
          }
        : undefined,
      settings: {
        renderEdgeLabels: false,
        labelDensity: 0.6,
        labelGridCellSize: 90,
        minCameraRatio: 0.1,
        maxCameraRatio: 10
      }
    });

    renderer.on("clickNode", ({ node }) => {
      const e = parId.get(node);
      onSelection?.(e ?? null);
    });
    renderer.on("clickStage", () => onSelection?.(null));

    return () => renderer.kill();
  }, [entreprises, relations, filieresActives, couleurParFiliere, onSelection, modeSombre, couleursEntites]);

  return <div ref={containerRef} className="sr-graphe-conteneur" />;
}
