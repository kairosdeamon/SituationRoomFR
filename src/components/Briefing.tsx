import { formatCA, formatEffectif } from "@/lib/types";
import type { Entreprise, Relation } from "@/lib/types";

/** Briefing statique généré à partir du jeu de données courant (placeholder du LLM de briefing). */
export function genererBriefing(entreprises: Entreprise[], relations: number): string {
  if (entreprises.length === 0) {
    return "Aucune entreprise dans la sélection courante.";
  }
  const totalEffectif = entreprises.reduce((s, e) => s + (e.employes ?? 0), 0);
  const totalCA = entreprises.reduce((s, e) => s + (e.chiffreAffaires ?? 0), 0);
  const top = [...entreprises]
    .sort((a, b) => (b.employes ?? 0) - (a.employes ?? 0))
    .slice(0, 3)
    .map((e) => `${e.nom} (${formatEffectif(e.employes)} salariés)`)
    .join(", ");

  return [
    `${entreprises.length} entités suivies — ${formatEffectif(totalEffectif)} salariés cumulés, ${formatCA(totalCA)} de chiffre d'affaires cumulé.`,
    `Têtes de file : ${top}.`,
    `${relations} relations inter-entreprises cartographiées (filiales, prises de participation) depuis Wikidata.`,
    "Prochaine étape : extraction LLM des relations fournisseurs depuis les sites corporates (cf. roadmap)."
  ].join("\n\n");
}
