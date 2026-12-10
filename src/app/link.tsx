import Link from "next/link";
import type { ReactNode } from "react";
import type { RegisteredLinkProps } from "@codegouvfr/react-dsfr/link";

export function getLink(props: RegisteredLinkProps & { children: ReactNode }) {
  return <Link {...(props as React.ComponentProps<typeof Link>)} />;
}
