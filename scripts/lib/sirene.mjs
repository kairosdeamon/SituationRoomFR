/**
 * Brique de rapprochement Wikidata ↔ Sirene (API Recherche d'Entreprises).
 * Fonctions pures + petit client HTTP, testables hors réseau (cf. sirene.test.mjs).
 *
 * Principe : ne jamais inventer un match. Un candidat n'est retenu que si son nom
 * correspond à celui de l'entreprise Wikidata ET qu'aucun indice ne le contredit
 * (NAF d'association/SCI, PME lointaine pour un grand groupe…). Les homonymes sont
 * départagés par une échelle d'indices explicites ; sinon le cas va au journal.
 */

export const API_PAR_DEFAUT = "https://recherche-entreprises.api.gouv.fr";
export const USER_AGENT = "SituationRoomFR/0.1 (https://github.com/kairosdeamon/SituationRoomFR)";
export const SEUIL_PROXIMITE_KM = 25;
/** Au-delà, un siège n'est plus « un peu décalé » mais une autre entité (Gap Inc., Amadeus IT Group…). */
export const DISTANCE_MAX_KM = 300;

/** Nomenclature INSEE des tranches d'effectif salarié (unité légale). */
export const TRANCHES_EFFECTIF = {
  "00": "0 salarié", "01": "1 ou 2", "02": "3 à 5", "03": "6 à 9", "11": "10 à 19",
  "12": "20 à 49", "21": "50 à 99", "22": "100 à 199", "31": "200 à 249", "32": "250 à 499",
  "41": "500 à 999", "42": "1 000 à 1 999", "51": "2 000 à 4 999", "52": "5 000 à 9 999",
  "53": "10 000 et plus"
};

/** NAF des sièges sociaux / holdings : c'est la forme juridique « tête de groupe ». */
export const NAF_HOLDING = new Set(["70.10Z", "64.20Z"]);

/** NAF incompatibles avec un grand groupe industriel (associations, SCI, location immobilière…). */
const PREFIXES_NAF_IMPROBABLES = ["94", "96", "97", "98", "99", "68"];

const MOTS_VIDES = new Set([
  "sa", "sas", "sasu", "se", "sarl", "eurl", "snc", "sca", "scop", "gie", "nv", "plc",
  "groupe", "group", "anonyme", "de", "du", "des", "la", "le", "les", "et", "d", "l"
]);

const MOTS_INITIAUX = new Set(["societe", "ste", "compagnie", "automobiles", "groupe"]);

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

/** Comme normaliser, mais SANS retirer les formes juridiques (« cegid » ≠ « cegid group »). */
export function normaliserStrict(nom) {
  if (!nom) return "";
  return String(nom)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\./g, "")
    .replace(/&/g, " et ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** « societe air france » → « air france » (jamais réduit à rien). */
function sansMotInitial(nom) {
  const t = nom.split(" ");
  return t.length > 1 && MOTS_INITIAUX.has(t[0]) ? t.slice(1).join(" ") : nom;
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

/**
 * Noms sous lesquels un candidat Sirene peut légitimement être reconnu (normalisés).
 * Le SIGLE n'en fait PAS partie : il produisait « Groupe PSA » ↔ une entreprise agricole.
 */
export function nomsCandidat(c) {
  const variantes = new Set();
  for (const b of [c.nom_complet, c.nom_raison_sociale]) {
    if (!b) continue;
    for (const v of [normaliser(b), normaliser(String(b).replace(/\(.*?\)/g, ""))]) { // « NOM (SIGLE) » → « NOM »
      variantes.add(v);
      variantes.add(sansMotInitial(v));
    }
  }
  variantes.delete("");
  return [...variantes];
}

export function nomsStrictsCandidat(c) {
  const out = new Set();
  for (const b of [c.nom_complet, c.nom_raison_sociale]) {
    if (!b) continue;
    out.add(normaliserStrict(b));
    out.add(normaliserStrict(String(b).replace(/\(.*?\)/g, "")));
  }
  out.delete("");
  return [...out];
}

/** Un candidat dont le NAF est celui d'une association/SCI/location n'est pas un groupe industriel. */
export function nafImprobable(c, entreprise) {
  if ((entreprise.employes ?? 0) < 1000) return false;
  const naf = c.activite_principale ?? "";
  return PREFIXES_NAF_IMPROBABLES.some((p) => naf.startsWith(p));
}

function resume(e) {
  const c = e.c;
  return {
    siren: c.siren,
    nom: c.nom_complet,
    naf: c.activite_principale ?? null,
    commune: c.siege?.libelle_commune ?? null,
    distanceKm: e.d === null ? null : Math.round(e.d),
    categorie: c.categorie_entreprise ?? null,
    tranche: c.tranche_effectif_salarie ?? null,
    natureJuridique: c.nature_juridique ?? null,
    creation: c.date_creation ?? null
  };
}

const ETAPES = [
  { nom: "strict", garde: (e) => e.strict, confiance: 0.9 },
  { nom: "siege-proche", garde: (e) => e.proche, confiance: 0.9 },
  { nom: "ge-eti", garde: (e) => e.grande, confiance: 0.8 },
  { nom: "holding", garde: (e) => e.holding, confiance: 0.8 }
];

/**
 * Évalue les candidats Sirene pour une entreprise Wikidata.
 * @returns {{ statut: "match"|"probable"|"ambigu"|"aucun", candidat?: object, methode?: string, confiance?: number,
 *             siege?: "proche"|"distant"|"inconnu", arbitrage?: string[], motif?: string, candidats: object[] }}
 */
export function evaluerCandidats(entreprise, candidats) {
  const cible = normaliser(entreprise.nom);
  const cibleStricte = normaliserStrict(entreprise.nom);
  const evalues = (candidats ?? [])
    .filter((c) => !nafImprobable(c, entreprise))
    .map((c) => {
      const d = distanceKm(entreprise.latitude, entreprise.longitude, c.siege?.latitude, c.siege?.longitude);
      const noms = nomsCandidat(c);
      const strict = cibleStricte !== "" && nomsStrictsCandidat(c).includes(cibleStricte);
      const exact = strict || (cible !== "" && noms.includes(cible));
      const contient = !exact && cible !== "" && noms.some((n) => n.includes(cible) || (n.length >= 4 && cible.includes(n)));
      return {
        c, d, strict, exact, contient,
        proche: d !== null && d <= SEUIL_PROXIMITE_KM,
        grande: ["GE", "ETI"].includes(c.categorie_entreprise),
        holding: NAF_HOLDING.has(c.activite_principale)
      };
    });
  const apercu = evalues.slice(0, 3).map(resume);
  const exacts = evalues.filter((e) => e.exact);

  if (exacts.length === 0) {
    const probables = evalues.filter((e) => e.contient && e.proche);
    return probables.length
      ? { statut: "probable", motif: "nom partiel + siège proche : à valider manuellement", candidats: apercu }
      : { statut: "aucun", motif: evalues.length ? "aucun nom identique" : "aucun résultat", candidats: apercu };
  }

  // Départage des homonymes par une échelle d'indices explicites.
  let restants = exacts;
  const appliquees = [];
  let confiance = 1;
  if (exacts.length > 1) {
    for (const etape of ETAPES) {
      const sous = restants.filter(etape.garde);
      if (sous.length >= 1 && sous.length < restants.length) {
        restants = sous;
        appliquees.push(etape.nom);
        confiance = Math.min(confiance, etape.confiance);
        if (restants.length === 1) break;
      }
    }
    if (restants.length > 1) {
      const detail = [...restants].sort((a, b) => (a.d ?? 1e9) - (b.d ?? 1e9)).slice(0, 10).map(resume);
      return { statut: "ambigu", motif: `${exacts.length} homonymes, ${restants.length} après départage`, candidats: detail };
    }
  }

  const e = restants[0];
  const siege = e.proche ? "proche" : e.d === null ? "inconnu" : "distant";
  const distanceArrondie = e.d === null ? null : Math.round(e.d);
  const plausible = e.grande || e.holding;
  // Un siège lointain ou inconnu n'est accepté que s'il y a un signe de grande entreprise (GE/ETI ou holding).
  if (siege === "distant" && e.d > DISTANCE_MAX_KM) {
    return { statut: "probable", motif: `nom identique mais siège à ${distanceArrondie} km de celui de Wikidata`, candidats: [resume(e)] };
  }
  if (siege === "distant" && !plausible) {
    return { statut: "probable", motif: `nom identique mais siège à ${distanceArrondie} km et pas de signe de grande entreprise`, candidats: [resume(e)] };
  }
  if (siege === "inconnu" && !plausible) {
    return { statut: "probable", motif: "nom identique sans coordonnées ni signe de grande entreprise", candidats: [resume(e)] };
  }
  if (appliquees.length > 0 && siege === "distant") {
    return { statut: "ambigu", motif: "départagé, mais le siège retenu est loin de celui de Wikidata", candidats: [resume(e)] };
  }
  if (siege !== "proche") confiance = Math.min(confiance, 0.8);
  const methode = ["nom-exact", ...appliquees, ...(appliquees.includes("siege-proche") ? [] : [`siege-${siege}`])].join("+");
  return {
    statut: "match", candidat: e.c, methode, confiance, siege, distanceKm: distanceArrondie,
    arbitrage: appliquees.filter((n) => n === "ge-eti" || n === "holding"),
    candidats: apercu
  };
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
    distanceSiegeKm: evaluation.distanceKm ?? null,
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

/** Garde le meilleur verdict ; en cas d'égalité, le premier. */
export function meilleurVerdict(a, b) {
  return (RANG[b.statut] ?? 0) > (RANG[a.statut] ?? 0) ? b : a;
}

/** Alertes de plausibilité sur un match accepté : à relire, pas à rejeter. */
export function alertes(entreprise, evaluation) {
  const c = evaluation.candidat;
  const a = [];
  if (evaluation.siege === "distant") a.push("siege-distant");
  if (evaluation.siege === "inconnu") a.push("siege-inconnu");
  if (evaluation.arbitrage?.length) a.push("homonymes-arbitres");
  const tranche = c.tranche_effectif_salarie;
  const grand = ["GE", "ETI"].includes(c.categorie_entreprise) || NAF_HOLDING.has(c.activite_principale);
  if ((entreprise.employes ?? 0) >= 5000 && tranche && tranche < "41" && !grand) a.push("effectif-sirene-faible");
  return a;
}
