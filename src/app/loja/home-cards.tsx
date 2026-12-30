"use client";

import Link from "next/link";
import { AreaIcon } from "@/components/area-icons";
import type { Role } from "@/lib/roles";
import { sectionsFor } from "@/lib/sections";
import { useDiningSettings } from "@/lib/store-settings";
import type { DiningSettings } from "@/lib/types";

/** Um cartão por área que o nível abre, na ordem do menu. No navegador porque Mesas liga e desliga por lá. */
export function HomeCards({ role, dining }: { role: Role; dining: DiningSettings }) {
  const [d] = useDiningSettings(dining);
  return (
    <ul className="inicio-grid" aria-label="Áreas do painel">
      {sectionsFor(role, d.enabled).map((s) => (
        <li key={s.href}>
          <Link href={s.href} className="int-card inicio-card">
            <AreaIcon name={s.icon} size={56} />
            <h2>{s.label}</h2>
            <p>{s.text}</p>
          </Link>
        </li>
      ))}
    </ul>
  );
}
