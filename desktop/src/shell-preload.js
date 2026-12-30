// Preload da moldura do app (barra de cima, divisória e tela de endereço).
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("shellApi", {
  onState: (fn) => ipcRenderer.on("shell:state", (_e, state) => fn(state)),
  ready: () => ipcRenderer.send("shell:ready"),
  saveAddress: (text) => ipcRenderer.invoke("shell:save-address", text),
  cancelSetup: () => ipcRenderer.send("shell:cancel-setup"),
  toggleWhatsApp: () => ipcRenderer.send("shell:toggle-whatsapp"),
  installUpdate: () => ipcRenderer.send("shell:install-update"),
  dragStart: () => ipcRenderer.send("shell:drag-start"),
  dragMove: (x) => ipcRenderer.send("shell:drag-move", x),
  dragEnd: () => ipcRenderer.send("shell:drag-end"),
  nudge: (dx) => ipcRenderer.send("shell:nudge", dx),
});
