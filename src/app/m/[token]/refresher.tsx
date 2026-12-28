"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/** Busca pedidos novos a cada 20 s enquanto a página estiver aberta. */
export function Refresher() {
  const router = useRouter();
  useEffect(() => {
    const id = window.setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, 20_000);
    return () => window.clearInterval(id);
  }, [router]);
  return null;
}
