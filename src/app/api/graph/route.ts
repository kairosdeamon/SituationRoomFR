import { NextResponse, type NextRequest } from "next/server";
import { getGraphData } from "@/lib/data";

/**
 * Sert le sous-graphe en JSON — le pattern « API → front » (type MTS) :
 * le front consomme des sous-graphes filtrés par filière.
 * À terme, cette route interrogera Neo4j (projection du KG) au lieu du JSON statique.
 */
export async function GET(request: NextRequest) {
  const filiere = request.nextUrl.searchParams.get("filiere");
  const data = await getGraphData();

  if (!filiere) {
    return NextResponse.json(data);
  }

  return NextResponse.json({
    filieres: data.filieres.filter((f) => f.id === filiere),
    entreprises: data.entreprises.filter((e) => e.filiere === filiere),
    relations: data.relations.filter((r) => {
      const src = data.entreprises.find((e) => e.id === r.source);
      return src?.filiere === filiere;
    })
  });
}
