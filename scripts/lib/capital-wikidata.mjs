/** Qualificatifs Wikidata des relations de capital : part détenue (P1107), début (P580), fin (P582). */

export const ENDPOINT = process.env.WIKIDATA_SPARQL ?? "https://query.wikidata.org/sparql";
const attendre = (ms) => new Promise((r) => setTimeout(r, ms));

/** Requête bornée par un lot de QIDs parents (VALUES) : le motif imposé par le brief, les jointures larges font timeout. */
export function requete(qids) {
  const valeurs = qids.map((q) => `wd:${q}`).join(" ");
  return `SELECT ?p ?s ?prop ?part ?debut ?fin WHERE {
  VALUES ?p { ${valeurs} }
  { ?p p:P355 ?st . ?st ps:P355 ?s . BIND("filiale" AS ?prop) }
  UNION
  { ?s p:P127 ?st . ?st ps:P127 ?p . BIND("propriétaire" AS ?prop) }
  OPTIONAL { ?st pq:P1107 ?part }
  OPTIONAL { ?st pq:P580 ?debut }
  OPTIONAL { ?st pq:P582 ?fin }
}`;
}

export async function interroger(qids, { reessais = 2, pause = 3000 } = {}) {
  const url = `${ENDPOINT}?${new URLSearchParams({ query: requete(qids), format: "json" })}`;
  for (let essai = 0; ; essai++) {
    const res = await fetch(url, { headers: { Accept: "application/sparql-results+json", "User-Agent": "SituationRoomFR/0.1 (https://github.com/kairosdeamon/SituationRoomFR)" } });
    if (res.ok) return (await res.json()).results.bindings;
    if (essai >= reessais) throw new Error(`Wikidata Query Service ${res.status}`);
    await attendre(pause * (essai + 1));
  }
}

const qid = (b) => b?.value?.split("/").pop();
/** P1107 est une proportion entre 0 et 1 ; par prudence, une valeur > 1 est lue comme un pourcentage. */
export const enPourcent = (v) => (v === undefined ? undefined : Math.round((Number(v) <= 1 ? Number(v) * 100 : Number(v)) * 100) / 100);
/** Wikidata date au 1er janvier les valeurs connues à l'année près : on garde l'année. */
export const dateCourte = (v) => (v ? (v.endsWith("-01-01T00:00:00Z") ? v.slice(0, 4) : v.slice(0, 10)) : undefined);

/** Applique les qualificatifs aux énoncés existants ; une période en cours l'emporte sur une période terminée. */
export function fusionner(enonces, lignes) {
  const parCle = Map.groupBy(lignes, (l) => `capital:${qid(l.p)}>${qid(l.s)}`);
  const stats = { avecPart: 0, avecDebut: 0, terminees: 0, controle: 0 };
  const sortie = enonces.map((e) => {
    const rows = parCle.get(e.id);
    if (!rows) return e;
    const enCours = rows.filter((r) => !r.fin);
    const retenue = (enCours.length ? enCours : rows).reduce((a, b) => ((dateCourte(b.debut?.value) ?? "") > (dateCourte(a.debut?.value) ?? "") ? b : a));
    const n = { ...e };
    const part = enPourcent(retenue.part?.value);
    if (part !== undefined) {
      n.part = { exacte: part };
      n.type = part > 50 ? "controle" : part === 50 ? "co-controle" : "participation";
      n.confiance = Math.max(n.confiance, part > 50 ? 0.9 : 0.8);
      stats.avecPart++;
      if (n.type === "controle") stats.controle++;
    }
    if (retenue.debut) { n.debut = dateCourte(retenue.debut.value); stats.avecDebut++; }
    if (retenue.fin && !enCours.length) { n.fin = dateCourte(retenue.fin.value); stats.terminees++; }
    return n;
  });
  return { enonces: sortie, stats };
}
