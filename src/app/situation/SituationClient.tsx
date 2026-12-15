"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { Badge } from "@codegouvfr/react-dsfr/Badge";
import { AppHeader, AppFooter } from "@/components/AppChrome";
import LayerPanel from "@/components/LayerPanel";
import { genererBriefing } from "@/components/Briefing";
import PanneauSouverainete, { type Lentille } from "@/components/PanneauSouverainete";
import ChaineCapital from "@/components/ChaineCapital";
import { couleursParMesure } from "@/lib/souverainete.mjs";
import type { Controle } from "@/lib/enonces";
import { formatCA, formatEffectif, formatSiren, urlAnnuaire, type Entreprise, type GraphData, type LienCarte } from "@/lib/types";

const MapView = dynamic(() => import("@/components/MapView"), { ssr: false });
const GraphView = dynamic(() => import("@/components/GraphView"), { ssr: false });

type Props = {
  data: GraphData;
  /** Relations actives à dessiner (GET /api/enonces?surface=carte). */
  liensCarte: LienCarte[];
  controle: Record<string, Controle>;
};

const LENTILLES: Lentille[] = ["filiere", "controle", "siege"];

export default function SituationClient({ data, liensCarte, controle }: Props) {
  const [actives, setActives] = useState<Set<string>>(
    () => new Set(data.filieres.filter((f) => f.id !== "autre").map((f) => f.id))
  );
  const [vue, setVue] = useState<"carte" | "graphe">("carte");
  const [selection, setSelection] = useState<Entreprise | null>(null);
  const [globe, setGlobe] = useState(true);
  const [liens, setLiens] = useState(true);
  const [etiquettes, setEtiquettes] = useState(true);
  const [rotation, setRotation] = useState(true);
  const [recentrage, setRecentrage] = useState(0);
  const [lentille, setLentille] = useState<Lentille>("filiere");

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
      const k = ev.key.toLowerCase();
      if (k === "c") setVue("carte");
      if (k === "g") setVue("graphe");
      if (k === "p") setGlobe((v) => !v);
      if (k === "l") setLiens((v) => !v);
      if (k === "e") setEtiquettes((v) => !v);
      if (k === "s") setLentille((l) => LENTILLES[(LENTILLES.indexOf(l) + 1) % LENTILLES.length]);
      if (k === "r") {
        setRotation(false);
        setRecentrage((n) => n + 1);
      }
      if (ev.key === "Escape") setSelection(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const visibles = useMemo(
    () => data.entreprises.filter((e) => actives.has(e.filiere)),
    [data.entreprises, actives]
  );

  const nbLiensCarte = useMemo(() => {
    const ids = new Set(visibles.map((e) => e.id));
    return liensCarte.filter((l) => ids.has(l.sujet) && ids.has(l.cible)).length;
  }, [liensCarte, visibles]);

  const couleursEntites = useMemo(
    () => (lentille === "filiere" ? undefined : couleursParMesure(data.entreprises, controle, lentille)),
    [lentille, data.entreprises, controle]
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
          <PanneauSouverainete entreprises={visibles} controle={controle} lentille={lentille} onLentille={setLentille} />
          <h2 style={{ marginTop: "1.25rem" }}>Calques</h2>
          <ul style={{ listStyle: "none", padding: 0, margin: 0 }}>
            {[
              { id: "globe", label: "Globe 3D", etat: globe, bascule: () => setGlobe((v) => !v), compte: null as number | null },
              { id: "liens", label: "Liens entre entreprises", etat: liens, bascule: () => setLiens((v) => !v), compte: nbLiensCarte },
              { id: "etiquettes", label: "Étiquettes", etat: etiquettes, bascule: () => setEtiquettes((v) => !v), compte: null },
              { id: "rotation", label: "Rotation automatique", etat: rotation, bascule: () => setRotation((v) => !v), compte: null }
            ].map((c) => (
              <li key={c.id} className="sr-item-filiere">
                <label style={{ display: "flex", alignItems: "center", gap: "0.5rem", cursor: "pointer" }}>
                  <input type="checkbox" checked={c.etat} onChange={c.bascule} style={{ accentColor: "#5dc0cf" }} />
                  {c.label}
                </label>
                {c.compte !== null && <span className="situation-room__badge">{c.compte}</span>}
              </li>
            ))}
          </ul>
          <p style={{ fontSize: "0.8rem", color: "#929292", marginTop: "1rem", lineHeight: 1.8 }}>
            Raccourcis : <kbd>C</kbd> carte · <kbd>G</kbd> graphe · <kbd>P</kbd> globe/plat · <kbd>L</kbd> liens ·{" "}
            <kbd>E</kbd> étiquettes · <kbd>S</kbd> lentille · <kbd>R</kbd> recentrer · <kbd>Échap</kbd> désélectionner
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
              {visibles.length} entités · {nbLiensCarte} liens actifs
            </span>
          </div>

          {vue === "carte" ? (
            <MapView
              mode="situation"
              entreprises={data.entreprises}
              filieres={data.filieres}
              liensCarte={liensCarte}
              couleursEntites={couleursEntites}
              filieresActives={actives}
              globe={globe}
              liens={liens}
              etiquettes={etiquettes}
              rotation={rotation}
              recentrage={recentrage}
              onSelection={setSelection}
              onRotationChange={setRotation}
            />
          ) : (
            <GraphView
              entreprises={data.entreprises}
              filieres={data.filieres}
              relations={data.relations}
              filieresActives={actives}
              onSelection={setSelection}
              couleursEntites={couleursEntites}
              modeSombre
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
              <ChaineCapital id={selection.id} />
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
