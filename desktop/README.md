# Fornum para Windows

Programa do computador do balcão: o painel de pedidos do Fornum e o WhatsApp Web da loja lado a lado, numa janela só.

## O que ele faz

* Na primeira abertura pede o endereço da loja (`sualoja.fornum.com.br`, `www.fornum.com.br` ou `fornum.vercel.app`) e abre `/loja`. Para trocar depois: menu **Fornum > Trocar endereço da loja**.
* Divisória arrastável (a largura fica salva) e botão para esconder ou mostrar o WhatsApp.
* Login do Fornum e do WhatsApp ficam salvos neste computador.
* O alarme de pedido novo toca sem precisar clicar, inclusive com a janela minimizada.
* Links `wa.me`, `api.whatsapp.com` e `web.whatsapp.com` clicados no Fornum abrem no painel do WhatsApp. Outros sites abrem no navegador padrão.
* Mensagens não lidas aparecem no título da janela e num selo no ícone da barra de tarefas.
* Abrir junto com o Windows: menu **Fornum > Abrir ao iniciar o Windows** (desligado por padrão).

| Atalho | Ação |
| --- | --- |
| Ctrl+R | Recarrega o painel em que você clicou por último |
| Ctrl+Shift+W | Mostra ou esconde o WhatsApp |
| Ctrl+= / Ctrl+- / Ctrl+0 | Zoom do painel ativo |
| F11 | Tela cheia |
| Ctrl+Shift+I | Ferramentas do desenvolvedor (só em desenvolvimento) |

O app **não lê nem envia mensagens** do WhatsApp por script. Ele só mostra o site, porque automatizar violaria os termos do WhatsApp e poderia bloquear o número.

### Para o site

Páginas do Fornum abertas no app recebem:

```js
window.fornumDesktop?.version
window.fornumDesktop?.openWhatsApp("5585999990000") // Promise<boolean>; só dígitos, com 55 e DDD
```

## Desenvolvimento

Precisa de Node 22.12 ou mais novo.

```bash
cd desktop
npm install
npm start
```

Para apontar o app para um site local (`http://localhost:3000`), ligue `FORNUM_DEV_ALLOW_LOCALHOST=1`. No PowerShell: `$env:FORNUM_DEV_ALLOW_LOCALHOST="1"; npm start`. A variável não tem efeito no app instalado.

Testes:

```bash
npm test                                   # regras de endereço, telefone e links
npm run test:e2e                           # abre o app contra um Fornum de teste (Windows)
xvfb-run -a npm run test:e2e -- --no-sandbox   # Linux sem tela, como root
```

Ícones: ficam prontos em `build/`. Para refazer a partir de `build/fornum-app.svg`, `npm run icons` (precisa do ImageMagick e do `npm install` na raiz).

## Gerar o instalador

No Windows:

```bash
cd desktop
npm ci
npm run dist
```

Sai em `desktop/dist/Fornum-Setup-<versão>.exe`. No Linux é preciso ter o wine instalado. O instalador vale para o usuário do Windows que o executa (não pede senha de administrador), cria o atalho na área de trabalho e abre o app.

## Publicar uma versão

Pelo site: abra [Actions > App para Windows](https://github.com/uedigital/fornum.app/actions/workflows/desktop.yml), clique em **Run workflow**, confira o número da versão e confirme. Cada versão precisa de um número novo.

Pelo terminal: crie e envie uma tag `desktop-vX.Y.Z`. O número da tag vira a versão do app.

```bash
git tag desktop-v1.0.0
git push origin desktop-v1.0.0
```

O GitHub Actions (`.github/workflows/desktop.yml`) gera o instalador no Windows e publica no Release. Os apps instalados procuram versão nova ao abrir e a cada 4 horas, baixam em segundo plano e instalam ao fechar (ou pelo botão **Atualização pronta: reiniciar**).

A atualização usa o **release mais recente** do repositório. Se o mesmo repositório publicar outros releases marcados como mais recentes, o app deixa de achar as atualizações.

## Onde ficam as versões

O instalador e as atualizações ficam nas releases do próprio repositório, `uedigital/fornum.app`, que é público. O app instalado baixa sem token e não é preciso criar secret nem variável no GitHub: o workflow publica com o token padrão do Actions.

Se o repositório virar privado, os apps instalados deixam de receber atualização. Antes de fechar o código, passe as releases para um repositório público só de releases e publique uma versão com o endereço novo, porque ele fica gravado dentro do app.

## Aviso do SmartScreen

O instalador ainda não tem assinatura digital. Na primeira vez o Windows mostra "O Windows protegeu o computador". Clique em **Mais informações** e depois em **Executar assim mesmo**. Baixe o instalador só do Release oficial.

### Como assinar depois

É preciso um certificado de assinatura de código em nome da empresa. Os certificados novos guardam a chave em token físico ou em serviço na nuvem, então prefira um que ofereça assinatura na nuvem, para funcionar no GitHub Actions. A configuração vai em `win` no `electron-builder.config.js`, conforme a [documentação do electron-builder](https://www.electron.build/code-signing). Se você tiver um arquivo `.pfx`, basta criar os secrets e passar `CSC_LINK` (arquivo em base64) e `CSC_KEY_PASSWORD` no passo `npm run dist`. Mesmo assinado, um app novo pode mostrar o aviso até ganhar reputação.

## Limitações

* Só Windows 64 bits (Windows 10 ou mais novo).
* Entrar com Google pode ser recusado pelo Google dentro de um app. Se acontecer, use e-mail e senha.
* O painel do Fornum não muda o user agent: a verificação da Cloudflare no login pode falhar quando ele é trocado. Só o painel do WhatsApp se apresenta como Chrome.
* Abrir uma conversa recarrega o WhatsApp Web no painel, o que leva alguns segundos.
* Se o WhatsApp Web passar a exigir um navegador mais novo, publique uma versão com o Electron atualizado.
* O alarme depende do app aberto e do som do computador ligado.
* A comanda usa a janela de impressão do Windows. Deixe a térmica de 80 mm como impressora padrão e configure o papel no driver.
* A impressão e as notificações precisam ser conferidas num Windows de verdade.
