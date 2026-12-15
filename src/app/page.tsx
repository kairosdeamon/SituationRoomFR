import AccueilClient from "./AccueilClient";
import { getGraphData } from "@/lib/data";
import { getSouverainete } from "@/lib/enonces";
import type { SouveraineteData } from "@/lib/types";

/** Un souverainete.json d'une version antérieure (sans « parStatutSiege ») est ignoré plutôt que de faire échouer le build. */
const aJour = (s: unknown): s is SouveraineteData => {
  const g = (s as SouveraineteData | null)?.global;
  return !!g?.parStatut && !!g?.parStatutSiege && Array.isArray((s as SouveraineteData).parFiliere);
};

export default async function Page() {
  const [data, souverainete] = await Promise.all([getGraphData(), getSouverainete()]);
  return <AccueilClient data={data} souverainete={aJour(souverainete) ? souverainete : null} />;
}
