import AccueilClient from "./AccueilClient";
import { getGraphData } from "@/lib/data";

export default async function Page() {
  const data = await getGraphData();
  return <AccueilClient data={data} />;
}
