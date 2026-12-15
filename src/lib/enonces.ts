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
  statutSiege: string;
  reserve: string | null;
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

/** Un maillon de la chaîne de capital ; `lien` relie ce maillon à celui qu'il contrôle (le maillon précédent). */
export type Maillon = { ref: string; libelle: string; pays: string | null; lien: Enonce | null };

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
    chaineCapital: (await getChaineCapital(id))?.maillons ?? null,
    lei: lei.find((l) => l.id === id) ?? null
  };
}

export async function getControle(): Promise<Record<string, Controle>> {
  return (await lireJson<{ controle: Record<string, Controle> }>(join(DATA_DIR, "controle.json"), { controle: {} })).controle;
}

/**
 * Chaîne de capital d'une entité, de l'entité vers le groupe tête : chaque maillon avec son libellé, son pays
 * et l'énoncé (part, dates, sources, confiance) qui le relie au maillon contrôlé. Aucun nom de personne physique.
 */
export async function getChaineCapital(id: string): Promise<{ maillons: Maillon[]; controle: Controle } | null> {
  const [controle, { entreprises }, enonces, lei] = await Promise.all([
    getControle(),
    getGraphData(),
    getEnonces("fiche", ["capital"]),
    lireJson<{ id: string; pays?: string | null; terminal?: { groupeTete?: { lei: string; pays: string | null } | null } }[]>(join(DATA_DIR, "lei.json"), [])
  ]);
  const c = controle[id];
  if (!c) return null;
  const nom = new Map(entreprises.map((e) => [e.id, e.nom]));
  const actifs = new Set((await getEnonces("carte", ["capital"])).map((e) => e.id));
  const paysDe = (ref: string): string | null => {
    if (ref.startsWith("lei:")) return lei.find((l) => l.terminal?.groupeTete?.lei === ref.slice(4))?.terminal?.groupeTete?.pays ?? null;
    return lei.find((l) => l.id === ref)?.pays ?? null;
  };
  const maillons: Maillon[] = c.chaine.map((ref, i) => {
    const lien = i === 0 ? null : (enonces.filter((e) => e.sujet === ref && e.cible === c.chaine[i - 1] && actifs.has(e.id)).sort((a, b) => b.confiance - a.confiance)[0] ?? null);
    const libelle = nom.get(ref) ?? lien?.sujetLibelle ?? enonces.find((e) => e.cible === ref)?.cibleLibelle ?? ref;
    return { ref, libelle, pays: paysDe(ref), lien };
  });
  return { maillons, controle: c };
}

export const getSouverainete = () => lireJson<unknown>(join(DATA_DIR, "souverainete.json"), null);
