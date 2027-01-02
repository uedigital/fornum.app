const { app, BaseWindow, WebContentsView, Menu, Notification, ipcMain, session, shell, dialog, nativeImage } = require("electron");
const fs = require("node:fs");
const path = require("node:path");
const rules = require("./urls");

// Desenvolvimento: libera localhost. Nunca vale no app instalado.
const DEV = !app.isPackaged && process.env.FORNUM_DEV_ALLOW_LOCALHOST === "1";
const BAR = 36;
const DIVIDER = 6;
const MIN_FORNUM = 520;
const MIN_WHATSAPP = 500;
const WHATSAPP_HOME = "https://web.whatsapp.com/";
// O WhatsApp Web recusa navegador que não reconhece: o painel dele se apresenta como o Chrome do mesmo motor.
// O painel do Fornum usa a identificação própria do app. Trocá-la pode fazer a verificação da Cloudflare no login falhar.
const CHROME_UA = `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${process.versions.chrome.split(".")[0]}.0.0.0 Safari/537.36`;

let win, frame, fornum, whatsapp, active;
let config = { address: "", ratio: 0.6, whatsapp: true };
let setup = false;
let dragging = false;
let updater = null;
let updateReady = false;
let unread = 0;

const configFile = () => path.join(app.getPath("userData"), "config.json");

function loadConfig() {
  try {
    const saved = JSON.parse(fs.readFileSync(configFile(), "utf8"));
    config.address = rules.parseStoreAddress(saved.address, DEV) ?? "";
    if (saved.ratio > 0 && saved.ratio < 1) config.ratio = saved.ratio;
    config.whatsapp = saved.whatsapp !== false;
  } catch { /* primeira abertura */ }
}

function saveConfig() {
  try {
    fs.writeFileSync(configFile(), JSON.stringify(config));
  } catch (e) {
    console.error("Não foi possível salvar as configurações:", e.message);
  }
}

const openExternal = (url) => {
  if (rules.canOpenExternal(url)) void shell.openExternal(url);
};

// ---------- desenho da janela ----------

function fornumWidth(total) {
  const max = total - DIVIDER - MIN_WHATSAPP;
  return Math.round(Math.max(MIN_FORNUM, Math.min(max, config.ratio * total)));
}

function layout() {
  if (!win || win.isDestroyed()) return;
  const { width, height } = win.getContentBounds();
  const h = Math.max(0, height - BAR);
  const left = config.whatsapp ? fornumWidth(width) : width;
  frame.setBounds({ x: 0, y: 0, width, height });
  fornum.setBounds({ x: 0, y: BAR, width: left, height: h });
  whatsapp.setBounds({ x: left + DIVIDER, y: BAR, width: Math.max(0, width - left - DIVIDER), height: h });
  fornum.setVisible(!setup);
  whatsapp.setVisible(!setup && config.whatsapp);
  frame.webContents.send("shell:state", { setup, whatsapp: config.whatsapp, dividerX: left, address: config.address, updateReady });
}

function showWhatsApp(visible) {
  config.whatsapp = visible;
  if (!visible) active = fornum;
  saveConfig();
  layout();
}

function showSetup() {
  setup = true;
  layout();
  frame.webContents.focus();
}

// Durante o arraste a moldura (transparente) vai para cima dos painéis, senão eles engolem o mouse.
function drag(on) {
  dragging = on;
  const views = on ? [frame] : [fornum, whatsapp];
  for (const view of views) win.contentView.addChildView(view);
}

function moveDivider(x) {
  const { width } = win.getContentBounds();
  config.ratio = x / width;
  config.ratio = fornumWidth(width) / width;
  layout();
}

// ---------- painéis ----------

function load(view, url) {
  view.webContents.loadURL(url).catch(() => { /* tratado em did-fail-load */ });
}

function loadStore() {
  load(fornum, `${config.address}/loja`);
  if (!whatsapp.webContents.getURL()) load(whatsapp, WHATSAPP_HOME);
}

function openInWhatsApp(url) {
  showWhatsApp(true);
  load(whatsapp, url);
  whatsapp.webContents.focus();
}

/** Link clicado no Fornum: WhatsApp vai para o painel, fora do Fornum vai para o navegador. */
function guardFornum(contents) {
  const route = (event, url) => {
    const wa = rules.toWhatsAppUrl(url);
    if (wa) {
      event.preventDefault();
      openInWhatsApp(wa);
    } else if (!rules.canNavigateFornum(url, DEV)) {
      event.preventDefault();
      openExternal(url);
    }
  };
  contents.on("will-navigate", (e) => route(e, e.url));
  contents.on("will-redirect", (e) => { if (e.isMainFrame) route(e, e.url); });
  contents.setWindowOpenHandler(({ url }) => {
    const wa = rules.toWhatsAppUrl(url);
    if (wa) openInWhatsApp(wa);
    else if (rules.isFornumUrl(url, DEV)) {
      // outra tela do Fornum em nova aba: janela própria, com o mesmo login
      return { action: "allow", overrideBrowserWindowOptions: { autoHideMenuBar: true, webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, preload: undefined } } };
    } else openExternal(url);
    return { action: "deny" };
  });
  contents.on("did-create-window", (child) => guardFornum(child.webContents));
}

function guardWhatsApp(contents) {
  const route = (event, url) => {
    if (rules.isWhatsAppPage(url)) return;
    event.preventDefault();
    openExternal(url);
  };
  contents.on("will-navigate", (e) => route(e, e.url));
  contents.on("will-redirect", (e) => { if (e.isMainFrame) route(e, e.url); });
  contents.setWindowOpenHandler(({ url }) => {
    openExternal(url);
    return { action: "deny" };
  });
  // o aviso de "sair da página" do site travaria o openWhatsApp sem mostrar nada
  contents.on("will-prevent-unload", (e) => e.preventDefault());
}

function contextMenu(contents) {
  contents.on("context-menu", (_e, p) => {
    const items = p.dictionarySuggestions.map((word) => ({ label: word, click: () => contents.replaceMisspelling(word) }));
    if (items.length) items.push({ type: "separator" });
    if (p.isEditable) items.push({ role: "cut", label: "Recortar" });
    if (p.isEditable || p.selectionText) items.push({ role: "copy", label: "Copiar" });
    if (p.isEditable) items.push({ role: "paste", label: "Colar" }, { role: "selectAll", label: "Selecionar tudo" });
    if (items.length) Menu.buildFromTemplate(items).popup();
  });
}

function panel(partition, extra = {}) {
  const view = new WebContentsView({
    webPreferences: {
      partition,
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      devTools: !app.isPackaged,
      // alarme e avisos continuam mesmo com a janela minimizada
      backgroundThrottling: false,
      ...extra,
    },
  });
  view.setBackgroundColor("#ffffff");
  const contents = view.webContents;
  contextMenu(contents);
  contents.on("focus", () => { active = view; });
  contents.on("did-fail-load", (_e, code, _desc, url, isMainFrame) => {
    // -3 é navegação interrompida por outra, não é falha
    if (isMainFrame && code !== -3 && /^https?:/.test(url)) void contents.loadFile(path.join(__dirname, "offline.html"), { query: { url } });
  });
  contents.on("render-process-gone", () => setTimeout(() => { if (!contents.isDestroyed()) contents.reload(); }, 1000));
  return view;
}

/** Permissões: só o site esperado, e só o que ele precisa. */
function permissions(partition, allowedSite, names) {
  const ses = session.fromPartition(partition);
  const allow = (permission, url) => names.includes(permission) && allowedSite(url ?? "");
  ses.setPermissionRequestHandler((_wc, permission, done, details) => done(allow(permission, details.requestingUrl)));
  ses.setPermissionCheckHandler((_wc, permission, origin) => allow(permission, origin));
}

// ---------- mensagens não lidas ----------

function setUnread(title) {
  const n = Number(/^\((\d+)\)/.exec(title)?.[1] ?? 0);
  if (n === unread) return;
  const more = n > unread;
  unread = n;
  win.setTitle(n ? `Fornum (${n})` : "Fornum");
  if (process.platform === "win32") {
    const badge = n ? nativeImage.createFromPath(path.join(__dirname, "..", "build", `badge-${n > 9 ? "mais" : n}.png`)) : null;
    win.setOverlayIcon(badge, n ? `${n} mensagens não lidas` : "");
    if (more && !win.isFocused()) win.flashFrame(true);
  } else app.setBadgeCount(n);
}

// ---------- atualização automática ----------

function startUpdates() {
  if (!app.isPackaged) return;
  updater = require("electron-updater").autoUpdater;
  updater.on("error", (e) => console.error("Atualização:", e.message));
  updater.on("update-downloaded", () => {
    updateReady = true;
    layout();
    new Notification({ title: "Fornum", body: "Atualização pronta. Ela é instalada quando o app for fechado." }).show();
  });
  const check = () => updater.checkForUpdates().catch(() => { /* sem internet: tenta na próxima */ });
  check();
  setInterval(check, 4 * 60 * 60 * 1000);
}

async function checkNow() {
  const say = (message) => dialog.showMessageBox(win, { type: "info", title: "Fornum", message, buttons: ["OK"] });
  if (!updater) return say("A verificação só funciona no app instalado.");
  try {
    const result = await updater.checkForUpdates();
    await say(result?.isUpdateAvailable ? "Há uma versão nova. Ela está sendo baixada." : "Você já está na versão mais recente.");
  } catch {
    await say("Não foi possível verificar agora. Confira a internet e tente de novo.");
  }
}

// ---------- menu ----------

function buildMenu() {
  const zoom = (step) => () => active.webContents.setZoomLevel(step ? active.webContents.getZoomLevel() + step : 0);
  const reload = () => {
    const contents = active.webContents;
    // na tela "Sem conexão", recarregar volta para o site
    const target = contents.getURL().startsWith("file:") ? new URL(contents.getURL()).searchParams.get("url") : null;
    if (target) load(active, target);
    else contents.reload();
  };
  const template = [
    {
      label: "Fornum",
      submenu: [
        { label: "Trocar endereço da loja...", click: showSetup },
        {
          label: "Abrir ao iniciar o Windows",
          type: "checkbox",
          visible: process.platform === "win32",
          checked: process.platform === "win32" && app.getLoginItemSettings().openAtLogin,
          click: (item) => app.setLoginItemSettings({ openAtLogin: item.checked }),
        },
        { label: "Verificar atualizações", click: checkNow },
        { label: `Versão ${app.getVersion()}`, enabled: false },
        { type: "separator" },
        { role: "quit", label: "Sair" },
      ],
    },
    {
      label: "Editar",
      submenu: [
        { role: "undo", label: "Desfazer" },
        { role: "redo", label: "Refazer" },
        { type: "separator" },
        { role: "cut", label: "Recortar" },
        { role: "copy", label: "Copiar" },
        { role: "paste", label: "Colar" },
        { role: "selectAll", label: "Selecionar tudo" },
      ],
    },
    {
      label: "Exibir",
      submenu: [
        { id: "reload", label: "Recarregar painel ativo", accelerator: "CmdOrCtrl+R", click: reload },
        { label: "Mostrar ou esconder WhatsApp", accelerator: "CmdOrCtrl+Shift+W", click: () => showWhatsApp(!config.whatsapp) },
        { type: "separator" },
        { label: "Aumentar zoom", accelerator: "CmdOrCtrl+=", click: zoom(0.5) },
        { label: "Diminuir zoom", accelerator: "CmdOrCtrl+-", click: zoom(-0.5) },
        { label: "Tamanho normal", accelerator: "CmdOrCtrl+0", click: zoom(0) },
        { role: "togglefullscreen", label: "Tela cheia" },
        ...(app.isPackaged ? [] : [{ id: "devtools", label: "Ferramentas do desenvolvedor", accelerator: "CmdOrCtrl+Shift+I", click: () => active.webContents.toggleDevTools() }]),
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

// ---------- mensagens das páginas do app ----------

function registerIpc() {
  ipcMain.handle("fornum:open-whatsapp", (e, phone) => {
    const from = e.senderFrame;
    if (e.sender !== fornum.webContents || !from || from.parent || !rules.isFornumUrl(from.url, DEV)) return false;
    if (!rules.isValidPhone(phone)) return false;
    openInWhatsApp(`https://web.whatsapp.com/send?phone=${phone}`);
    return true;
  });

  const fromFrame = (e) => e.sender === frame.webContents;
  const on = (channel, fn) => ipcMain.on(channel, (e, value) => { if (fromFrame(e)) fn(value); });
  on("shell:ready", layout);
  on("shell:toggle-whatsapp", () => showWhatsApp(!config.whatsapp));
  on("shell:cancel-setup", () => { if (config.address) { setup = false; layout(); } });
  on("shell:install-update", () => { if (updateReady) updater.quitAndInstall(); });
  on("shell:drag-start", () => drag(true));
  on("shell:drag-move", (x) => { if (dragging && Number.isFinite(x)) moveDivider(x); });
  on("shell:drag-end", () => { drag(false); saveConfig(); });
  on("shell:nudge", (dx) => {
    if (!Number.isFinite(dx)) return;
    moveDivider(fornum.getBounds().width + dx);
    saveConfig();
  });
  ipcMain.handle("shell:save-address", (e, text) => {
    const address = fromFrame(e) ? rules.parseStoreAddress(text, DEV) : null;
    if (!address) return false;
    config.address = address;
    setup = false;
    saveConfig();
    layout();
    loadStore();
    return true;
  });
}

// ---------- janela ----------

function createWindow() {
  win = new BaseWindow({
    title: "Fornum",
    width: 1366,
    height: 800,
    minWidth: MIN_FORNUM + DIVIDER + MIN_WHATSAPP,
    minHeight: 560,
    backgroundColor: "#faf6f0",
    icon: path.join(__dirname, "..", "build", "icon.png"),
    show: false,
  });

  frame = new WebContentsView({
    webPreferences: { preload: path.join(__dirname, "shell-preload.js"), sandbox: true, contextIsolation: true, nodeIntegration: false, devTools: !app.isPackaged },
  });
  frame.setBackgroundColor("#00000000");
  frame.webContents.on("will-navigate", (e) => e.preventDefault());

  fornum = panel("persist:fornum", {
    preload: path.join(__dirname, "preload.js"),
    autoplayPolicy: "no-user-gesture-required",
    additionalArguments: [`--fornum-version=${app.getVersion()}`, `--fornum-dev=${DEV ? 1 : 0}`],
  });
  whatsapp = panel("persist:whatsapp");
  active = fornum;
  guardFornum(fornum.webContents);
  guardWhatsApp(whatsapp.webContents);
  whatsapp.webContents.on("page-title-updated", (_e, title) => setUnread(title));

  for (const view of [frame, fornum, whatsapp]) win.contentView.addChildView(view);
  win.on("resize", layout);
  win.on("focus", () => win.flashFrame(false));
  win.on("closed", () => app.quit());

  setup = !config.address;
  frame.webContents.loadFile(path.join(__dirname, "shell.html"));
  layout();
  win.maximize();
  win.show();
  if (!setup) loadStore();
}

app.setAppUserModelId("br.com.fornum.desktop"); // notificações do Windows

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on("second-instance", () => {
    if (!win) return;
    if (win.isMinimized()) win.restore();
    win.focus();
  });
  app.on("window-all-closed", () => app.quit());
  app.whenReady().then(() => {
    loadConfig();
    permissions("persist:fornum", (url) => rules.isFornumUrl(url, DEV), ["notifications", "clipboard-sanitized-write", "fullscreen"]);
    permissions("persist:whatsapp", rules.isWhatsAppPage, ["notifications", "clipboard-read", "clipboard-sanitized-write", "fullscreen", "media", "persistent-storage"]);
    session.fromPartition("persist:whatsapp").setUserAgent(CHROME_UA, "pt-BR,pt");
    registerIpc();
    createWindow();
    buildMenu();
    startUpdates();
  });
}

// usado só pelo teste de ponta a ponta
if (!app.isPackaged) module.exports = { panels: () => ({ win, frame, fornum, whatsapp }), config };
