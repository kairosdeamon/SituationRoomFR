import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { GraphData } from "./types";

const DATA_DIR = join(process.cwd(), "data", "sample");

export async function getGraphData(): Promise<GraphData> {
  const [filieres, entreprises, relations] = await Promise.all([
    readFile(join(DATA_DIR, "filieres.json"), "utf-8"),
    readFile(join(DATA_DIR, "entreprises.json"), "utf-8"),
    readFile(join(DATA_DIR, "relations.json"), "utf-8")
  ]);
  return {
    filieres: JSON.parse(filieres),
    entreprises: JSON.parse(entreprises),
    relations: JSON.parse(relations)
  };
}
