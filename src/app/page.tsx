import AccueilClient from "./AccueilClient";
import { getGraphData } from "@/lib/data";
import { getSouverainete } from "@/lib/enonces";
import type { SouveraineteData } from "@/lib/types";

export default async function Page() {
  const [data, souverainete] = await Promise.all([getGraphData(), getSouverainete()]);
  return <AccueilClient data={data} souverainete={souverainete as SouveraineteData | null} />;
}
