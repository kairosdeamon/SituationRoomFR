import SituationClient from "./SituationClient";
import { getGraphData } from "@/lib/data";

export const metadata = {
  title: "Situation room — Situation Room France"
};

export default async function Page() {
  const data = await getGraphData();
  return <SituationClient data={data} />;
}
