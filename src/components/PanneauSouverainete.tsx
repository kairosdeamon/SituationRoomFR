"use client";

import { useMemo } from "react";
import { couverture, MESURES, repartition, STATUT_COULEURS, STATUT_LIBELLES } from "@/lib/souverainete.mjs";
import type { Controle } from "@/lib/enonces";
import type { Entreprise } from "@/lib/types";

export type Lentille = "filiere" | "controle" | "siege";

type Props = {
  entreprises: Entreprise[];
  controle: Record<string, Controle>;
  lentille: Lentille;
  onLentille: (l: Lentille) => void;
};

const OPTIONS: { id: Lentille; label: string }[] = [
  { id: "filiere", label: "Filières" },
  { id: "controle", label: "Contrôle" },
  { id: "siege", label: "Siège" }
];

function Barre({ titre, question, rep, couv }: { titre: string; question: string; rep: ReturnType<typeof repartition>; couv: number }) {
  const total = Object.values(rep).reduce((a, r) => a + r.n, 0);
  return (
    <div className="sr-mesure">
      <div className="sr-mesure__titre">{titre}</div>
      <div className="sr-mesure__question">{question}</div>
      <div className="sr-barre" role="img" aria-label={`${titre} : ` + Object.entries(rep).map(([k, v]) => `${STATUT_LIBELLES[k as keyof typeof STATUT_LIBELLES]} ${v.n}`).join(", ")}>
        {Object.entries(rep).map(([k, v]) =>
          v.n ? (
            <span
              key={k}
              style={{ width: `${(v.n / Math.max(total, 1)) * 100}%`, background: STATUT_COULEURS[k as keyof typeof STATUT_COULEURS] }}
              title={`${STATUT_LIBELLES[k as keyof typeof STATUT_LIBELLES]} : ${v.n} entités (${v.pctEffectif} % des effectifs), dont ${v.dontReserve} avec réserve`}
            />
          ) : null
        )}
      </div>
      <div className="sr-mesure__couv">Couverture : {couv} %</div>
    </div>
  );
}

/** Lentille « Contrôle » : deux mesures côte à côte (qui contrôle / où est le siège) et choix de la coloration. */
export default function PanneauSouverainete({ entreprises, controle, lentille, onLentille }: Props) {
  const aucune = Object.keys(controle).length === 0;
  const { rc, rs } = useMemo(
    () => ({ rc: repartition(entreprises, controle, MESURES.controle.champ), rs: repartition(entreprises, controle, MESURES.siege.champ) }),
    [entreprises, controle]
  );
  return (
    <div style={{ marginTop: "1.25rem" }}>
      <h2>Lentille</h2>
      <div role="radiogroup" aria-label="Coloration des entités" style={{ display: "flex", gap: "0.25rem", flexWrap: "wrap" }}>
        {OPTIONS.map((o) => (
          <button
            key={o.id}
            role="radio"
            aria-checked={lentille === o.id}
            onClick={() => onLentille(o.id)}
            className={`sr-bouton-lentille${lentille === o.id ? " sr-bouton-lentille--actif" : ""}`}
          >
            {o.label}
          </button>
        ))}
      </div>
      {aucune ? (
        <p className="sr-note">Contrôle non calculé : lancer <code>npm run data:controle</code>.</p>
      ) : (
        <>
          <div className="sr-mesures">
            <Barre titre="Contrôle" question={MESURES.controle.question} rep={rc} couv={couverture(rc)} />
            <Barre titre="Siège" question={MESURES.siege.question} rep={rs} couv={couverture(rs)} />
          </div>
          <ul className="sr-legende">
            {Object.entries(STATUT_LIBELLES).map(([k, l]) => (
              <li key={k}><span style={{ background: STATUT_COULEURS[k as keyof typeof STATUT_COULEURS] }} />{l}</li>
            ))}
          </ul>
          <p className="sr-note">
            « Siège » = pays du siège du groupe tête, pas le contrôle réel. Un contrôle par des entités sans comptes consolidés,
            des personnes physiques ou un capital dispersé garde une réserve (survol des barres).
          </p>
        </>
      )}
    </div>
  );
}
