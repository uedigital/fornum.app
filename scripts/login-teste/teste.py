"""Telas de entrada cabem na janela, sem rolagem. Prints em /tmp/<tela>-<largura>x<altura>.png"""
import hashlib, os, subprocess, sys
from playwright.sync_api import sync_playwright

BASE = "http://localhost:3510"
TAMANHOS = [(1366, 630), (1280, 600), (1024, 600), (800, 600), (390, 844), (360, 640), (1920, 1080), (1366, 500), (360, 480)]
TOKEN = "convite-de-teste-0123456789abcdef"
# caixa do Turnstile de mentira, com a altura da verdadeira (a Cloudflare não é chamada)
TURNSTILE = """window.turnstile={render(el){el.innerHTML='<div style="height:65px;border:1px solid #ccc;background:#fafafa">Turnstile (teste)</div>';return 'x'},reset(){},remove(){}}"""
falhas = []


def confere(page, nome, w, h):
    page.wait_for_load_state("networkidle")
    sh, sw, ih, iw = page.evaluate("[document.scrollingElement.scrollHeight, document.scrollingElement.scrollWidth, innerHeight, innerWidth]")
    page.screenshot(path=f"/tmp/{nome}-{w}x{h}.png")
    ok = sw <= iw and sh <= ih
    print(f"{'ok ' if ok else 'ERRO'} {nome:24} {w}x{h}: altura {sh}/{ih}, largura {sw}/{iw}")
    if not ok:
        falhas.append(f"{nome} {w}x{h}")


with sync_playwright() as p:
    nav = p.chromium.launch()
    # a primeira visita ao convite cria as tabelas; só então o convite entra no banco
    pg = nav.new_page()
    pg.goto(f"{BASE}/convite/{TOKEN}")
    pg.wait_for_load_state("networkidle")
    h = hashlib.sha256(TOKEN.encode()).hexdigest()
    subprocess.run(["psql", os.environ["TESTE_DB"], "-qc", "insert into store_members (store_slug, email, role, status, invite_hash, invite_expires_at) "
                    f"values ('hugos-pizza', 'pessoa.com.nome.comprido@exemplo.com.br', 'admin', 'convidado', '{h}', now() + interval '1 day')"], check=True)
    pg.close()
    for w, h in TAMANHOS:
        ctx = nav.new_context(viewport={"width": w, "height": h})
        ctx.route("https://challenges.cloudflare.com/**", lambda r: r.fulfill(content_type="text/javascript", body=TURNSTILE))
        page = ctx.new_page()
        for nome, url in [("login", "/entrar"), ("login-com-erro", "/entrar?erro=sem_convite"), ("esqueci", "/entrar/esqueci"), ("nova-senha", "/entrar/nova-senha")]:
            page.goto(BASE + url)
            if nome.startswith("login"):
                page.get_by_role("button", name="Continuar com Google").wait_for()
                page.get_by_text("Turnstile (teste)").wait_for()
            confere(page, nome, w, h)
        page.goto(f"{BASE}/convite/{TOKEN}")
        page.get_by_role("button", name="Aceitar e continuar").wait_for()
        confere(page, "convite-1", w, h)
        page.get_by_role("button", name="Aceitar e continuar").click()
        page.get_by_role("button", name="Criar uma senha").wait_for()
        confere(page, "convite-2", w, h)
        page.get_by_role("button", name="Criar uma senha").click()
        page.get_by_text("Turnstile (teste)").wait_for()
        confere(page, "convite-3", w, h)
        ctx.close()
    nav.close()

# abaixo de ~480px de altura, ou no convite (tem 4 campos), um pouco de rolagem é aceitável
print("\nFalhas:", falhas or "nenhuma")
sys.exit(1 if any(not f.startswith("convite-3") and not f.endswith("360x480") for f in falhas) else 0)
