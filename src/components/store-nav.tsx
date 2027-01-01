"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { FornumSymbol, Wordmark } from "./brand";
import { useDiningSettings } from "@/lib/store-settings";
import { StoreLinks } from "./store-links";
import { TopNav } from "./top-nav";
import type { DiningSettings } from "@/lib/types";
import type { Role } from "@/lib/roles";
import { sectionsFor } from "@/lib/sections";

/** role vazio = ainda carregando: esconde o que é só do Administrador. */
export function StoreNav({ storeName, city, slug, sub, dining, account, role }: { storeName: string; city: string; slug: string; sub: string; dining: DiningSettings; account?: React.ReactNode; role?: Role }) {
  const path = usePathname();
  const d = useDiningSettings(dining);
  return (
    <header className="topbar">
      <Link href="/loja" className="brand" aria-label="Fornum, início">
        <FornumSymbol size={30} />
        <Wordmark size={22} />
      </Link>
      <TopNav items={sectionsFor(role ?? "gerente", d.enabled)} path={path} />
      <StoreLinks storeName={storeName} city={city} slug={slug} sub={sub} />
      {account}
    </header>
  );
}
