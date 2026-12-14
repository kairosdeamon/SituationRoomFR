/**
 * Contrôle ultime et souveraineté, calculés (jamais saisis) à partir des énoncés de capital.
 * Règles : seuls comptent les énoncés ACTIFS ; « filiale » et « controle » contrôlent, « participation » non
 * (listée comme actionnaire non contrôlant) ; plusieurs contrôleurs distincts → co-contrôle ; cycle → inconnu.
 */
import { categorieDepuisRaison, estActif, reserveControle, statutControle, statutSiege, STATUTS_CONTROLE, TERMINAUX, TERMINAUX_A_RESERVE } from "../../src/lib/schema.mjs";

/** La raison d'exception GLEIF (stockée dans lei.json) fait foi sur la catégorie, qui a pu changer de définition. */
const categorieDe = (l) => (l?.terminal?.raison ? categorieDepuisRaison(l.terminal.raison) : l?.terminal?.categorie);

const PROFONDEUR_MAX = 8;
const CONTROLANTS = new Set(["filiale", "controle"]);

export function calculerControle({ entreprises, enonces, lei = [], sirensConnus = new Set(), date }) {
  const capital = enonces.filter((e) => e.categorie === "capital" && estActif(e, date));
  const parCible = Map.groupBy(capital, (e) => e.cible);
  const gouvernance = Map.groupBy(enonces.filter((e) => e.categorie === "gouvernance" && estActif(e, date)), (e) => e.cible);
  const leiParId = new Map(lei.map((l) => [l.id, l]));
  // terminal du groupe tête quand GLEIF le précise (exception de déclaration du parent ultime)
  const terminalParLeiTete = new Map(lei.filter((l) => l.terminal?.groupeTete?.lei && categorieDe(l) !== "groupe-tete").map((l) => [l.terminal.groupeTete.lei, categorieDe(l)]));
  const paysDe = (ref) => {
    if (ref.startsWith("lei:")) return lei.find((l) => l.terminal?.groupeTete?.lei === ref.slice(4))?.terminal.groupeTete.pays ?? null;
    const l = leiParId.get(ref);
    if (l) return l.terminal?.groupeTete?.pays ?? l.pays ?? null; // le pays du groupe tête prime sur celui de l'entité
    return sirensConnus.has(ref) ? "FR" : null;
  };

  const resultat = {};
  for (const e of entreprises) {
    const chaine = [e.id];
    const liens = [];
    let courant = e.id;
    let terminal = null;
    let motif = null;
    while (terminal === null) {
      const controlants = (parCible.get(courant) ?? []).filter((x) => CONTROLANTS.has(x.type));
      const sujets = [...new Set(controlants.map((x) => x.sujet))];
      if (sujets.length > 1 || (parCible.get(courant) ?? []).some((x) => x.type === "co-controle")) { terminal = "co-controle"; motif = `${sujets.length} contrôleurs distincts`; break; }
      if (sujets.length === 0) break;
      const lien = controlants.find((x) => x.sujet === sujets[0]);
      if (chaine.includes(lien.sujet)) { terminal = "inconnu"; motif = "cycle de participations"; break; }
      if (chaine.length > PROFONDEUR_MAX) { terminal = "inconnu"; motif = "profondeur maximale atteinte"; break; }
      chaine.push(lien.sujet);
      liens.push(lien);
      courant = lien.sujet;
    }
    const tete = chaine[chaine.length - 1];
    let confirme = false;
    if (terminal === null) {
      const precise = tete.startsWith("lei:") ? terminalParLeiTete.get(tete.slice(4)) : categorieDe(leiParId.get(tete));
      if (precise && precise !== "groupe-tete" && precise !== "inconnu" && precise !== "sans-lei") { terminal = precise; confirme = ["capital-disperse", "personne-physique"].includes(precise); }
      else terminal = chaine.length > 1 ? "groupe-tete" : "inconnu";
    }
    const pays = chaine.length > 1 ? paysDe(tete) : paysDe(e.id);
    const parts = liens.map((l) => l.part?.exacte);
    resultat[e.id] = {
      terminal,
      statut: statutControle(terminal, pays),
      statutSiege: statutSiege(terminal, pays),
      reserve: reserveControle(terminal),
      pays,
      groupeTete: chaine.length > 1 ? { ref: tete, libelle: liens.at(-1).sujetLibelle ?? null } : null,
      chaine,
      partEffective: liens.length && parts.every((p) => p !== undefined) ? Math.round(parts.reduce((a, p) => a * (p / 100), 1) * 10000) / 100 : null,
      completude: confirme || ["capital-disperse", "personne-physique"].includes(terminal) ? 1 : ["groupe-tete", "co-controle", "controle-non-consolide"].includes(terminal) ? 0.5 : 0.2,
      confiance: liens.length ? Math.min(...liens.map((l) => l.confiance)) : 0,
      motif,
      actionnairesNonControlants: (parCible.get(e.id) ?? []).filter((x) => !CONTROLANTS.has(x.type)).map((x) => ({ ref: x.sujet, part: x.part ?? null, libelle: x.sujetLibelle ?? null })),
      indicesGouvernance: (gouvernance.get(e.id) ?? []).map((g) => ({ ref: g.sujet, libelle: g.sujetLibelle ?? null, qualite: g.qualite ?? null }))
    };
  }
  return resultat;
}

/**
 * Souveraineté par filière, deux mesures :
 *  - parStatut      : qui contrôle (indéterminé tant que le contrôleur n'est pas identifié) ;
 *  - parStatutSiege : où est le siège du groupe tête (couverture plus large, à lire avec ses réserves).
 */
export function calculerSouverainete({ entreprises, controle, filieres }) {
  const repartition = (liste, champ) => {
    const total = liste.length;
    const effectifTotal = liste.reduce((a, e) => a + (e.employes ?? 0), 0);
    return Object.fromEntries(STATUTS_CONTROLE.map((st) => {
      const part = liste.filter((e) => controle[e.id]?.[champ] === st);
      const eff = part.reduce((a, e) => a + (e.employes ?? 0), 0);
      return [st, {
        n: part.length,
        pctN: total ? Math.round((part.length / total) * 1000) / 10 : 0,
        effectif: eff,
        pctEffectif: effectifTotal ? Math.round((eff / effectifTotal) * 1000) / 10 : 0,
        dontReserve: part.filter((e) => TERMINAUX_A_RESERVE.includes(controle[e.id]?.terminal)).length
      }];
    }));
  };
  const agreger = (liste) => {
    const total = liste.length;
    const parStatut = repartition(liste, "statut");
    const parStatutSiege = repartition(liste, "statutSiege");
    const couv = (r) => (total ? Math.round(((total - r.indetermine.n) / total) * 1000) / 10 : 0);
    return {
      n: total,
      effectif: liste.reduce((a, e) => a + (e.employes ?? 0), 0),
      parStatut, parStatutSiege,
      parTerminal: Object.fromEntries(TERMINAUX.map((t) => [t, liste.filter((e) => controle[e.id]?.terminal === t).length])),
      couverturePct: couv(parStatut),
      couvertureSiegePct: couv(parStatutSiege)
    };
  };
  return {
    global: agreger(entreprises),
    parFiliere: filieres.map((f) => ({ filiere: f.id, nom: f.nom, ...agreger(entreprises.filter((e) => e.filiere === f.id)) })).filter((f) => f.n > 0)
  };
}
