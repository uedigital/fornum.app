"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { FornumSymbol, Wordmark } from "./brand";

const sections = [
  { href: "/loja/pedidos", label: "Pedidos" },
  { href: "/loja/mesas", label: "Mesas" },
  { href: "/cozinha", label: "Cozinha" },
  { href: "/loja/entrega", label: "Entrega" },
  { href: "/loja/motoboys", label: "Motoboys" },
  { href: "/loja/cardapio", label: "Cardápio" },
  { href: "/loja/clientes", label: "Clientes" },
  { href: "/loja/financeiro", label: "Financeiro" },
] as const;

export function StoreNav({ storeName, city }: { storeName: string; city: string }) {
  const path = usePathname();
  return (
    <header className="topbar">
      <Link href="/" className="brand" aria-label="Fornum, início">
        <FornumSymbol size={30} />
        <Wordmark size={22} />
      </Link>
      <nav className="topnav" aria-label="Seções">
        {sections.map((s) => (
          <Link key={s.href} href={s.href} aria-current={path.startsWith(s.href) ? "page" : undefined}>
            {s.label}
          </Link>
        ))}
      </nav>
      <div className="topbar-store">
        <strong>{storeName}</strong>
        <span>{city}</span>
      </div>
    </header>
  );
}
