import SituationClient from "./SituationClient";
import { getGraphData } from "@/lib/data";
import { getControle, getEnonces } from "@/lib/enonces";

export const metadata = {
  title: "Situation room — Situation Room France"
};

export default async function Page() {
  const [data, enonces, controle] = await Promise.all([
    getGraphData(),
    // la carte et le globe ne reçoivent que des relations ACTIVES ; l'historique reste dans la fiche
    getEnonces("carte", ["capital", "approvisionnement", "partenariat"]),
    getControle()
  ]);
  const liensCarte = enonces.map(({ id, categorie, type, sujet, cible }) => ({ id, categorie, type, sujet, cible }));
  return <SituationClient data={data} liensCarte={liensCarte} controle={controle} />;
}
