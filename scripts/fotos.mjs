// Gera as versões menores das fotos fixas (public/fotos). Rode depois de pôr ou trocar uma foto: node scripts/fotos.mjs
import { mkdirSync, readdirSync } from "node:fs";
import sharp from "sharp";

// larguras que src/lib/img.ts pede para cada tipo de foto
const larguras = (nome) => (nome === "capa" ? [480, 800, 1200] : nome === "logo" ? [160, 240] : [200, 300, 480, 600]);

for (const loja of readdirSync("public/fotos")) {
  const dir = `public/fotos/${loja}`;
  mkdirSync(`${dir}/w`, { recursive: true });
  for (const arquivo of readdirSync(dir).filter((f) => f.endsWith(".webp"))) {
    const nome = arquivo.slice(0, -5);
    for (const w of larguras(nome)) await sharp(`${dir}/${arquivo}`).resize({ width: w, withoutEnlargement: true }).webp({ quality: 72 }).toFile(`${dir}/w/${nome}-${w}.webp`);
  }
}
