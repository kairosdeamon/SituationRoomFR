/** Import d'un tableur de relations fournisseur → client (CSV) : de la curation humaine vers des énoncés de provenance « manuel ». */
import { NIVEAUX_PRODUIT, SYSTEMES_NOMENCLATURE } from "../../src/lib/schema.mjs";

/** Parseur CSV minimal (guillemets, virgules et points-virgules, retours à la ligne dans les champs). */
export function parserCsv(texte) {
  const sep = texte.split("\n")[0].includes(";") ? ";" : ",";
  const lignes = [];
  let champ = "", ligne = [], q = false;
  for (let i = 0; i < texte.length; i++) {
    const c = texte[i];
    if (q) {
      if (c === '"' && texte[i + 1] === '"') { champ += '"'; i++; } else if (c === '"') q = false; else champ += c;
    } else if (c === '"') q = true;
    else if (c === sep) { ligne.push(champ); champ = ""; }
    else if (c === "\n" || c === "\r") { if (c === "\r" && texte[i + 1] === "\n") i++; ligne.push(champ); lignes.push(ligne); ligne = []; champ = ""; }
    else champ += c;
  }
  if (champ || ligne.length) { ligne.push(champ); lignes.push(ligne); }
  const [entete, ...corps] = lignes.filter((l) => l.some((x) => x.trim() !== ""));
  return corps.map((l) => Object.fromEntries(entete.map((h, i) => [h.trim(), (l[i] ?? "").trim()])));
}

const slug = (s) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const nombre = (v) => (v === "" || v === undefined ? undefined : Number(String(v).replace(",", ".")));

/** @param {(ref: string) => string | null} resoudre  SIREN, « siren:… » ou QID → référence de nœud */
export function ligneVersEnonce(l, resoudre, dateISO) {
  const erreurs = [];
  const sujet = resoudre(l.fournisseur), cible = resoudre(l.client);
  if (!sujet) erreurs.push(`fournisseur illisible : ${l.fournisseur}`);
  if (!cible) erreurs.push(`client illisible : ${l.client}`);
  let produit;
  let prod;
  if (l.produit) {
    const code = l.produit_code ? `-${slug(l.produit_code)}` : "";
    produit = `prod:${slug(l.produit)}${code}`;
    if (l.produit_systeme && !SYSTEMES_NOMENCLATURE.includes(l.produit_systeme)) erreurs.push(`système de nomenclature inconnu : ${l.produit_systeme}`);
    if (l.produit_niveau && !NIVEAUX_PRODUIT.includes(l.produit_niveau)) erreurs.push(`niveau de produit inconnu : ${l.produit_niveau}`);
    prod = { id: produit, libelle: l.produit, nomenclature: l.produit_systeme && l.produit_code ? { systeme: l.produit_systeme, code: l.produit_code } : null, niveau: l.produit_niveau || null };
  }
  const type = l.type || "fournit";
  const enonce = {
    id: `approvisionnement:${sujet}>${cible}:${produit ?? type}`.replace(/\s+/g, ""),
    categorie: "approvisionnement", type, sujet, cible,
    ...(produit && { produit }),
    ...(l.etape && { etape: l.etape }),
    ...(l.rang && { rang: Number(l.rang) }),
    ...(l.sourcing && { sourcing: l.sourcing }),
    ...(nombre(l.part_achats_client_pct) !== undefined && { partDesAchatsClient: nombre(l.part_achats_client_pct) }),
    ...(nombre(l.part_ca_fournisseur_pct) !== undefined && { partDuCAFournisseur: nombre(l.part_ca_fournisseur_pct) }),
    ...(l.site_pays && { site: { pays: l.site_pays } }),
    ...(l.debut && { debut: l.debut }), ...(l.fin && { fin: l.fin }),
    sources: [{ type: l.source_type || "manuel", ...(l.source_url && { url: l.source_url }), ...(l.source_extrait && { extrait: l.source_extrait }), recupereLe: l.source_date || dateISO }],
    confiance: nombre(l.confiance) ?? 0.7, methode: "validation-manuelle"
  };
  return { enonce, produit: prod, erreurs };
}
