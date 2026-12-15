"use client";

import { useEffect, useState } from "react";
import { RESERVE_LIBELLES, STATUT_COULEURS, STATUT_LIBELLES, TERMINAL_LIBELLES } from "@/lib/souverainete.mjs";
import type { Controle, Enonce, Evenement, Maillon } from "@/lib/enonces";

type FicheApi = {
  fiche: { natureJuridique: string | null; categorieEntreprise: string | null; dateCreation: string | null; finances: { annee: number; ca: number | null }[] } | null;
  evenements: Evenement[];
  enonces: Enonce[];
  controle: Controle | null;
  chaineCapital: Maillon[] | null;
};

const pct = (x: number) => `${Math.round(x * 100)} %`;
const libellePart = (e: Enonce) => (e.part?.exacte !== undefined ? `${e.part.exacte} %` : e.part?.min !== undefined ? `${e.part.min}–${e.part.max ?? "?"} %` : "part inconnue");
const typeLisible: Record<string, string> = { filiale: "filiale (contrôle probable)", controle: "contrôle", participation: "participation", "co-controle": "co-contrôle" };

function Pastille({ statut, titre }: { statut: string; titre: string }) {
  return (
    <span className="sr-pastille" style={{ borderColor: STATUT_COULEURS[statut as keyof typeof STATUT_COULEURS] }}>
      <span style={{ background: STATUT_COULEURS[statut as keyof typeof STATUT_COULEURS] }} />
      {titre} : {STATUT_LIBELLES[statut as keyof typeof STATUT_LIBELLES] ?? statut}
    </span>
  );
}

/**
 * Colonne de droite : chaîne de capital (du groupe tête à l'entité), les deux mesures, les réserves,
 * et l'historique (relations terminées, événements), qui ne se dessine jamais sur la carte.
 */
export default function ChaineCapital({ id }: { id: string }) {
  const [donnees, setDonnees] = useState<FicheApi | null>(null);
  const [etat, setEtat] = useState<"chargement" | "ok" | "erreur">("chargement");

  useEffect(() => {
    const ctrl = new AbortController();
    setEtat("chargement");
    fetch(`/api/entreprise/${encodeURIComponent(id)}`, { signal: ctrl.signal })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d: FicheApi) => { setDonnees(d); setEtat("ok"); })
      .catch((e) => { if (e.name !== "AbortError") setEtat("erreur"); });
    return () => ctrl.abort();
  }, [id]);

  if (etat === "chargement") return <p className="sr-note">Chargement de la chaîne de capital…</p>;
  if (etat === "erreur" || !donnees) return <p className="sr-note">Fiche indisponible.</p>;

  const { controle, chaineCapital, evenements, enonces, fiche } = donnees;
  const terminees = enonces.filter((e) => e.fin && e.categorie === "capital");
  const tete = chaineCapital ? [...chaineCapital].reverse() : [];

  return (
    <section aria-label="Chaîne de capital" className="sr-chaine">
      <h3>Chaîne de capital</h3>
      {!controle ? (
        <p className="sr-note">Contrôle non calculé pour cette entité.</p>
      ) : (
        <>
          <div className="sr-pastilles">
            <Pastille statut={controle.statut ?? "indetermine"} titre="Contrôle" />
            <Pastille statut={controle.statutSiege ?? "indetermine"} titre="Siège" />
          </div>
          <p className="sr-terminal">
            <strong>{TERMINAL_LIBELLES[controle.terminal as keyof typeof TERMINAL_LIBELLES] ?? controle.terminal}</strong>
            {controle.pays ? ` · siège du groupe tête : ${controle.pays}` : ""}
          </p>
          {RESERVE_LIBELLES[controle.terminal as keyof typeof RESERVE_LIBELLES] && (
            <p className="sr-note">Réserve : {RESERVE_LIBELLES[controle.terminal as keyof typeof RESERVE_LIBELLES]}.</p>
          )}
          {controle.motif && <p className="sr-note">{controle.motif}</p>}

          {tete.length > 1 && (
            <ol className="sr-echelle">
              {tete.map((m, i) => {
                const lien = tete[i + 1]?.lien; // le lien relie ce maillon au suivant (celui qu'il contrôle)
                return (
                  <li key={m.ref}>
                    <div className="sr-maillon">
                      <strong>{m.libelle}</strong>{m.pays ? <span className="sr-pays">{m.pays}</span> : null}
                    </div>
                    {lien && (
                      <div className="sr-lien">
                        ↓ {typeLisible[lien.type] ?? lien.type}, {libellePart(lien)}
                        {lien.debut ? ` · depuis ${lien.debut}` : ""} · confiance {pct(lien.confiance)}
                        {" · "}
                        {lien.sources.map((s, k) => (s.url ? <a key={k} href={s.url} target="_blank" rel="noreferrer">{s.type}</a> : <span key={k}>{s.type}</span>))}
                      </div>
                    )}
                  </li>
                );
              })}
            </ol>
          )}
          <div className="sr-note">
            Complétude {pct(controle.completude)} · confiance {controle.chaine.length > 1 ? pct(controle.confiance) : "n/d"}
            {controle.partEffective !== null ? ` · part effective ${controle.partEffective} %` : ""}
          </div>

          {(controle.actionnairesNonControlants?.length ?? 0) > 0 && (
            <>
              <h4>Actionnaires non contrôlants</h4>
              <ul className="sr-liste">
                {controle.actionnairesNonControlants?.map((a) => (
                  <li key={a.ref}>{a.libelle ?? a.ref}{a.part?.exacte !== undefined ? ` · ${a.part.exacte} %` : ""}</li>
                ))}
              </ul>
            </>
          )}
          {(controle.indicesGouvernance?.length ?? 0) > 0 && (
            <>
              <h4>Indices de gouvernance</h4>
              <ul className="sr-liste">
                {controle.indicesGouvernance?.map((g) => (
                  <li key={g.ref}>Dirigée par la personne morale {g.libelle ?? g.ref}{g.qualite ? ` (${g.qualite})` : ""} — indice, pas une preuve de capital</li>
                ))}
              </ul>
            </>
          )}
        </>
      )}

      {fiche && (
        <>
          <h4>Identité</h4>
          <ul className="sr-liste">
            {fiche.natureJuridique && <li>Nature juridique : {fiche.natureJuridique}</li>}
            {fiche.categorieEntreprise && <li>Catégorie : {fiche.categorieEntreprise}</li>}
            {fiche.dateCreation && <li>Création : {fiche.dateCreation}</li>}
            {fiche.finances[0]?.ca != null && <li>CA {fiche.finances[0].annee} : {Math.round((fiche.finances[0].ca as number) / 1e6).toLocaleString("fr-FR")} M€</li>}
          </ul>
        </>
      )}

      {(evenements.length > 0 || terminees.length > 0) && (
        <>
          <h4>Historique (fiche seulement)</h4>
          <ul className="sr-liste">
            {evenements.slice(0, 6).map((e) => (
              <li key={e.id}>{e.date} · {e.libelle ?? e.type}</li>
            ))}
            {terminees.map((e) => (
              <li key={e.id}>{e.debut ?? "?"}–{e.fin} · {e.sujetLibelle ?? e.sujet} détenait {e.cibleLibelle ?? e.cible} (terminé)</li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
