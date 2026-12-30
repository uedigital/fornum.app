// Preload do painel do Fornum (sandbox): só expõe a API em páginas do próprio Fornum.
// O processo principal confere a origem de novo antes de fazer qualquer coisa.
const { contextBridge, ipcRenderer } = require("electron");

const arg = (name) => process.argv.find((a) => a.startsWith(`--${name}=`))?.split("=")[1];
const host = location.hostname;
const fornum = location.protocol === "https:" && (host === "fornum.vercel.app" || host === "fornum.com.br" || host.endsWith(".fornum.com.br"));
const local = arg("fornum-dev") === "1" && (host === "localhost" || host === "127.0.0.1");

if (fornum || local) {
  contextBridge.exposeInMainWorld("fornumDesktop", {
    version: arg("fornum-version"),
    openWhatsApp: (phone) => ipcRenderer.invoke("fornum:open-whatsapp", phone),
  });
}
