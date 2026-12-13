import { NextResponse, type NextRequest } from "next/server";
import { estSurface, getEnonces } from "@/lib/enonces";

/**
 * GET /api/enonces?surface=carte|graphe|fiche&categorie=capital,approvisionnement
 * Une carte ou un globe n'obtient que des relations actives ; l'historique reste réservé à la fiche.
 */
export async function GET(request: NextRequest) {
  const surface = request.nextUrl.searchParams.get("surface") ?? "graphe";
  if (!estSurface(surface)) return NextResponse.json({ erreur: "surface inconnue (carte, graphe ou fiche)" }, { status: 400 });
  const categories = request.nextUrl.searchParams.get("categorie")?.split(",").filter(Boolean);
  return NextResponse.json(await getEnonces(surface, categories));
}
