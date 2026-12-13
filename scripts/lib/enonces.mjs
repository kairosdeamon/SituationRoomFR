/** Outils communs aux scripts : lecture/écriture des énoncés par source, migration, fusion. */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export const lireJson = (chemin, defaut) => (existsSync(chemin) ? JSON.parse(readFileSync(chemin, "utf-8")) : defaut);

export function ecrireJson(chemin, donnees) {
  mkdirSync(join(chemin, ".."), { recursive: true });
  writeFileSync(chemin, JSON.stringify(donnees, null, 2) + "\n");
}

/** Tous les fichiers d'un dossier (enonces/, evenements/) concaténés ; un fichier par source → régénérable. */
export function lireDossier(dossier) {
  if (!existsSync(dossier)) return [];
  return readdirSync(dossier).filter((f) => f.endsWith(".json")).sort().flatMap((f) => JSON.parse(readFileSync(join(dossier, f), "utf-8")));
}

const sourcesUniques = (liste) => {
  const vu = new Set();
  return liste.filter((s) => !vu.has(s.identifiant) && vu.add(s.identifiant));
};

/**
 * relations.json (Wikidata) → énoncés de capital.
 * - P355 « filiale » → type filiale (contrôle probable, part inconnue) ;
 * - P127 « propriétaire » → type participation (une détention sans pourcentage n'est pas un contrôle :
 *   « Dassault Aviation → Thales » est une participation minoritaire) ;
 * - une même paire présente sous les deux formes devient un seul énoncé à deux sources.
 */
export function relationsVersEnonces(relations, dateISO) {
  const m = new Map();
  for (const r of relations) {
    const cle = `${r.source}>${r.cible}`;
    const filiale = r.type === "filiale";
    const source = { type: "wikidata", url: r.sourceWikidata, identifiant: `${filiale ? "P355" : "P127"} ${r.source}→${r.cible}`, recupereLe: dateISO };
    const e = m.get(cle) ?? {
      id: `capital:${cle}`, categorie: "capital", type: "participation", sujet: r.source, cible: r.cible,
      cibleLibelle: r.cibleNom, base: "detention-capital", sources: [], confiance: 0.6, methode: "structure"
    };
    e.sources = sourcesUniques([...e.sources, source]);
    if (filiale) e.type = "filiale";
    e.confiance = e.sources.length > 1 ? 0.85 : e.type === "filiale" ? 0.8 : 0.6;
    m.set(cle, e);
  }
  return [...m.values()].sort((a, b) => a.id.localeCompare(b.id));
}
