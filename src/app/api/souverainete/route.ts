import { NextResponse } from "next/server";
import { getSouverainete } from "@/lib/enonces";

/** GET /api/souverainete — répartition des statuts de contrôle par filière, avec la couverture (calculé par npm run data:controle). */
export async function GET() {
  return NextResponse.json((await getSouverainete()) ?? { global: null, parFiliere: [] });
}
