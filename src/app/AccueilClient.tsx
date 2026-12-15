"use client";

import { useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { Button } from "@codegouvfr/react-dsfr/Button";
import { Badge } from "@codegouvfr/react-dsfr/Badge";
import { CallOut } from "@codegouvfr/react-dsfr/CallOut";
import { Table } from "@codegouvfr/react-dsfr/Table";
import { AppHeader, AppFooter } from "@/components/AppChrome";
import LayerPanel from "@/components/LayerPanel";
import { genererBriefing } from "@/components/Briefing";
import { formatCA, formatEffectif, formatSiren, urlAnnuaire, type GraphData, type RepartitionStatut, type SouveraineteData } from "@/lib/types";

const MapView = dynamic(() => import("@/components/MapView"), {
  ssr: false,
  loading: () => <div className="sr-carte-conteneur" style={{ display: "grid", placeItems: "center" }}>Chargement de la carte…</div>
});

const resume = (r?: RepartitionStatut) =>
  r ? `FR ${r.france?.pctN ?? 0} % · UE ${r.ue?.pctN ?? 0} % · hors UE ${r["hors-ue"]?.pctN ?? 0} % · indéterminé ${r.indetermine?.pctN ?? 0} %` : "n/d";

export default function AccueilClient({ data, souverainete }: { data: GraphData; souverainete: SouveraineteData | null }) {
  const [actives, setActives] = useState<Set<string>>(
    () => new Set(data.filieres.filter((f) => f.id !== "autre").map((f) => f.id))
  );

  const toggle = (id: string) =>
    setActives((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const visibles = useMemo(
    () => data.entreprises.filter((e) => actives.has(e.filiere)),
    [data.entreprises, actives]
  );

  const rapproches = useMemo(() => data.entreprises.filter((e) => e.siren).length, [data.entreprises]);

  const lignes = useMemo(
    () =>
      [...visibles]
        .sort((a, b) => (b.employes ?? 0) - (a.employes ?? 0))
        .slice(0, 15)
        .map((e) => [
          e.nom,
          e.secteur,
          formatEffectif(e.employes),
          formatCA(e.chiffreAffaires),
          e.siren ? (
            <a key={`siren-${e.id}`} href={urlAnnuaire(e.siren)} target="_blank" rel="noreferrer">
              {formatSiren(e.siren)}
            </a>
          ) : (
            "n/d"
          ),
          e.naf ?? "n/d",
          <a key={e.id} href={e.wikidata} target="_blank" rel="noreferrer">
            {e.id}
          </a>
        ]),
    [visibles]
  );

  const headers = ["Entreprise", "Secteur (Wikidata)", "Effectif", "Chiffre d'affaires", "SIREN", "NAF", "ID"];

  return (
    <>
      <AppHeader />
      <main role="main" id="main" style={{ maxWidth: 1200, margin: "0 auto", padding: "0 1rem 3rem" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", flexWrap: "wrap", gap: "1rem", marginTop: "1.5rem" }}>
          <h1 style={{ marginBottom: 0 }}>Vue analyse</h1>
          <Button linkProps={{ href: "/situation" }} iconId="fr-icon-eye-line">
            Ouvrir la situation room
          </Button>
        </div>

        <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap", margin: "1rem 0" }}>
          <Badge severity="info" noIcon>{data.entreprises.length} entreprises</Badge>
          <Badge severity="info" noIcon>{data.relations.length} relations</Badge>
          <Badge severity="info" noIcon>{data.filieres.length - 1} filières</Badge>
          <Badge severity="info" noIcon>{rapproches} / {data.entreprises.length} rapprochées Sirene</Badge>
          <Badge noIcon>Sources : Wikidata (CC0) · Recherche d&apos;Entreprises (Sirene)</Badge>
        </div>

        <CallOut
          iconId="fr-icon-information-line"
          title="Jeu de données d'amorçage"
        >
          Les entités et relations affichées proviennent d'un extrait SPARQL de Wikidata
          (effectifs, chiffres d'affaires, coordonnées de siège, filiales). Les données sont
          régénérées via <code>npm run data:fetch</code>. Le pipeline complet (Sirene, INPI,
          extraction LLM fournisseurs/technologies) est décrit dans la roadmap.
        </CallOut>

        <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) 280px", gap: "1.5rem", alignItems: "start" }}>
          <MapView entreprises={data.entreprises} filieres={data.filieres} filieresActives={actives} />
          <aside>
            <LayerPanel filieres={data.filieres} entreprises={data.entreprises} actives={actives} onToggle={toggle} />
          </aside>
        </div>

        <section style={{ marginTop: "2rem" }}>
          <h2>Principaux employeurs de la sélection</h2>
          <Table headers={headers} data={lignes} fixed={false} />
        </section>

        <section style={{ marginTop: "2rem" }}>
          <h2>Souveraineté par filière</h2>
          {souverainete ? (
            <>
              <Table
                caption="Qui contrôle, et où est le siège du groupe tête ? Répartition en nombre d'entités ; l'indéterminé est toujours affiché."
                headers={["Filière", "Entités", "Contrôle", "Siège du groupe tête", "Couverture (contrôle / siège)"]}
                data={[souverainete.global, ...souverainete.parFiliere].map((f, i) => [
                  i === 0 ? "Ensemble" : f.nom,
                  f.n,
                  resume(f.parStatut),
                  resume(f.parStatutSiege),
                  `${f.couverturePct} % / ${f.couvertureSiegePct} %`
                ])}
                fixed={false}
              />
              <p className="fr-hint-text">
                « Siège » ne dit pas qui contrôle : un capital dispersé, des personnes physiques ou des entités sans comptes consolidés
                gardent une réserve. Sources : GLEIF (niveau 2), Wikidata, Sirene. Calculé le {souverainete.calculeLe}.
              </p>
            </>
          ) : (
            <p className="fr-hint-text">Souveraineté non calculée ou obsolète : lancer <code>npm run data:controle</code>.</p>
          )}
        </section>

        <section style={{ marginTop: "2rem" }}>
          <h2>Briefing</h2>
          <CallOut iconId="fr-icon-flashlight-line" title="Synthèse automatique du jeu courant">
            <span style={{ whiteSpace: "pre-line" }}>{genererBriefing(visibles, data.relations.length)}</span>
          </CallOut>
        </section>
      </main>
      <AppFooter />
    </>
  );
}
