import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { Entreprise, GraphData } from "./types";

const DATA_DIR = join(process.cwd(), "data", "sample");

type LigneReferentiel = { id: string; siren: string; naf: string | null };

/** Le référentiel Sirene est optionnel : sans lui, l'app fonctionne comme avant. */
async function lireReferentiel(): Promise<Map<string, LigneReferentiel>> {
  try {
    const lignes: LigneReferentiel[] = JSON.parse(
      await readFile(join(DATA_DIR, "referentiel.json"), "utf-8")
    );
    return new Map(lignes.map((l) => [l.id, l]));
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return new Map();
    throw err;
  }
}

export async function getGraphData(): Promise<GraphData> {
  const [filieres, entreprises, relations, referentiel] = await Promise.all([
    readFile(join(DATA_DIR, "filieres.json"), "utf-8"),
    readFile(join(DATA_DIR, "entreprises.json"), "utf-8"),
    readFile(join(DATA_DIR, "relations.json"), "utf-8"),
    lireReferentiel()
  ]);
  return {
    filieres: JSON.parse(filieres),
    entreprises: (JSON.parse(entreprises) as Entreprise[]).map((e) => {
      const r = referentiel.get(e.id);
      return r ? { ...e, siren: r.siren, ...(r.naf ? { naf: r.naf } : {}) } : e;
    }),
    relations: JSON.parse(relations)
  };
}
