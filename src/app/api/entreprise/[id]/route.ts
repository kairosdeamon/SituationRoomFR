import { NextResponse, type NextRequest } from "next/server";
import { getFiche } from "@/lib/enonces";

/** GET /api/entreprise/Q49053 — fiche complète, historique compris (jamais utilisé pour la carte ni le globe). */
export async function GET(_request: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const fiche = await getFiche(id);
  return fiche ? NextResponse.json(fiche) : NextResponse.json({ erreur: "entreprise inconnue" }, { status: 404 });
}
