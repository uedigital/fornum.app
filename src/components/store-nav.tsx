"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { FornumSymbol, Wordmark } from "./brand";
import { useDiningSettings } from "@/lib/store-settings";
import { StoreLinks } from "./store-links";
import type { DiningSettings } from "@/lib/types";
import { canOpen, homeOf, type Role } from "@/lib/roles";

const sections = [
  { href: "/loja/pedidos", label: "Pedidos" },
  { href: "/loja/mesas", label: "Mesas" },
  { href: "/cozinha", label: "Cozinha" },
  { href: "/loja/entrega", label: "Entrega" },
  { href: "/loja/motoboys", label: "Motoboys" },
  { href: "/loja/cardapio", label: "Cardápio" },
  { href: "/loja/clientes", label: "Clientes" },
  { href: "/loja/caixa", label: "Caixa" },
  { href: "/loja/financeiro", label: "Financeiro" },
  { href: "/loja/integracoes", label: "Integrações" },
  { href: "/loja/configuracoes", label: "Configurações" },
] as const;

/** role vazio = ainda carregando: esconde o que é só do Administrador. */
export function StoreNav({ storeName, city, slug, dining, account, role }: { storeName: string; city: string; slug: string; dining: DiningSettings; account?: React.ReactNode; role?: Role }) {
  const path = usePathname();
  const [d] = useDiningSettings(dining);
  return (
    <header className="topbar">
      <Link href={role === "admin" ? "/" : homeOf(role ?? "gerente")} className="brand" aria-label="Fornum, início">
        <FornumSymbol size={30} />
        <Wordmark size={22} />
      </Link>
      <nav className="topnav" aria-label="Seções">
        {sections.filter((s) => (s.href !== "/loja/mesas" || d.enabled) && canOpen(role ?? "gerente", s.href)).map((s) => (
          <Link key={s.href} href={s.href} aria-current={path.startsWith(s.href) ? "page" : undefined}>
            {s.label}
          </Link>
        ))}
      </nav>
      <StoreLinks storeName={storeName} city={city} slug={slug} />
      {account}
    </header>
  );
}
