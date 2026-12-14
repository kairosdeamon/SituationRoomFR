/**
 * GLEIF niveau 2 (« qui détient qui ») : LEI → parent comptable ultime ou exception de déclaration.
 * Données CC0. Ce n'est PAS du bénéficiaire effectif : GLEIF décrit la consolidation comptable.
 */
import { categorieDepuisRaison } from "../../src/lib/schema.mjs";
export { categorieDepuisRaison };

const config = { base: "https://api.gleif.org/api/v1", pause: 1100 };
export const configurer = (c) => Object.assign(config, c);
const attendre = (ms) => new Promise((r) => setTimeout(r, ms));

export const normaliser = (s) =>
  String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\./g, "").replace(/&/g, " et ")
    .replace(/[^a-z0-9]+/g, " ").split(" ")
    .filter((t) => t && !["sa", "sas", "se", "sarl", "nv", "plc", "groupe", "group", "de", "du", "la", "le", "et", "d", "l"].includes(t)).join(" ");
const chiffres = (s) => String(s ?? "").replace(/\D/g, "");

/** GET JSON:API ; 404 = résultat normal (pas de parent). Réessais sur 429/5xx/réseau. */
export async function get(url) {
  for (let essai = 0; ; essai++) {
    try {
      const res = await fetch(url, { headers: { Accept: "application/vnd.api+json" } });
      if (res.status === 404) return { status: 404 };
      if (res.ok) return { status: 200, json: await res.json() };
      if (essai >= 3 || (res.status !== 429 && res.status < 500)) return { status: res.status };
    } catch (err) {
      if (essai >= 3) return { status: 0, erreur: String(err) };
    }
    await attendre(config.pause * (essai + 2));
  }
}

const requete = (params) => `${config.base}/lei-records?${new URLSearchParams(params)}`;

export const resume = (item) => {
  const a = item?.attributes ?? {};
  return { lei: a.lei ?? item?.id, nom: a.entity?.legalName?.name ?? null, pays: a.entity?.legalAddress?.country ?? null };
};

/**
 * Retrouve le LEI : par SIREN (registeredAs, format variable selon les bureaux d'enregistrement), sinon par nom exact
 * — d'abord le nom légal Sirene (celui que GLEIF enregistre), puis le nom Wikidata. Ne devine jamais.
 */
export async function trouverLei(entreprise, siren, nomsSupplementaires = []) {
  if (siren) {
    const r = await get(requete({ "filter[entity.registeredAs]": siren, "page[size]": "10" }));
    await attendre(config.pause);
    const items = (r.json?.data ?? []).filter((i) => chiffres(i.attributes?.entity?.registeredAs).includes(siren));
    const actifs = items.filter((i) => i.attributes?.entity?.status === "ACTIVE");
    const retenus = actifs.length ? actifs : items;
    if (retenus.length === 1) return { item: retenus[0], methode: "siren" };
    if (retenus.length > 1) return { motif: `${retenus.length} LEI pour le SIREN ${siren}` };
  }
  const noms = [...new Set([...nomsSupplementaires, entreprise.nom].filter(Boolean))];
  const motifs = [];
  for (const nom of noms) {
    const r = await get(requete({ "filter[entity.legalName]": nom, "filter[entity.legalAddress.country]": "FR", "page[size]": "20" }));
    await attendre(config.pause);
    const egaux = (r.json?.data ?? []).filter((i) => normaliser(i.attributes?.entity?.legalName?.name) === normaliser(nom));
    if (egaux.length === 1) {
      const item = egaux[0];
      const reg = chiffres(item.attributes?.entity?.registeredAs);
      const conflit = siren && reg && reg.length === 9 && !reg.includes(siren) ? { siren, registeredAs: item.attributes.entity.registeredAs } : undefined;
      return { item, methode: nom === entreprise.nom ? "nom-exact" : "nom-legal", conflit };
    }
    motifs.push(egaux.length ? `${egaux.length} LEI au nom « ${nom} »` : `aucun LEI au nom « ${nom} »`);
  }
  return { motif: motifs.join(" ; ") };
}

const raisonDe = (json) => json?.data?.attributes?.reason ?? json?.data?.attributes?.exceptionReason ?? null;

async function liensParentUltime(item) {
  const rel = item.relationships?.["ultimate-parent"]?.links;
  if (rel) return rel;
  if (item.relationships) return {};
  const lei = item.attributes?.lei ?? item.id;
  const p = await get(`${config.base}/lei-records/${lei}/ultimate-parent`);
  await attendre(config.pause);
  if (p.status === 200) return { "lei-record": `${config.base}/lei-records/${lei}/ultimate-parent`, _deja: p.json.data };
  const e = await get(`${config.base}/lei-records/${lei}/ultimate-parent-reporting-exception`);
  await attendre(config.pause);
  return e.status === 200 ? { "reporting-exception": `${config.base}/lei-records/${lei}/ultimate-parent-reporting-exception`, _exception: e.json } : {};
}

/** Remonte jusqu'au terminal : groupe tête, capital dispersé, personne physique (non nominative), chaîne interrompue, inconnu. */
export async function resoudreTerminal(item) {
  const chaine = [resume(item)];
  const liens = await liensParentUltime(item);
  if (liens["lei-record"]) {
    let parent = liens._deja;
    if (!parent) {
      const r = await get(liens["lei-record"]);
      await attendre(config.pause);
      parent = r.json?.data;
    }
    if (!parent) return { categorie: "inconnu", motif: "parent ultime annoncé mais illisible", chaine };
    chaine.push(resume(parent));
    const lp = parent.relationships?.["ultimate-parent"]?.links ?? {};
    if (lp["reporting-exception"]) {
      const e = await get(lp["reporting-exception"]);
      await attendre(config.pause);
      const raison = raisonDe(e.json);
      return { categorie: categorieDepuisRaison(raison), raison, groupeTete: resume(parent), chaine };
    }
    return { categorie: "groupe-tete", groupeTete: resume(parent), chaine };
  }
  if (liens["reporting-exception"]) {
    const e = liens._exception ? { json: liens._exception } : await get(liens["reporting-exception"]);
    if (!liens._exception) await attendre(config.pause);
    const raison = raisonDe(e.json);
    return { categorie: categorieDepuisRaison(raison), raison, chaine };
  }
  return { categorie: "inconnu", motif: "aucune relation ni exception déclarée", chaine };
}

/** Énoncé de capital « parent comptable ultime → entité » (consolidation, pas bénéficiaire effectif). */
export function enonceGleif(entreprise, lei, terminal, dateISO, idParLei) {
  const head = terminal.groupeTete;
  if (!head?.lei || head.lei === lei) return null;
  return {
    id: `capital:lei:${head.lei}>${entreprise.id}`, categorie: "capital", type: "controle",
    sujet: idParLei.get(head.lei) ?? `lei:${head.lei}`, cible: entreprise.id, sujetLibelle: head.nom,
    base: "consolidation-comptable", directe: false,
    sources: [{ type: "gleif", url: `https://api.gleif.org/api/v1/lei-records/${lei}/ultimate-parent`, identifiant: `${lei}→${head.lei}`, recupereLe: dateISO }],
    confiance: 0.85, methode: "structure"
  };
}

export function synthese(resultats) {
  const n = {};
  for (const r of resultats) n[r.categorie] = (n[r.categorie] ?? 0) + 1;
  const total = resultats.length;
  const pct = (x) => (total ? Math.round((x / total) * 1000) / 10 : 0);
  const groupes = {
    "terminal identifié (groupe tête ou capital dispersé)": (n["groupe-tete"] ?? 0) + (n["capital-disperse"] ?? 0),
    "personne physique non nominative": n["personne-physique"] ?? 0,
    "contrôlée par des entités sans comptes consolidés (GLEIF NON_CONSOLIDATING)": n["controle-non-consolide"] ?? 0,
    "chaîne interrompue (parent sans LEI, non public…)": n["chaine-interrompue"] ?? 0,
    "inconnu (LEI sans information, ou pas de LEI)": (n["inconnu"] ?? 0) + (n["sans-lei"] ?? 0)
  };
  return { total, parCategorie: n, groupes: Object.fromEntries(Object.entries(groupes).map(([k, v]) => [k, { n: v, pct: pct(v) }])) };
}
