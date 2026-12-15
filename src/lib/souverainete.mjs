/**
 * Lecture de la souveraineté : couleurs, libellés et répartition, partagés par le calcul (scripts) et l'interface.
 * Deux mesures distinctes : « contrôle » (qui contrôle) et « siège » (où est le siège du groupe tête).
 */
import { STATUTS_CONTROLE, TERMINAUX_A_RESERVE } from "./schema.mjs";

export const STATUT_COULEURS = { france: "#4aa3ff", ue: "#7bd88f", "hors-ue": "#ff7a59", indetermine: "#8c8c8c" };
export const STATUT_LIBELLES = { france: "France", ue: "Union européenne", "hors-ue": "Hors UE", indetermine: "Indéterminé" };

export const MESURES = {
  controle: { champ: "statut", titre: "Contrôle", question: "Qui contrôle ?" },
  siege: { champ: "statutSiege", titre: "Siège", question: "Où est le siège du groupe tête ?" }
};

export const TERMINAL_LIBELLES = {
  "groupe-tete": "Groupe tête identifié",
  "capital-disperse": "Capital dispersé (déclaré à GLEIF)",
  "personne-physique": "Personne(s) physique(s), non nominatif",
  "controle-non-consolide": "Contrôlée par des entités sans comptes consolidés",
  "chaine-interrompue": "Chaîne interrompue",
  "co-controle": "Co-contrôle",
  inconnu: "Inconnu"
};

/** Ce que le statut ne dit pas, en une phrase. */
export const RESERVE_LIBELLES = {
  "capital-disperse": "actionnaires finaux non identifiés",
  "personne-physique": "nationalité des personnes physiques non renseignée",
  "controle-non-consolide": "nationalité des entités qui contrôlent inconnue"
};

/** Répartition d'une liste d'entités par statut (champ « statut » ou « statutSiege »), en nombre et en effectifs. */
export function repartition(liste, controle, champ) {
  const total = liste.length;
  const effectifTotal = liste.reduce((a, e) => a + (e.employes ?? 0), 0);
  return Object.fromEntries(STATUTS_CONTROLE.map((st) => {
    const part = liste.filter((e) => (controle[e.id]?.[champ] ?? "indetermine") === st);
    const eff = part.reduce((a, e) => a + (e.employes ?? 0), 0);
    return [st, {
      n: part.length,
      pctN: total ? Math.round((part.length / total) * 1000) / 10 : 0,
      effectif: eff,
      pctEffectif: effectifTotal ? Math.round((eff / effectifTotal) * 1000) / 10 : 0,
      dontReserve: part.filter((e) => TERMINAUX_A_RESERVE.includes(controle[e.id]?.terminal)).length
    }];
  }));
}

export const couverture = (rep) => {
  const total = Object.values(rep).reduce((a, r) => a + r.n, 0);
  return total ? Math.round(((total - rep.indetermine.n) / total) * 1000) / 10 : 0;
};

/** Couleur de chaque entité selon la mesure choisie ; sans contrôle calculé : gris indéterminé. */
export function couleursParMesure(entreprises, controle, mesure) {
  const champ = MESURES[mesure].champ;
  return Object.fromEntries(entreprises.map((e) => [e.id, STATUT_COULEURS[controle[e.id]?.[champ] ?? "indetermine"]]));
}
