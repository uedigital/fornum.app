// Gera os PNG e ICO da marca a partir dos SVG (usa o sharp que vem com o Next).
// Rodar da raiz: node scripts/icones.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";

const sharp = createRequire(import.meta.url)("sharp");
const favicon = readFileSync("src/app/icon.svg");
const app = readFileSync("desktop/build/fornum-app.svg");

const png = (svg, size) => sharp(svg, { density: (72 * 512) / (svg === app ? 512 : 16) }).resize(size, size).png().toBuffer();

/** ICO com PNG dentro: cabeçalho de 6 bytes e uma entrada de 16 bytes por tamanho. */
async function ico(svg, sizes) {
  const images = await Promise.all(sizes.map((s) => png(svg, s)));
  const head = Buffer.alloc(6 + 16 * sizes.length);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(sizes.length, 4);
  let offset = head.length;
  images.forEach((img, i) => {
    const e = 6 + 16 * i;
    head.writeUInt8(sizes[i] % 256, e);
    head.writeUInt8(sizes[i] % 256, e + 1);
    head.writeUInt16LE(1, e + 4);
    head.writeUInt16LE(32, e + 6);
    head.writeUInt32LE(img.length, e + 8);
    head.writeUInt32LE(offset, e + 12);
    offset += img.length;
  });
  return Buffer.concat([head, ...images]);
}

writeFileSync("src/app/favicon.ico", await ico(favicon, [16, 32, 48]));
// o iOS arredonda sozinho: fundo cheio, sem transparência nos cantos
writeFileSync("src/app/apple-icon.png", await sharp(await png(app, 180)).flatten({ background: "#FAF6F0" }).png().toBuffer());
writeFileSync("desktop/build/icon.png", await png(app, 512));
writeFileSync("desktop/build/icon.ico", await ico(app, [16, 24, 32, 48, 64, 128, 256]));
