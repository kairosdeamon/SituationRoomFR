"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { Badge } from "@codegouvfr/react-dsfr/Badge";
import { AppHeader, AppFooter } from "@/components/AppChrome";
import LayerPanel from "@/components/LayerPanel";
import { genererBriefing } from "@/components/Briefing";
import { formatCA, formatEffectif, formatSiren, urlAnnuaire, type Entreprise, type GraphData } from "@/lib/types";

const MapView = dynamic(() => import("@/components/MapView"), { ssr: false });
const GraphView = dynamic(() => import("@/components/GraphView"), { ssr: false });

export default function SituationClient({ data }: { data: GraphData }) {
  const [actives, setActives] = useState<Set<string>>(
    () => new Set(data.filieres.filter((f) => f.id !== "autre").map((f) => f.id))
  );
  const [vue, setVue] = useState<"carte" | "graphe">("graphe");
  const [selection, setSelection] = useState<Entreprise | null>(null);

  const toggle = useCallback(
    (id: string) =>
      setActives((prev) => {
        const next = new Set(prev);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        return next;
      }),
    []
  );

  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      if (ev.target instanceof HTMLInputElement || ev.target instanceof HTMLTextAreaElement) return;
      if (ev.metaKey || ev.ctrlKey || ev.altKey) return;
      if (ev.key.toLowerCase() === "c") setVue("carte");
      if (ev.key.toLowerCase() === "g") setVue("graphe");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const visibles = useMemo(
    () => data.entreprises.filter((e) => actives.has(e.filiere)),
    [data.entreprises, actives]
  );

  const briefing = useMemo(
    () => genererBriefing(visibles, data.relations.length),
    [visibles, data.relations.length]
  );

  return (
    <div style={{ minHeight: "100vh", background: "#161616" }}>
      <AppHeader />
      <div className="situation-room">
        <aside className="situation-room__panel">
          <span className="situation-room__badge">◈ Situation room</span>
          <div style={{ marginTop: "0.5rem" }}>
            <Badge noIcon severity="new">
              Mode démonstration
            </Badge>
          </div>
          <LayerPanel
            modeSombre
            filieres={data.filieres}
            entreprises={data.entreprises}
            actives={actives}
            onToggle={toggle}
          />
          <p style={{ fontSize: "0.8rem", color: "#929292", marginTop: "1rem" }}>
            Raccourcis : <kbd>C</kbd> carte · <kbd>G</kbd> graphe
          </p>
        </aside>

        <div className="situation-room__main">
          <div style={{ display: "flex", gap: "0.5rem", padding: "0.5rem 0.75rem", alignItems: "center" }}>
            <button
              onClick={() => setVue("graphe")}
              style={{
                background: vue === "graphe" ? "#5dc0cf" : "#242424",
                color: vue === "graphe" ? "#161616" : "#f6f6f6",
                border: "1px solid #5dc0cf",
                padding: "0.25rem 0.75rem",
                cursor: "pointer",
                fontFamily: "monospace"
              }}
            >
              GRAPHE
            </button>
            <button
              onClick={() => setVue("carte")}
              style={{
                background: vue === "carte" ? "#5dc0cf" : "#242424",
                color: vue === "carte" ? "#161616" : "#f6f6f6",
                border: "1px solid #5dc0cf",
                padding: "0.25rem 0.75rem",
                cursor: "pointer",
                fontFamily: "monospace"
              }}
            >
              CARTE
            </button>
            <span className="situation-room__badge" style={{ marginLeft: "auto" }}>
              {visibles.length} entités · {data.relations.length} liens
            </span>
          </div>

          {vue === "carte" ? (
            <MapView entreprises={data.entreprises} filieres={data.filieres} filieresActives={actives} />
          ) : (
            <GraphView
              entreprises={data.entreprises}
              filieres={data.filieres}
              relations={data.relations}
              filieresActives={actives}
              onSelection={setSelection}
            />
          )}
        </div>

        <aside className="situation-room__panel">
          {selection ? (
            <>
              <h2>{selection.nom}</h2>
              <p>{selection.secteur}</p>
              <ul style={{ listStyle: "none", padding: 0, lineHeight: 1.8, fontSize: "0.9rem" }}>
                <li>Effectif : {formatEffectif(selection.employes)}</li>
                <li>CA : {formatCA(selection.chiffreAffaires)}</li>
                <li>
                  SIREN :{" "}
                  {selection.siren ? (
                    <a href={urlAnnuaire(selection.siren)} target="_blank" rel="noreferrer" style={{ color: "#5dc0cf" }}>
                      {formatSiren(selection.siren)}
                    </a>
                  ) : (
                    "n/d"
                  )}
                </li>
                <li>NAF : {selection.naf ?? "n/d"}</li>
                <li>Filière : {data.filieres.find((f) => f.id === selection.filiere)?.nom ?? selection.filiere}</li>
              </ul>
              <a
                href={selection.wikidata}
                target="_blank"
                rel="noreferrer"
                style={{ color: "#5dc0cf" }}
              >
                Fiche Wikidata ↗
              </a>
            </>
          ) : (
            <>
              <h2>Briefing</h2>
              <div className="sr-briefing">{briefing}</div>
            </>
          )}
        </aside>
      </div>
      <AppFooter />
    </div>
  );
}
