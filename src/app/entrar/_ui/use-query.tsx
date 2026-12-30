"use client";

import { useSyncExternalStore } from "react";

const semAssinatura = () => () => {};

/**
 * Parâmetros do endereço sem useSearchParams: o HTML sai inteiro já no build (sem pedaço
 * que chega depois) e, na hidratação, o navegador usa o mesmo vazio do servidor.
 */
export function useQuery() {
  return new URLSearchParams(useSyncExternalStore(semAssinatura, () => window.location.search, () => ""));
}

/** Para onde voltar depois de entrar, dentro do formulário do Google. */
export function VoltaInput() {
  return <input type="hidden" name="volta" value={useQuery().get("volta") ?? ""} />;
}
