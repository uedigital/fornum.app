// As atualizações são publicadas e procuradas nas releases do próprio repositório, que é público: sem token.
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
  publish: [{ provider: "github", owner: "uedigital", repo: "fornum.app", releaseType: "release" }],
};
