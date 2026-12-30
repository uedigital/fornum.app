import { existsSync, readdirSync } from "node:fs";
import type { NextConfig } from "next";

// logotipos colocados à mão em public/marcas: a lista entra no build (ver integracoes/brand-mark.tsx)
const marcas = existsSync("public/marcas") ? readdirSync("public/marcas").filter((f) => /\.(svg|png)$/.test(f)) : [];

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  env: { MARCAS: marcas.join(",") },
};

export default nextConfig;
