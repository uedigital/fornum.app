import { existsSync, readdirSync, readFileSync } from "node:fs";
import type { NextConfig } from "next";

// logotipos colocados à mão em public/marcas: a lista entra no build (ver integracoes/brand-mark.tsx)
const marcas = existsSync("public/marcas") ? readdirSync("public/marcas")
  // selo de texto (data-selo) é só para a página de vendas: o painel mostra o nome até chegar o arquivo oficial
  .filter((f) => /\.(svg|png)$/.test(f) && !(f.endsWith(".svg") && readFileSync(`public/marcas/${f}`, "utf8").includes("data-selo"))) : [];

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  env: { MARCAS: marcas.join(",") },
};

export default nextConfig;
