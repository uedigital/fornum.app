// Onde as atualizações são publicadas e procuradas. Para usar um repositório público só de
// releases, defina UPDATE_OWNER e UPDATE_REPO na hora de gerar (no GitHub: variáveis do repositório).
const owner = process.env.UPDATE_OWNER || "uedigital";
const repo = process.env.UPDATE_REPO || "fornum.app";
// Repositório privado: o app só procura atualização com a variável GH_TOKEN definida no computador.
const isPrivate = process.env.UPDATE_PRIVATE === "true";

module.exports = {
  appId: "br.com.fornum.desktop",
  productName: "Fornum",
  directories: { buildResources: "build", output: "dist" },
  files: ["src/**/*", "package.json", "build/icon.png", "build/badge-*.png"],
  win: { icon: "build/icon.ico", target: [{ target: "nsis", arch: ["x64"] }] },
  nsis: {
    oneClick: true,
    perMachine: false,
    createDesktopShortcut: "always",
    createStartMenuShortcut: true,
    shortcutName: "Fornum",
    // sem espaço no nome: o GitHub troca espaços e a atualização automática não acharia o arquivo
    artifactName: "Fornum-Setup-${version}.${ext}",
    include: "build/installer.nsh",
  },
  publish: [{ provider: "github", owner, repo, releaseType: "release", private: isPrivate }],
};
