// Gera as imagens de compartilhamento (public/og, 1200x630) a partir de src/lib/chamadas.ts.
// Rode depois de mudar uma chamada: node --experimental-strip-types scripts/og.mjs   (CHROME= muda o navegador)
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { CHAMADAS, INICIO } from "../src/lib/chamadas.ts";

const CHROME = process.env.CHROME ?? "google-chrome";
const marca = readFileSync("src/components/brand.tsx", "utf8");
const CLOCHE = /CLOCHE = "([^"]+)"/.exec(marca)[1];
const WORD = /WORD = "([^"]+)"/.exec(marca)[1];
const CORES = { terracota: ["#8C2A15", "#FAF6F0"], cacau: ["#3E1C13", "#FAF6F0"], claro: ["#F3ECE2", "#3E1C13"] };
const b64 = (f) => readFileSync(f).toString("base64");
const fonte = b64("node_modules/@fontsource-variable/bricolage-grotesque/files/bricolage-grotesque-latin-wght-normal.woff2");

const html = ({ frase, apoio, foto, topo = 0, fundo }) => {
  const [bg, fg] = CORES[fundo];
  const logo = fundo === "claro" ? "#8C2A15" : fg;
  const corpo = frase.length > 52 ? 60 : 70;
  return `<!doctype html><meta charset="utf-8"><style>
@font-face{font-family:B;src:url(data:font/woff2;base64,${fonte});font-weight:200 800}
*{margin:0;box-sizing:border-box}
body{width:1200px;height:630px;overflow:hidden;position:relative;background:${bg};color:${fg};font-family:B}
.t{position:absolute;left:72px;top:0;width:640px;height:630px;display:flex;flex-direction:column;justify-content:space-between;padding:64px 0 60px}
.l{display:flex;align-items:center;gap:14px;color:${logo}}
h1{font-size:${corpo}px;line-height:1.06;letter-spacing:-.03em;font-weight:800;text-wrap:balance}
p{font-size:30px;line-height:1.3;font-weight:500;text-wrap:balance}
.f{position:absolute;right:72px;top:56px;width:384px;height:640px;padding:12px;border-radius:44px;background:${fundo === "cacau" ? "#D97E5D" : "#3E1C13"}}
.f div{height:100%;overflow:hidden;border-radius:33px;background:#FFFDF9}
.f img{display:block;width:100%;transform:translateY(-${topo}%)}
</style><div class="t"><div class="l"><svg viewBox="0 10 120 88" width="66" height="48" fill="currentColor"><rect x="52" y="11" width="16" height="11" rx="5"/><rect x="55" y="17" width="10" height="10"/><path d="${CLOCHE}"/><rect y="82" width="120" height="15" rx="4"/></svg><svg viewBox="1 -710 3445 721" width="186" height="39" fill="currentColor"><path d="${WORD}"/></svg></div><h1>${frase}</h1><p>${apoio}</p></div>
<div class="f"><div><img src="data:image/webp;base64,${b64(`public/vendas/${foto}.webp`)}"></div></div>`;
};

mkdirSync("public/og", { recursive: true });
const dir = mkdtempSync(join(tmpdir(), "og-"));
for (const c of [INICIO, ...CHAMADAS]) {
  writeFileSync(join(dir, "a.html"), html(c));
  execFileSync(CHROME, ["--headless", "--no-sandbox", "--hide-scrollbars", "--force-device-scale-factor=2", "--window-size=1200,630", `--screenshot=${join(dir, "a.png")}`, `file://${join(dir, "a.html")}`], { stdio: "ignore" });
  const { size } = await sharp(join(dir, "a.png")).resize(1200, 630).jpeg({ quality: 84, mozjpeg: true }).toFile(`public/og/${c.slug}.jpg`);
  console.log(c.slug, Math.round(size / 1024), "KB");
}
rmSync(dir, { recursive: true });
