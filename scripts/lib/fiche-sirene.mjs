/**
 * Fiche d'identité + événements + relations de gouvernance (personnes morales dirigeantes) depuis l'API Recherche d'Entreprises.
 * Les dirigeants personnes physiques ne sont JAMAIS lus ni stockés (hors périmètre du projet).
 */

export function ficheDepuisSirene(entreprise, c, dateISO) {
  const siege = c.siege ?? {};
  const finances = Object.entries(c.finances ?? {})
    .map(([annee, v]) => ({ annee: Number(annee), ca: v.ca ?? null, resultatNet: v.resultat_net ?? null }))
    .sort((a, b) => b.annee - a.annee);
  return {
    id: entreprise.id,
    siren: c.siren,
    nomSirene: c.nom_complet ?? null,
    natureJuridique: c.nature_juridique ?? null,
    categorieEntreprise: c.categorie_entreprise ?? null,
    etatAdministratif: c.etat_administratif ?? null,
    dateCreation: c.date_creation ?? null,
    dateFermeture: c.date_fermeture ?? null,
    trancheEffectif: c.tranche_effectif_salarie ?? null,
    finances,
    nombreEtablissements: c.nombre_etablissements ?? null,
    nombreEtablissementsOuverts: c.nombre_etablissements_ouverts ?? null,
    siege: { adresse: siege.adresse ?? null, codePostal: siege.code_postal ?? null, commune: siege.libelle_commune ?? null },
    sources: [{ type: "sirene", url: `https://annuaire-entreprises.data.gouv.fr/entreprise/${c.siren}`, identifiant: c.siren, recupereLe: dateISO }],
    recupereLe: dateISO
  };
}

/** Événements de fiche (jamais affichés sur la carte ni le globe). */
export function evenementsDepuisSirene(entreprise, c, dateISO) {
  const src = [{ type: "sirene", url: `https://annuaire-entreprises.data.gouv.fr/entreprise/${c.siren}`, identifiant: c.siren, recupereLe: dateISO }];
  const ev = [];
  if (c.date_creation) ev.push({ id: `ev:creation:${entreprise.id}`, entite: entreprise.id, type: "creation", date: c.date_creation, libelle: "Création de l'unité légale", sources: src, confiance: 0.95, affichage: ["fiche"] });
  if (c.date_fermeture) ev.push({ id: `ev:cessation:${entreprise.id}`, entite: entreprise.id, type: "cessation", date: c.date_fermeture, libelle: "Cessation d'activité de l'unité légale", sources: src, confiance: 0.95, affichage: ["fiche"] });
  return ev;
}

/** Une personne morale qui dirige l'entité (ex. société mère présidente d'une SAS) : indice de contrôle, pas une preuve de capital. */
export function gouvernanceDepuisSirene(entreprise, c, dateISO, idParSiren) {
  return (c.dirigeants ?? [])
    .filter((d) => d.type_dirigeant === "personne morale" && /^\d{9}$/.test(d.siren ?? ""))
    .map((d) => ({
      id: `gouvernance:${d.siren}>${entreprise.id}:${(d.qualite ?? "autre").toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
      categorie: "gouvernance", type: "dirigeant-personne-morale",
      sujet: idParSiren.get(d.siren) ?? `siren:${d.siren}`, cible: entreprise.id,
      sujetLibelle: d.denomination ?? null, qualite: d.qualite ?? null,
      sources: [{ type: "sirene", url: `https://annuaire-entreprises.data.gouv.fr/entreprise/${c.siren}`, identifiant: `${c.siren} dirigeants`, recupereLe: dateISO }],
      confiance: 0.6, methode: "structure"
    }));
}
