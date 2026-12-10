"use client";

import { Checkbox } from "@codegouvfr/react-dsfr/Checkbox";
import { Badge } from "@codegouvfr/react-dsfr/Badge";
import type { Entreprise, Filiere } from "@/lib/types";

type Props = {
  filieres: Filiere[];
  entreprises: Entreprise[];
  actives: Set<string>;
  onToggle: (id: string) => void;
  modeSombre?: boolean;
};

/** Panneau de couches activables (pattern « layers » type OSIRIS, habillage DSFR). */
export default function LayerPanel({ filieres, entreprises, actives, onToggle, modeSombre = false }: Props) {
  const compte = (id: string) => entreprises.filter((e) => e.filiere === id).length;

  return (
    <div>
      <h2>Couches — filières</h2>
      <ul style={{ listStyle: "none", padding: 0, margin: 0 }}>
        {filieres.map((f) => (
          <li key={f.id}>
            {modeSombre ? (
              <div className="sr-item-filiere">
                <label style={{ display: "flex", alignItems: "center", gap: "0.5rem", cursor: "pointer" }}>
                  <input
                    type="checkbox"
                    checked={actives.has(f.id)}
                    onChange={() => onToggle(f.id)}
                    style={{ accentColor: f.couleur }}
                  />
                  <span className="sr-pastille" style={{ background: f.couleur }} />
                  {f.nom}
                </label>
                <Badge noIcon severity="info">
                  {compte(f.id)}
                </Badge>
              </div>
            ) : (
              <Checkbox
                key={f.id}
                legend={undefined}
                options={[
                  {
                    label: (
                      <span style={{ display: "inline-flex", alignItems: "center", gap: "0.5rem" }}>
                        <span className="sr-pastille" style={{ background: f.couleur }} />
                        {f.nom} ({compte(f.id)})
                      </span>
                    ),
                    nativeInputProps: {
                      checked: actives.has(f.id),
                      onChange: () => onToggle(f.id)
                    }
                  }
                ]}
              />
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
