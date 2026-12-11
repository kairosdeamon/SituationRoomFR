/**
 * Brique de rapprochement Wikidata ↔ Sirene (API Recherche d'Entreprises).
 * Fonctions pures + petit client HTTP, testables hors réseau (cf. sirene.test.mjs).
 *
 * Principe : ne jamais inventer un match. Un candidat n'est retenu que si son nom
 * normalisé est identique à celui de l'entreprise Wikidata ; la proximité du siège
 * sert à départager ou à graduer la confiance. Tout le reste part au journal.
 */

export const API_PAR_DEFAUT = "https://recherche-entreprises.api.gouv.fr";
export const USER_AGENT = "SituationRoomFR/0.1 (https://github.com/kairosdeamon/SituationRoomFR)";
export const SEUIL_PROXIMITE_KM = 25;

/** Nomenclature INSEE des tranches d'effectif salarié (unité légale). */
export const TRANCHES_EFFECTIF = {
  "00": "0 salarié", "01": "1 ou 2", "02": "3 à 5", "03": "6 à 9", "11": "10 à 19",
  "12": "20 à 49", "21": "50 à 99", "22": "100 à 199", "31": "200 à 249", "32": "250 à 499",
  "41": "500 à 999", "42": "1 000 à 1 999", "51": "2 000 à 4 999", "52": "5 000 à 9 999",
  "53": "10 000 et plus"
};

const MOTS_VIDES = new Set([
  "sa", "sas", "sasu", "se", "sarl", "eurl", "snc", "sca", "sci", "scop", "gie", "nv", "plc",
  "groupe", "group", "anonyme", "de", "du", "des", "la", "le", "les", "et", "d", "l"
]);

/** minuscules, sans accents ni ponctuation, sans formes juridiques courantes. */
export function normaliser(nom) {
  if (!nom) return "";
  return String(nom)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\./g, "")
    .replace(/&/g, " et ")
    .replace(/[^a-z0-9]+/g, " ")
    .split(" ")
    .filter((t) => t && !MOTS_VIDES.has(t))
    .join(" ");
}

export function distanceKm(lat1, lon1, lat2, lon2) {
  if ([lat1, lon1, lat2, lon2].some((v) => v === null || v === undefined || Number.isNaN(Number(v)))) return null;
  const R = 6371;
  const rad = (d) => (Number(d) * Math.PI) / 180;
  const dLat = rad(lat2) - rad(lat1);
  const dLon = rad(lon2) - rad(lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

const MOTS_INITIAUX = new Set(["societe", "ste", "compagnie", "automobiles", "groupe"]);

/** « societe air france » → « air france » (jamais réduit à rien). */
function sansMotInitial(nom) {
  const t = nom.split(" ");
  return t.length > 1 && MOTS_INITIAUX.has(t[0]) ? t.slice(1).join(" ") : nom;
}

/** Noms sous lesquels un candidat Sirene peut légitimement être reconnu (normalisés). */
export function nomsCandidat(c) {
  const bruts = [c.nom_complet, c.nom_raison_sociale, c.sigle];
  const variantes = new Set();
  for (const b of bruts) {
    if (!b) continue;
    for (const v of [normaliser(b), normaliser(String(b).replace(/\(.*?\)/g, ""))]) { // « NOM (SIGLE) » → « NOM »
      variantes.add(v);
      variantes.add(sansMotInitial(v));
    }
  }
  variantes.delete("");
  return [...variantes];
}

function resume(c, distance) {
  return {
    siren: c.siren,
    nom: c.nom_complet,
    naf: c.activite_principale ?? null,
    commune: c.siege?.libelle_commune ?? null,
    distanceKm: distance === null ? null : Math.round(distance),
    categorie: c.categorie_entreprise ?? null,
    tranche: c.tranche_effectif_salarie ?? null,
    natureJuridique: c.nature_juridique ?? null,
    creation: c.date_creation ?? null
  };
}

/**
 * Évalue les candidats Sirene pour une entreprise Wikidata.
 * @returns {{ statut: "match"|"probable"|"ambigu"|"aucun", candidat?: object, methode?: string, confiance?: number, motif?: string, candidats: object[] }}
 */
export function evaluerCandidats(entreprise, candidats) {
  const cible = normaliser(entreprise.nom);
  const evalues = (candidats ?? []).map((c) => {
    const d = distanceKm(entreprise.latitude, entreprise.longitude, c.siege?.latitude, c.siege?.longitude);
    const noms = nomsCandidat(c);
    const exact = cible !== "" && noms.includes(cible);
    const contient = !exact && cible !== "" && noms.some((n) => n.includes(cible) || (n.length >= 4 && cible.includes(n)));
    const proche = d !== null && d <= SEUIL_PROXIMITE_KM;
    return { c, d, exact, contient, proche };
  });
  const apercu = evalues.slice(0, 3).map((e) => resume(e.c, e.d));

  const exacts = evalues.filter((e) => e.exact);
  if (exacts.length === 1) {
    const e = exacts[0];
    return e.proche
      ? { statut: "match", candidat: e.c, methode: "nom-exact+siege-proche", confiance: 1, candidats: apercu }
      : {
          statut: "match", candidat: e.c, confiance: 0.8, candidats: apercu,
          methode: e.d === null ? "nom-exact+siege-inconnu" : "nom-exact+siege-distant"
        };
  }
  if (exacts.length > 1) {
    const proches = exacts.filter((e) => e.proche);
    if (proches.length === 1) {
      return { statut: "match", candidat: proches[0].c, methode: "nom-exact+siege-proche", confiance: 1, candidats: apercu };
    }
    const detail = [...exacts].sort((a, b) => (a.d ?? 1e9) - (b.d ?? 1e9)).slice(0, 10).map((e) => resume(e.c, e.d));
    return { statut: "ambigu", motif: `${exacts.length} unités légales au nom identique`, candidats: detail };
  }

  const probables = evalues.filter((e) => e.contient && e.proche);
  if (probables.length >= 1) {
    return { statut: "probable", motif: "nom partiel + siège proche : à valider manuellement", candidats: apercu };
  }
  return { statut: "aucun", motif: evalues.length ? "aucun nom identique" : "aucun résultat", candidats: apercu };
}

/** Enregistrement du référentiel pour un match accepté. */
export function versReferentiel(entreprise, evaluation, dateISO) {
  const c = evaluation.candidat;
  return {
    id: entreprise.id,
    siren: c.siren,
    naf: c.activite_principale ?? null,
    nomSirene: c.nom_complet ?? null,
    trancheEffectif: c.tranche_effectif_salarie ?? null,
    trancheEffectifLibelle: TRANCHES_EFFECTIF[c.tranche_effectif_salarie] ?? null,
    siege: c.siege
      ? {
          adresse: c.siege.adresse ?? null,
          codePostal: c.siege.code_postal ?? null,
          commune: c.siege.libelle_commune ?? null,
          latitude: c.siege.latitude ? Number(c.siege.latitude) : null,
          longitude: c.siege.longitude ? Number(c.siege.longitude) : null
        }
      : null,
    methode: evaluation.methode,
    confiance: evaluation.confiance,
    source: `https://annuaire-entreprises.data.gouv.fr/entreprise/${c.siren}`,
    recupereLe: dateISO
  };
}

const attendre = (ms) => new Promise((r) => setTimeout(r, ms));

/** Recherche textuelle (unités légales actives). Réessais sur 429/5xx avec backoff. */
export async function rechercher(nom, { base = API_PAR_DEFAUT, reessais = 3, pause = 3000, filtres = {} } = {}) {
  const url = `${base}/search?${new URLSearchParams({ q: nom, per_page: "25", etat_administratif: "A", ...filtres })}`;
  for (let essai = 0; ; essai++) {
    const res = await fetch(url, { headers: { "User-Agent": USER_AGENT, Accept: "application/json" } });
    if (res.ok) return (await res.json()).results ?? [];
    if (essai >= reessais || (res.status !== 429 && res.status < 500)) {
      throw new Error(`Recherche d'Entreprises ${res.status} pour « ${nom} »`);
    }
    await attendre(pause * (essai + 1));
  }
}

/** Recherche par numéro SIREN (sert à hydrater une validation manuelle). */
export async function rechercherParSiren(siren, options = {}) {
  const url = `${options.base ?? API_PAR_DEFAUT}/search?${new URLSearchParams({ q: siren, per_page: "5" })}`;
  const res = await fetch(url, { headers: { "User-Agent": USER_AGENT, Accept: "application/json" } });
  if (!res.ok) throw new Error(`Recherche d'Entreprises ${res.status} pour le SIREN ${siren}`);
  return ((await res.json()).results ?? []).find((c) => c.siren === siren) ?? null;
}

const RANG = { match: 3, ambigu: 2, probable: 1, aucun: 0 };

/** Garde le meilleur verdict ; en cas d'égalité, le premier. Les candidats du perdant ne sont pas perdus pour le journal. */
export function meilleurVerdict(a, b) {
  if ((RANG[b.statut] ?? 0) > (RANG[a.statut] ?? 0)) return b;
  return a;
}

/** Alertes de plausibilité sur un match accepté : à relire, pas à rejeter. */
export function alertes(entreprise, evaluation) {
  const c = evaluation.candidat;
  const a = [];
  if (evaluation.methode?.includes("siege-distant")) a.push("siege-distant");
  if (evaluation.methode?.includes("siege-inconnu")) a.push("siege-inconnu");
  const tranche = c.tranche_effectif_salarie;
  if ((entreprise.employes ?? 0) >= 5000 && tranche && tranche < "41") a.push("effectif-sirene-faible");
  return a;
}
