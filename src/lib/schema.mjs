/**
 * Schéma des énoncés (relations entre organisations), des fiches et des événements — version 1.
 * Source unique : importée par les scripts (Node) et par l'application (TypeScript, allowJs).
 * Spécification commentée : docs/SCHEMA.md.
 *
 * Conventions : une relation va toujours de celui qui « donne » à celui qui « reçoit » :
 *   capital          sujet DÉTIENT cible        (parent → filiale)
 *   approvisionnement sujet FOURNIT cible       (fournisseur → client)
 *   partenariat      sujet S'ASSOCIE à cible    (symétrique : ordre sans importance)
 *   gouvernance      sujet DIRIGE cible         (personne morale dirigeante → entité)
 * Références de nœuds : « Q123 » (Wikidata), « siren:123456789 », « lei:XXXXXXXXXXXXXXXXXXXX ».
 */

export const SCHEMA_VERSION = "1.0";

export const CATEGORIES = {
  capital: ["filiale", "controle", "participation", "co-controle"],
  approvisionnement: ["fournit", "sous-traite", "licence", "service"],
  partenariat: ["co-entreprise", "r-et-d", "consortium", "distribution"],
  gouvernance: ["dirigeant-personne-morale"]
};

/** Surfaces d'affichage : la carte et le globe ne montrent que le présent ; l'historique vit dans la fiche. */
export const SURFACES = ["carte", "graphe", "fiche"];

export const SOURCES = ["wikidata", "sirene", "gleif", "bodacc", "rapport", "site", "marche-public", "brevet", "manuel"];
export const METHODES = ["structure", "extraction-llm", "validation-manuelle", "calcule"];
export const BASES_CAPITAL = ["detention-capital", "consolidation-comptable", "droits-de-vote"];
export const ETAPES = ["matiere-premiere", "composant", "sous-ensemble", "systeme", "integration", "distribution", "service"];
export const SOURCING = ["unique", "limite", "multiple"];
export const TYPES_EVENEMENT = [
  "creation", "cessation", "changement-denomination", "changement-forme-juridique", "changement-siege",
  "acquisition", "cession", "fusion", "scission", "procedure-collective", "autre"
];
export const TERMINAUX = ["groupe-tete", "capital-disperse", "personne-physique", "controle-non-consolide", "chaine-interrompue", "co-controle", "inconnu"];

/**
 * Raisons d'exception de déclaration GLEIF (niveau 2) → terminal.
 *  NATURAL_PERSONS   : dirigée par des personnes physiques, sans entité intermédiaire ;
 *  NO_KNOWN_PERSON   : aucune personne officiellement déclarée (actionnariat diversifié) ;
 *  NON_CONSOLIDATING : dirigée par des PERSONNES MORALES qui ne publient pas de comptes consolidés (le contrôle existe, il est hors consolidation) ;
 *  NO_LEI, NON_PUBLIC, obstacles juridiques… : chaîne interrompue.
 */
export const categorieDepuisRaison = (raison) =>
  raison === "NATURAL_PERSONS" ? "personne-physique"
  : raison === "NO_KNOWN_PERSON" ? "capital-disperse"
  : raison === "NON_CONSOLIDATING" ? "controle-non-consolide"
  : raison ? "chaine-interrompue"
  : "inconnu";
export const STATUTS_CONTROLE = ["france", "ue", "hors-ue", "indetermine"];
/** Réserves sur le statut : ce que l'on ne sait pas du contrôle au-dessus du groupe tête. */
export const RESERVES_CONTROLE = ["capital-disperse", "personne-physique"];

export const UE27 = new Set([
  "AT", "BE", "BG", "HR", "CY", "CZ", "DK", "EE", "FI", "FR", "DE", "GR", "HU", "IE",
  "IT", "LV", "LT", "LU", "MT", "NL", "PL", "PT", "RO", "SK", "SI", "ES", "SE"
]);

export const REF = /^(Q\d+|siren:\d{9}|lei:[A-Z0-9]{20})$/;
export const PRODUIT_REF = /^prod:[a-z0-9-]+$/;
export const NIVEAUX_PRODUIT = ["matiere", "composant", "sous-ensemble", "systeme", "produit-fini", "service"];
export const SYSTEMES_NOMENCLATURE = ["NC8", "HS", "CPA", "PRODCOM", "NAF"];

/** Date partielle (« 2019 », « 2019-03 », « 2019-03-12 ») → borne basse / haute, comparables en chaîne. */
export const debutDe = (d) => (d ? `${d}${"-01-01".slice(d.length - 4)}`.slice(0, 10) : null);
export const finDe = (d) => (d ? `${d}${"-12-31".slice(d.length - 4)}`.slice(0, 10) : null);

/** Un énoncé ou un événement est actif à `date` s'il a commencé et ne s'est pas terminé. */
export function estActif(e, date = new Date().toISOString().slice(0, 10)) {
  if (e.statut === "invalide") return false;
  if (e.debut && debutDe(e.debut) > date) return false;
  if (e.fin && finDe(e.fin) < date) return false;
  return true;
}

/**
 * Surfaces où un énoncé peut apparaître. La règle « pas d'historique sur la carte et le globe »
 * est ici, à un seul endroit : un énoncé terminé, invalidé ou de gouvernance ne sort jamais de la fiche.
 */
export function surfacesDe(e, date) {
  if (e.categorie === "gouvernance" || e.statut === "invalide" || !estActif(e, date)) return ["fiche"];
  return e.affichage?.length ? e.affichage.filter((s) => SURFACES.includes(s)) : [...SURFACES];
}

export const surfacesEvenement = () => ["fiche"];

const pourcent = (p) => p === undefined || p === null || (typeof p === "number" && p >= 0 && p <= 100);
const intervalle = (x) =>
  !x || (["exacte", "min", "max"].every((k) => pourcent(x[k])) && (x.min === undefined || x.max === undefined || x.min <= x.max));

/** @returns {string[]} liste d'erreurs (vide = valide) */
export function validerEnonce(e) {
  const err = [];
  const types = CATEGORIES[e.categorie];
  if (!e.id) err.push("id manquant");
  if (!types) return [...err, `catégorie inconnue : ${e.categorie}`];
  if (!types.includes(e.type)) err.push(`type « ${e.type} » invalide pour ${e.categorie}`);
  for (const k of ["sujet", "cible"]) if (!REF.test(e[k] ?? "")) err.push(`${k} : référence invalide (${e[k]})`);
  if (e.sujet === e.cible) err.push("sujet = cible");
  if (!Array.isArray(e.sources) || e.sources.length === 0) err.push("aucune source : une relation sans provenance n'entre pas dans le graphe");
  for (const s of e.sources ?? []) {
    if (!SOURCES.includes(s.type)) err.push(`source de type inconnu : ${s.type}`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s.recupereLe ?? "")) err.push("source sans date de récupération (AAAA-MM-JJ)");
  }
  if (!(typeof e.confiance === "number" && e.confiance >= 0 && e.confiance <= 1)) err.push("confiance hors de [0, 1]");
  if (!METHODES.includes(e.methode)) err.push(`méthode inconnue : ${e.methode}`);
  if (!intervalle(e.part) || !intervalle(e.partVote)) err.push("part / partVote hors de [0, 100] ou min > max");
  if (e.base && !BASES_CAPITAL.includes(e.base)) err.push(`base de capital inconnue : ${e.base}`);
  if (e.categorie === "approvisionnement") {
    if (e.type === "fournit" && !e.produit) err.push("approvisionnement « fournit » sans produit");
    if (e.produit && !PRODUIT_REF.test(e.produit)) err.push(`produit : référence invalide (${e.produit})`);
    if (e.etape && !ETAPES.includes(e.etape)) err.push(`étape inconnue : ${e.etape}`);
    if (e.sourcing && !SOURCING.includes(e.sourcing)) err.push(`sourcing inconnu : ${e.sourcing}`);
    if (!pourcent(e.partDesAchatsClient) || !pourcent(e.partDuCAFournisseur)) err.push("part d'achats / de CA hors de [0, 100]");
  }
  if (e.debut && e.fin && debutDe(e.debut) > finDe(e.fin)) err.push("début postérieur à la fin");
  if (e.affichage?.some((s) => !SURFACES.includes(s))) err.push("surface d'affichage inconnue");
  if (e.affichage?.some((s) => s !== "fiche") && !estActif(e)) err.push("un énoncé terminé ne peut s'afficher que dans la fiche");
  return err;
}

export function validerEvenement(ev) {
  const err = [];
  if (!ev.id) err.push("id manquant");
  if (!TYPES_EVENEMENT.includes(ev.type)) err.push(`type d'événement inconnu : ${ev.type}`);
  if (!REF.test(ev.entite ?? "")) err.push("entité : référence invalide");
  if (ev.contrepartie && !REF.test(ev.contrepartie)) err.push("contrepartie : référence invalide");
  if (!ev.date) err.push("date manquante");
  if (!Array.isArray(ev.sources) || ev.sources.length === 0) err.push("aucune source");
  if (ev.affichage?.some((s) => s !== "fiche")) err.push("un événement ne s'affiche que dans la fiche (jamais sur la carte ni le globe)");
  return err;
}

/**
 * Statut de souveraineté = pays du SIÈGE du groupe tête (centre de décision), quand la chaîne est connue.
 * Terminaux concernés : groupe tête, capital dispersé, personne(s) physique(s). Chaîne interrompue, co-contrôle ou
 * inconnu : indéterminé, même si l'entité est française (une filiale française d'un groupe étranger n'est pas « France »).
 */
export function statutControle(terminal, pays) {
  if (!["groupe-tete", "capital-disperse", "personne-physique"].includes(terminal) || !pays) return "indetermine";
  return pays === "FR" ? "france" : UE27.has(pays) ? "ue" : "hors-ue";
}

/**
 * Deuxième mesure, distincte : pays du SIÈGE du groupe tête, quel que soit le contrôle au-dessus (y compris par des entités
 * sans comptes consolidés, dont la nationalité est inconnue). Elle dit où se trouve le centre de décision légal, pas qui contrôle.
 */
export function statutSiege(terminal, pays) {
  if (!["groupe-tete", "capital-disperse", "personne-physique", "controle-non-consolide"].includes(terminal) || !pays) return "indetermine";
  return pays === "FR" ? "france" : UE27.has(pays) ? "ue" : "hors-ue";
}

/** Terminaux qui appellent une réserve de lecture (qui contrôle réellement ? nationalité inconnue). */
export const TERMINAUX_A_RESERVE = ["capital-disperse", "personne-physique", "controle-non-consolide"];

/** Ce que le statut ne dit pas : nationalité des actionnaires finaux (capital dispersé) ou des personnes physiques. */
export const reserveControle = (terminal) => (RESERVES_CONTROLE.includes(terminal) ? terminal : null);
