"""Impressão automática da comanda neste computador. Rode por rodar.sh."""
import base64, json, os, subprocess, time
from playwright.sync_api import sync_playwright, expect

BASE, DB = f"http://localhost:{os.environ.get('PORTA', '3504')}", os.environ["TESTE_DB"]
STORE = "hugos-pizza"
SHOTS = os.environ.get("TESTE_FOTOS", "/tmp/impressao")
os.makedirs(SHOTS, exist_ok=True)


def ok(cond, what):
    if not cond:
        raise AssertionError(what)
    print("ok  ", what)


def sql(q):
    r = subprocess.run(["psql", DB, "-qtAX", "-v", "ON_ERROR_STOP=1", "-c", q], capture_output=True, text=True)
    if r.returncode:
        raise RuntimeError(r.stderr)
    return r.stdout.strip()


def order(code, status="analise"):
    sql(f"""insert into orders (store_slug, code, customer_name, customer_phone, type, items, total_cents, payment_method, payment_status, status)
        values ('{STORE}', '{code}', 'Cliente Exemplo', '51900000000', 'retirada', '[{{"name":"Coca-Cola 2 L","qty":1,"unitCents":1500}}]', 1500, 'maquininha', 'na_entrega', '{status}')""")


def cookie():
    uid = "00000000-0000-0000-0000-000000000002"
    b = lambda d: base64.urlsafe_b64encode(json.dumps(d).encode()).decode().rstrip("=")
    exp = int(time.time()) + 3600
    jwt = f"{b({'alg': 'HS256'})}.{b({'sub': uid, 'email': 'gerente@exemplo.test', 'exp': exp, 'aal': 'aal2', 'amr': []})}.c2ln"
    s = {"access_token": jwt, "refresh_token": "x", "expires_at": exp, "expires_in": 3600, "token_type": "bearer", "user": {"id": uid, "email": "gerente@exemplo.test"}}
    return {"name": "sb-127-auth-token", "value": "base64-" + b(s), "url": BASE}


# conta as chamadas e o que iria para o papel em cada uma
STUB = """window.__prints = [];
window.print = () => window.__prints.push({ at: Date.now(), copies: [...document.querySelectorAll('body > .comanda')].map(e => e.querySelector('.comanda-code').textContent) });"""

with sync_playwright() as p:
    browser = p.chromium.launch()
    ctx = browser.new_context(viewport={"width": 1280, "height": 900})
    ctx.add_cookies([cookie()])
    ctx.add_init_script(STUB)
    ctx.request.get(BASE + f"/api/horarios?loja={STORE}")  # cria as tabelas
    ctx.request.get(BASE + "/loja/clientes")
    sql(f"insert into store_members (store_slug, email, role, status, user_id) values ('{STORE}', 'gerente@exemplo.test', 'gerente', 'ativo', '00000000-0000-0000-0000-000000000002')")
    sql(f"""insert into store_settings (store_slug, data) values ('{STORE}', '{{"demo": false}}') on conflict (store_slug) do update set data = store_settings.data || excluded.data""")
    ctx.request.get(BASE + f"/api/pedidos?loja={STORE}")

    order("F-9000", "preparo")  # antigo, já aceito antes de o quadro abrir
    order("F-9001")
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    prints = lambda: page.evaluate("window.__prints.map(p => p.copies)")
    accept = lambda code: page.get_by_role("button", name=f"Aceitar {code}").click()

    def open_board():
        page.goto(BASE + "/loja/pedidos")
        expect(page.get_by_text("F-9000").first).to_be_visible(timeout=9000)

    def wait_prints(n):
        page.wait_for_function(f"window.__prints.length >= {n}", timeout=12000)
        page.wait_for_timeout(2500)  # nada a mais depois
        return prints()

    def settings(auto=None, vias=None):
        page.get_by_role("button", name="Impressão", exact=True).click()
        box = page.get_by_role("checkbox", name="Imprimir comanda automaticamente")
        if auto is not None:
            box.set_checked(auto)
        if vias:
            page.get_by_role("radio", name=str(vias), exact=True).click()
        page.get_by_role("button", name="Fechar", exact=True).click()

    open_board()
    expect(page.get_by_text("Impressão automática ligada")).to_have_count(0)
    accept("F-9001")
    page.wait_for_timeout(2500)
    ok(prints() == [], "opção desligada: nenhuma impressão")

    page.get_by_role("button", name="Impressão", exact=True).click()
    ok(not page.get_by_role("checkbox", name="Imprimir comanda automaticamente").is_checked(), "começa desligada")
    expect(page.get_by_role("radio", name="1", exact=True)).to_be_checked()
    expect(page.locator(".print-help code")).to_contain_text("--kiosk-printing")
    for w in (1280, 360):
        page.set_viewport_size({"width": w, "height": 900})
        over = page.evaluate("[document.documentElement, ...document.querySelectorAll('dialog[open], dialog[open] *')].filter(e => e.clientWidth && e.scrollWidth > e.clientWidth + 1).map(e => e.tagName + '.' + e.className)")
        ok(not over, f"sem rolagem horizontal na ajuda em {w}px {over or ''}")
        page.screenshot(path=f"{SHOTS}/ajuda-{w}.png")
    page.set_viewport_size({"width": 1280, "height": 900})
    page.get_by_role("button", name="Fechar", exact=True).click()
    settings(auto=True)
    expect(page.get_by_text("Impressão automática ligada")).to_be_visible()
    page.wait_for_timeout(2000)
    ok(prints() == [], "ligar a opção não imprime o que já estava aceito")
    page.screenshot(path=f"{SHOTS}/quadro.png")

    order("F-9002")
    accept("F-9002")
    ok(wait_prints(1) == [["F-9002"]], "aceitou o pedido: 1 impressão, 1 via")

    open_board()
    page.wait_for_timeout(6000)
    ok(prints() == [], "recarregar não reimprime")
    expect(page.get_by_text("Impressão automática ligada")).to_be_visible()

    order("F-9003", "preparo")
    ok(wait_prints(1) == [["F-9003"]], "pedido que já chega aceito é impresso")

    settings(vias=2)
    open_board()
    order("F-9004")
    accept("F-9004")
    ok(wait_prints(1) == [["F-9004", "F-9004"]], "2 vias: 2 cópias no mesmo trabalho")

    settings(vias=1)
    open_board()
    order("F-9005", "preparo")
    order("F-9006", "preparo")
    got = wait_prints(2)
    ok(sorted(got) == [["F-9005"], ["F-9006"]], "dois pedidos juntos: dois prints, um por comanda")
    at = page.evaluate("window.__prints.map(p => p.at)")
    ok(at[1] - at[0] >= 1400, "em sequência, um por vez")
    ok(page.locator("body > .comanda").count() == 0, "a comanda sai da tela depois de impressa")

    open_board()
    order("F-9007")
    expect(page.get_by_role("button", name="Aceitar F-9007")).to_be_visible(timeout=9000)
    ok(prints() == [], "em análise ainda não imprime")
    page.get_by_role("switch", name="Aceite automático").click()
    ok(wait_prints(1) == [["F-9007"]], "ligar o aceite automático aceita e imprime")
    order("F-9008")
    ok(wait_prints(2)[1:] == [["F-9008"]], "aceite automático: pedido novo sai na impressora")

    page.locator("button.order", has_text="F-9008").click()
    page.get_by_role("tab", name="Pedido F-9008").click()
    page.get_by_role("button", name="Imprimir comanda").click()
    ok(wait_prints(3)[2:] == [["F-9008"]], "reimpressão manual continua livre")

    sql(f"""update store_settings set data = data || '{{"dining": {{"delivery": true, "pickup": true, "enabled": true, "tables": 5, "serviceFeeOn": false, "serviceFeePct": 0}}}}' where store_slug = '{STORE}'""")
    open_board()
    order("M-9100", "preparo")
    sql("update orders set customer_name = 'Mesa 3' where code = 'M-9100'")
    ok(wait_prints(1) == [["M-9100"]], "comanda M- que já chega na cozinha é impressa")

    # duas vias em páginas separadas no papel
    page.evaluate("""() => { for (let i = 0; i < 2; i++) { const d = document.createElement('div'); d.className = 'comanda'; document.body.append(d); } }""")
    page.emulate_media(media="print")
    ok(page.evaluate("[...document.querySelectorAll('body > .comanda')].map(e => getComputedStyle(e).breakBefore)") == ["auto", "page"], "quebra de página entre as vias")
    page.emulate_media(media="screen")

    # aceite em outro aparelho (celular do gerente): um pedido já em análise ao abrir o caixa e um que chega depois
    other = browser.new_context(viewport={"width": 390, "height": 800})
    other.add_cookies([cookie()])
    other.add_init_script(STUB)
    phone = other.new_page()
    phone.on("pageerror", lambda e: errors.append(str(e)))
    order("F-9101")
    open_board()
    expect(page.get_by_role("button", name="Aceitar F-9101")).to_be_visible(timeout=9000)
    order("F-9102")
    expect(page.get_by_role("button", name="Aceitar F-9102")).to_be_visible(timeout=9000)
    phone.goto(BASE + "/loja/pedidos")
    for n, code in enumerate(("F-9101", "F-9102"), 1):
        phone.get_by_role("button", name=f"Aceitar {code}").click()
        ok(wait_prints(n)[n - 1:] == [[code]], f"{code} aceito em outro aparelho: 1 impressão no caixa")
    ok(phone.evaluate("window.__prints.length") == 0, "o celular, com a opção desligada, não imprime")
    other.close()

    settings(auto=False)
    open_board()
    order("F-9009", "preparo")
    expect(page.get_by_text("F-9009").first).to_be_visible(timeout=9000)
    page.wait_for_timeout(2000)
    ok(prints() == [], "desligada de novo: zero")
    ok(not errors, f"sem erro na página {errors}")
    browser.close()
    print("\nimpressão: tudo certo")
