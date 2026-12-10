"use client";

import { Header } from "@codegouvfr/react-dsfr/Header";
import { Footer } from "@codegouvfr/react-dsfr/Footer";

export function AppHeader() {
  return (
    <Header
      brandTop={
        <>
          Situation Room
          <br />
          France
        </>
      }
      serviceTitle="Cartographie des filières industrielles"
      serviceTagline="Graphe de connaissances des acteurs industriels français — données ouvertes"
      homeLinkProps={{ href: "/", title: "Accueil — Situation Room France" }}
      navigation={[
        {
          linkProps: { href: "/", target: "_self" },
          text: "Vue analyse"
        },
        {
          linkProps: { href: "/situation", target: "_self" },
          text: "Situation room"
        },
        {
          linkProps: { href: "/api/graph", target: "_blank" },
          text: "API"
        }
      ]}
    />
  );
}

export function AppFooter() {
  return (
    <Footer
      accessibility="partially compliant"
      contentDescription="Projet open source d'analyse sectorielle du tissu industriel français, alimenté par Wikidata, Sirene et l'extraction LLM. Ce service n'est pas un site officiel de l'État."
      brandTop={
        <>
          Situation Room
          <br />
          France
        </>
      }
      homeLinkProps={{ href: "/", title: "Accueil — Situation Room France" }}
      termsLinkProps={{
        href: "https://github.com/kairosdeamon/SituationRoomFR",
        target: "_blank"
      }}
      bottomItems={[
        {
          iconId: "fr-icon-external-link-line",
          text: "Données : Wikidata (CC0)",
          linkProps: { href: "https://www.wikidata.org", target: "_blank" }
        },
        {
          iconId: "fr-icon-external-link-line",
          text: "Design : DSFR",
          linkProps: {
            href: "https://www.systeme-de-design.gouv.fr/",
            target: "_blank"
          }
        }
      ]}
    />
  );
}
