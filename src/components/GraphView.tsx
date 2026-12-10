"use client";

import { useEffect, useMemo, useRef } from "react";
import Graph from "graphology";
import Sigma from "sigma";
import type { Attributes } from "graphology-types";
import type { Entreprise, Filiere, Relation } from "@/lib/types";

type Props = {
  entreprises: Entreprise[];
  filieres: Filiere[];
  relations: Relation[];
  filieresActives: Set<string>;
  onSelection?: (e: Entreprise | null) => void;
};

/**
 * Graphe des relations inter-entreprises rendu avec Sigma.js.
 * Positionnement : projection équirectangulaire des coordonnées de siège,
 * les nœuds sans coordonnée (filiales externes) sont placés autour de leur parent.
 */
export default function GraphView({ entreprises, filieres, relations, filieresActives, onSelection }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const couleurParFiliere = useMemo(
    () => Object.fromEntries(filieres.map((f) => [f.id, f.couleur])),
    [filieres]
  );

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const visible = new Set(entreprises.filter((e) => filieresActives.has(e.filiere)).map((e) => e.id));

    const graph = new Graph({ multi: false, type: "directed" });

    for (const e of entreprises) {
      if (!visible.has(e.id)) continue;
      const x = e.longitude !== null ? (e.longitude as number) * 12 : Math.random() * 60 - 20;
      const y = e.latitude !== null ? -(e.latitude as number) * 18 : Math.random() * 60;
      graph.addNode(e.id, {
        label: e.nom,
        x,
        y,
        size: e.employes ? Math.max(4, Math.log2(e.employes) * 1.6) : 3,
        color: couleurParFiliere[e.filiere] ?? "#666666"
      });
    }

    for (const r of relations) {
      if (!r.interne) {
        if (!graph.hasNode(r.cible)) {
          const parent = entreprises.find((e) => e.id === r.source);
          const visibleParent = parent && visible.has(parent.id);
          if (!visibleParent) continue;
          graph.addNode(r.cible, {
            label: r.cibleNom,
            x: (parent!.longitude ?? 0) * 12 + Math.random() * 8 - 4,
            y: -(parent!.latitude ?? 0) * 18 + Math.random() * 8 - 4,
            size: 3,
            color: "#858585"
          });
        }
      }
      if (graph.hasNode(r.source) && graph.hasNode(r.cible) && !graph.hasEdge(r.source, r.cible)) {
        graph.addDirectedEdge(r.source, r.cible, {
          color: r.type === "filiale" ? "#AAAAAA" : "#000091",
          size: 1,
          label: r.type
        });
      }
    }

    const renderer = new Sigma(graph, container, {
      settings: {
        renderEdgeLabels: false,
        labelDensity: 0.6,
        labelGridCellSize: 90,
        minCameraRatio: 0.1,
        maxCameraRatio: 10
      }
    });

    renderer.on("clickNode", ({ node }) => {
      const e = entreprises.find((x) => x.id === node);
      onSelection?.(e ?? null);
    });
    renderer.on("clickStage", () => onSelection?.(null));

    return () => renderer.kill();
  }, [entreprises, relations, filieresActives, couleurParFiliere, onSelection]);

  return <div ref={containerRef} className="sr-graphe-conteneur" />;
}
