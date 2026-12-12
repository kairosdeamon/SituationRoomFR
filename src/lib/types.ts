export type Filiere = {
  id: string;
  nom: string;
  couleur: string;
};

export type Entreprise = {
  id: string;
  nom: string;
  secteur: string;
  filiere: string;
  employes: number | null;
  chiffreAffaires: number | null;
  latitude: number | null;
  longitude: number | null;
  wikidata: string;
  /** Rapprochement Sirene (data/sample/referentiel.json) — absent si non rapproché. */
  siren?: string;
  naf?: string;
};

export type Relation = {
  source: string;
  cible: string;
  cibleNom: string;
  type: "filiale" | "propriétaire";
  confiance: number;
  interne: boolean;
  sourceWikidata: string;
  cibleWikidata: string;
};

export type GraphData = {
  filieres: Filiere[];
  entreprises: Entreprise[];
  relations: Relation[];
};

export const formatCA = (ca: number | null): string => {
  if (ca === null) return "n/d";
  if (ca >= 1_000_000_000) return `${(ca / 1_000_000_000).toFixed(1)} Md€`;
  if (ca >= 1_000_000) return `${(ca / 1_000_000).toFixed(0)} M€`;
  return `${ca} €`;
};

export const formatEffectif = (n: number | null): string =>
  n === null ? "n/d" : n.toLocaleString("fr-FR");

/** « 383474814 » → « 383 474 814 ». */
export const formatSiren = (siren?: string): string =>
  siren ? siren.replace(/(\d{3})(?=\d)/g, "$1 ") : "n/d";

export const urlAnnuaire = (siren: string): string =>
  `https://annuaire-entreprises.data.gouv.fr/entreprise/${siren}`;
