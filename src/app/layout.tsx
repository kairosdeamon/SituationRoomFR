import { DsfrHeadBase } from "@codegouvfr/react-dsfr/next-app-router/DsfrHead";
import { StartDsfrOnHydration } from "@codegouvfr/react-dsfr/next-app-router";
import { createGetHtmlAttributes } from "@codegouvfr/react-dsfr/next-app-router/server-only-index";
import type { DefaultColorScheme } from "@codegouvfr/react-dsfr/next-app-router";
import "./globals.css";
import { getLink } from "./link";
import { DsfrProvider } from "@/components/DsfrProvider";

const defaultColorScheme: DefaultColorScheme = "system";
const { getHtmlAttributes } = createGetHtmlAttributes({ defaultColorScheme });

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html {...getHtmlAttributes({ lang: "fr" })}>
      <head>
        <DsfrHeadBase
          Link={(p: Parameters<typeof getLink>[0]) => getLink(p)}
          preloadFonts={["Marianne-Regular", "Marianne-Bold"]}
        />
      </head>
      <body>
        <StartDsfrOnHydration />
        <DsfrProvider lang="fr" defaultColorScheme={defaultColorScheme}>
          {children}
        </DsfrProvider>
      </body>
    </html>
  );
}
