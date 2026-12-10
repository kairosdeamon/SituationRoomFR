"use client";

import { DsfrProviderBase, type DefaultColorScheme } from "@codegouvfr/react-dsfr/next-app-router";
import { getLink } from "@/app/link";

export function DsfrProvider(props: {
  children: React.ReactNode;
  lang: string;
  defaultColorScheme: DefaultColorScheme;
}) {
  return (
    <DsfrProviderBase
      {...props}
      Link={(p: Parameters<typeof getLink>[0]) => getLink(p)}
    />
  );
}
