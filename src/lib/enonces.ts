import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { getGraphData } from "./data";
import { SURFACES, surfacesDe } from "./schema.mjs";

/** Modèle v1 (docs/SCHEMA.md). Les constantes et règles vivent dans schema.mjs, partagé avec les scripts. */
export type Surface = "carte" | "graphe" | "fiche";

export type Source = {
  type: string;
  url?: string;
  identifiant?: string;
  extrait?: string;
  recupereLe: string;
};

export type Enonce = {
  id: string;
  categorie: "capital" | "approvisionnement" | "partenariat" | "gouvernance";
  type: string;
  sujet: string;
  cible: string;
  sujetLibelle?: string | null;
  cibleLibelle?: string | null;
  part?: { exacte?: number; min?: number; max?: number };
  base?: string;
  produit?: string;
  etape?: string;
  rang?: number;
  sourcing?: string;
  partDesAchatsClient?: number;
  partDuCAFournisseur?: number;
  debut?: string;
  fin?: string;
  sources: Source[];
  confiance: number;
  methode: string;
  affichage?: Surface[];
};

export type Evenement = {
  id: string;
  entite: string;
  type: string;
  date: string;
  libelle?: string;
  contrepartie?: string;
  sources: Source[];
  confiance: number;
};

export type Controle = {
  terminal: string;
  statut: string;
  pays: string | null;
  groupeTete: { ref: string; libelle: string | null } | null;
  chaine: string[];
  partEffective: number | null;
  completude: number;
  confiance: number;
  motif: string | null;
  actionnairesNonControlants: { ref: string; part: Enonce["part"] | null; libelle: string | null }[];
  indicesGouvernance: { ref: string; libelle: string | null; qualite: string | null }[];
};

const DATA_DIR = join(process.cwd(), "data", "sample");

async function lireJson<T>(chemin: string, defaut: T): Promise<T> {
  try {
    return JSON.parse(await readFile(chemin, "utf-8")) as T;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return defaut;
    throw err;
  }
}

async function lireDossier<T>(nom: string): Promise<T[]> {
  let fichiers: string[] = [];
  try {
    fichiers = (await readdir(join(DATA_DIR, nom))).filter((f) => f.endsWith(".json")).sort();
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err;
  }
  return (await Promise.all(fichiers.map((f) => lireJson<T[]>(join(DATA_DIR, nom, f), [])))).flat();
}

export const estSurface = (s: string | null): s is Surface => !!s && (SURFACES as string[]).includes(s);

/**
 * Énoncés destinés à une surface. La règle « pas d'historique sur la carte et le globe » est appliquée ici :
 * un énoncé terminé, invalidé ou de gouvernance n'est servi qu'à la surface « fiche ».
 */
export async function getEnonces(surface: Surface, categories?: string[]): Promise<Enonce[]> {
  const tous = await lireDossier<Enonce>("enonces");
  return tous.filter((e) => surfacesDe(e).includes(surface) && (!categories?.length || categories.includes(e.categorie)));
}

/** Tout ce qui concerne une entité, historique compris (colonne de droite de la situation room, fiche). */
export async function getFiche(id: string) {
  const { entreprises } = await getGraphData();
  const entreprise = entreprises.find((e) => e.id === id);
  if (!entreprise) return null;
  const [fiches, evenements, enonces, controle, lei] = await Promise.all([
    lireJson<{ id: string }[]>(join(DATA_DIR, "fiches.json"), []),
    lireDossier<Evenement>("evenements"),
    lireDossier<Enonce>("enonces"),
    lireJson<{ controle: Record<string, Controle> }>(join(DATA_DIR, "controle.json"), { controle: {} }),
    lireJson<{ id: string }[]>(join(DATA_DIR, "lei.json"), [])
  ]);
  return {
    entreprise,
    fiche: fiches.find((f) => f.id === id) ?? null,
    evenements: evenements.filter((e) => e.entite === id).sort((a, b) => b.date.localeCompare(a.date)),
    enonces: enonces.filter((e) => e.sujet === id || e.cible === id),
    controle: controle.controle[id] ?? null,
    lei: lei.find((l) => l.id === id) ?? null
  };
}

export const getSouverainete = () => lireJson<unknown>(join(DATA_DIR, "souverainete.json"), null);
