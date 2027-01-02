// Abre o app de verdade contra um Fornum de mentira em 127.0.0.1. O WhatsApp Web é substituído por uma
// página local, então nada sai para a internet. Uso (Linux): xvfb-run -a npm run test:e2e -- --no-sandbox
const { app, session, shell, Menu } = require("electron");
const assert = require("node:assert/strict");
const http = require("node:http");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

process.env.FORNUM_DEV_ALLOW_LOCALHOST = "1";
const userData = fs.mkdtempSync(path.join(os.tmpdir(), "fornum-e2e-"));
app.setPath("userData", userData);

const external = [];
shell.openExternal = async (url) => { external.push(url); };

// WAV de 1 s de silêncio
const wav = Buffer.alloc(44 + 8000, 128);
wav.write("RIFF", 0); wav.writeUInt32LE(36 + 8000, 4); wav.write("WAVEfmt ", 8); wav.writeUInt32LE(16, 16);
wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22); wav.writeUInt32LE(8000, 24); wav.writeUInt32LE(8000, 28);
wav.writeUInt16LE(1, 32); wav.writeUInt16LE(8, 34); wav.write("data", 36); wav.writeUInt32LE(8000, 40);

const PAGE = `<!doctype html><meta charset="utf-8"><title>Fornum teste</title>
<body style="font-family:sans-serif;padding:24px"><h1>Fornum (servidor de teste)</h1><p id="log"></p>
<a id="ext" href="https://example.com/fora">link externo</a> <a id="wa" href="https://wa.me/5585988887777" target="_blank">wa.me</a>
<script>
window.result = {};
(async () => {
  result.version = window.fornumDesktop && fornumDesktop.version;
  result.context = new AudioContext().state;
  try { await new Audio("/som.wav").play(); result.audio = "tocou"; } catch (e) { result.audio = e.name; }
  result.opened = await fornumDesktop.openWhatsApp("5551999990000");
  log.textContent = JSON.stringify(result);
})();
</script>`;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, what) {
  for (let i = 0; i < 100; i++) {
    if (await fn()) return;
    await sleep(100);
  }
  throw new Error(`tempo esgotado: ${what}`);
}

const asked = [];
let main;

async function run() {
  const server = http.createServer((req, res) => {
    if (req.url === "/som.wav") return res.writeHead(200, { "content-type": "audio/wav" }).end(wav);
    res.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end(PAGE);
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const origin = `http://127.0.0.1:${server.address().port}`;

  await until(() => main.panels().frame, "janela");
  const { win, frame, fornum, whatsapp } = main.panels();
  const inFrame = (js) => frame.webContents.executeJavaScript(js);
  const inFornum = (js) => fornum.webContents.executeJavaScript(js);
  whatsapp.webContents.on("did-start-navigation", (e) => { if (e.isMainFrame) asked.push(e.url); });
  const ok = (name) => console.log("ok -", name);

  await until(() => inFrame("!document.getElementById('setup').hidden"), "tela de endereço");
  await sleep(500);
  shot("/tmp/desktop-app-endereco.png");
  const submit = (v) => inFrame(`document.getElementById('address').value=${JSON.stringify(v)};document.querySelector('form').requestSubmit()`);
  await submit("google.com");
  await until(() => inFrame("document.getElementById('error').textContent.length > 0"), "erro de endereço");
  ok("primeira abertura pede o endereço e recusa domínio de fora");

  await submit(origin);
  await until(() => inFornum("window.result && 'opened' in window.result").catch(() => false), "página de teste");
  const result = await inFornum("window.result");
  assert.equal(fornum.webContents.getURL(), `${origin}/loja`);
  assert.equal(JSON.parse(fs.readFileSync(path.join(userData, "config.json"))).address, origin);
  ok("endereço salvo e painel abre /loja");
  assert.equal(result.version, app.getVersion());
  assert.equal(await inFornum("typeof window.require + typeof window.process"), "undefinedundefined");
  ok("preload expõe window.fornumDesktop, sem Node na página");
  assert.equal(result.audio, "tocou");
  assert.equal(result.context, "running");
  ok("áudio e AudioContext tocam sem clique");
  assert.equal(result.opened, true);
  await until(() => asked.includes("https://web.whatsapp.com/send?phone=5551999990000"), "send?phone");
  ok("openWhatsApp navega o painel da direita para send?phone=5551999990000");
  assert.equal(await inFornum("fornumDesktop.openWhatsApp('51999990000')"), false);
  assert.equal(await inFornum("fornumDesktop.openWhatsApp('5551999990000&text=x')"), false);
  ok("telefone inválido é recusado");

  await inFrame("document.getElementById('toggle').click()");
  await until(() => !whatsapp.getVisible(), "esconder WhatsApp");
  await inFornum("fornumDesktop.openWhatsApp('5585977776666')");
  await until(() => whatsapp.getVisible(), "mostrar WhatsApp");
  ok("botão esconde o WhatsApp e openWhatsApp mostra de novo");

  await inFornum("document.getElementById('wa').click()");
  await until(() => asked.includes("https://web.whatsapp.com/send?phone=5585988887777"), "wa.me");
  ok("link wa.me abre no painel do WhatsApp");

  await inFornum("document.getElementById('ext').click()");
  await until(() => external.includes("https://example.com/fora"), "link externo");
  await inFornum("window.open('https://example.org/popup'); 0");
  await until(() => external.includes("https://example.org/popup"), "popup externo");
  assert.equal(fornum.webContents.getURL(), `${origin}/loja`);
  ok("links externos vão para o navegador e não navegam no app");

  await whatsapp.webContents.executeJavaScript("document.title = '(3) WhatsApp'");
  await until(() => win.getTitle() === "Fornum (3)", "não lidas");
  ok("não lidas aparecem no título da janela");

  const before = fornum.getBounds().width;
  const y = 300;
  const mouse = (type, x) => frame.webContents.sendInputEvent({ type, x, y, button: "left", clickCount: 1, modifiers: type === "mouseMove" ? ["leftButtonDown"] : [] });
  mouse("mouseDown", before + 3);
  await sleep(200);
  mouse("mouseMove", before - 60);
  await sleep(200);
  mouse("mouseUp", before - 60);
  await until(() => Math.abs(fornum.getBounds().width - (before - 60)) <= 4, "arrastar divisória");
  await until(() => {
    const saved = JSON.parse(fs.readFileSync(path.join(userData, "config.json"))).ratio;
    return Math.abs(saved * win.getContentBounds().width - fornum.getBounds().width) <= 1;
  }, "largura salva");
  ok(`divisória arrastada de ${before} para ${fornum.getBounds().width} px e largura salva`);

  const menu = Menu.getApplicationMenu();
  assert.ok(menu.getMenuItemById("reload") && menu.getMenuItemById("devtools"));
  let reloaded = false;
  fornum.webContents.once("did-finish-load", () => { reloaded = true; });
  fornum.webContents.focus();
  await sleep(300);
  menu.getMenuItemById("reload").click();
  await until(() => reloaded, "recarregar");
  ok("Ctrl+R (item de menu) recarrega o painel ativo");

  assert.match(await whatsapp.webContents.executeJavaScript("navigator.userAgent"), /Chrome\/\d+\.0\.0\.0 Safari/);
  assert.doesNotMatch(await whatsapp.webContents.executeJavaScript("navigator.userAgent"), /Electron|Fornum/);
  assert.equal(await whatsapp.webContents.executeJavaScript("typeof window.fornumDesktop"), "undefined");
  ok("WhatsApp recebe user agent de Chrome e nenhuma API do app");

  const own = await fornum.webContents.executeJavaScript("navigator.userAgent");
  assert.match(own, /Electron\//);
  ok("painel do Fornum usa a identificação própria do app");

  await sleep(800);
  shot("/tmp/desktop-app.png");

  server.close();
  fornum.webContents.loadURL("http://127.0.0.1:1/loja").catch(() => {});
  await until(() => fornum.webContents.getURL().startsWith("file:"), "tela sem conexão");
  ok("sem conexão mostra a tela de tentar de novo");
}

function shot(file) {
  if (process.platform !== "linux") return;
  try { execFileSync("import", ["-window", "root", file]); } catch { console.log("(sem print: ImageMagick ausente)"); }
}

// registrado antes do app, para o WhatsApp de mentira já valer na primeira carga
app.whenReady().then(() => {
  session.fromPartition("persist:whatsapp").protocol.handle("https", () =>
    new Response('<meta charset="utf-8"><title>WhatsApp</title><body style="font-family:sans-serif;padding:24px;background:#e9f5ee"><h1>WhatsApp Web (substituto do teste)</h1><p id="u"></p>', { headers: { "content-type": "text/html" } }));
  setTimeout(() => finish(1), 90000); // nunca fica pendurado
  run().then(() => finish(0), (e) => { console.error(e); finish(1); });
});
main = require("../src/main");

function finish(code) {
  fs.rmSync(userData, { recursive: true, force: true });
  console.log(code ? "FALHOU" : "tudo certo");
  app.exit(code);
}
