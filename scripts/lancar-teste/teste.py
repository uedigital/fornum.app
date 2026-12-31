"""Novo pedido (balcão e telefone), barra do pedido no painel e WhatsApp. Dados fictícios. Rode por rodar.sh."""
import base64, json, os, re, subprocess, time
from playwright.sync_api import sync_playwright, expect

BASE, DB = f"http://localhost:{os.environ.get('PORTA', '3506')}", os.environ["TESTE_DB"]
STORE = "hugos-pizza"
SHOTS = os.environ.get("TESTE_FOTOS", "/tmp")
PHONE, KNOWN = "51900000001", "Rua das Acácias, 45 - Centro - Novo Hamburgo"


def ok(cond, what):
    if not cond:
        raise AssertionError(what)
    print("ok  ", what)


def sql(q):
    r = subprocess.run(["psql", DB, "-qtAX", "-v", "ON_ERROR_STOP=1", "-c", q], capture_output=True, text=True)
    if r.returncode:
        raise RuntimeError(r.stderr)
    return r.stdout.strip()


def cookie():
    uid = "00000000-0000-0000-0000-000000000001"
    b = lambda d: base64.urlsafe_b64encode(json.dumps(d).encode()).decode().rstrip("=")
    exp = int(time.time()) + 3600
    jwt = f"{b({'alg': 'HS256'})}.{b({'sub': uid, 'email': 'admin@exemplo.test', 'exp': exp, 'aal': 'aal2', 'amr': []})}.c2ln"
    s = {"access_token": jwt, "refresh_token": "x", "expires_at": exp, "expires_in": 3600, "token_type": "bearer", "user": {"id": uid, "email": "admin@exemplo.test"}}
    return {"name": "sb-127-auth-token", "value": "base64-" + b(s), "url": BASE}


def no_scroll(page, what):
    over = page.evaluate("""() => [document.documentElement, ...document.querySelectorAll('main, dialog[open], dialog[open] .no-cols, dialog[open] .no-left, dialog[open] .no-right, dialog[open] .no-foot, aside.wa, .od-bar, .wa-detail')]
        .filter(e => getComputedStyle(e).display !== 'contents' && e.clientWidth && e.scrollWidth > e.clientWidth + 1).map(e => e.tagName + '.' + e.className)""")
    ok(not over, f"sem rolagem horizontal: {what} {over or ''}")


with sync_playwright() as p:
    browser = p.chromium.launch()
    errors = []

    def context(width, height, **extra):
        ctx = browser.new_context(viewport={"width": width, "height": height}, **extra)
        ctx.add_cookies([cookie()])
        ctx.add_init_script("window.__prints = 0; window.print = () => { window.__prints++; dispatchEvent(new Event('afterprint')); };")
        return ctx

    desk = context(1366, 768)
    desk.request.get(BASE + f"/api/horarios?loja={STORE}")  # cria as tabelas
    desk.request.get(BASE + "/loja/clientes")
    sql(f"insert into store_members (store_slug, email, role, status, user_id) values ('{STORE}', 'admin@exemplo.test', 'admin', 'ativo', '00000000-0000-0000-0000-000000000001')")
    cfg = {"demo": False, "origin": {"lat": -29.6, "lng": -51.1, "formatted": "Loja de teste"}}
    sql(f"""insert into store_settings (store_slug, data) values ('{STORE}', '{json.dumps(cfg)}') on conflict (store_slug) do update set data = store_settings.data || excluded.data""")
    ok(desk.request.post(BASE + "/api/pedidos/loja", data={"loja": STORE, "acao": "abrir"}).ok, "loja aberta")
    sql(f"insert into couriers (store_slug, name, phone, token) values ('{STORE}', 'Motoboy Exemplo', '51900000099', 'token-de-teste-do-motoboy')")
    sql(f"insert into customers (store_slug, phone, first_name, last_name, email, source) values ('{STORE}', '{PHONE}', 'Cliente', 'Antigo', '', 'loja')")
    sql(f"""insert into orders (store_slug, code, customer_name, customer_phone, type, address, distance_km, items, total_cents, payment_method, payment_status, status, origin)
        values ('{STORE}', 'T-1000', 'Cliente Antigo', '{PHONE}', 'delivery', '{KNOWN}', 2.4, '[{{"name":"Coca-Cola 2 L","qty":1,"unitCents":1500}}]', 1500, 'maquininha', 'na_entrega', 'finalizado', 'telefone')""")

    def viacep(route):
        if "93000000" in route.request.url:
            return route.abort()
        route.fulfill(json={"cep": "93525-040", "logradouro": "Rua das Palmeiras", "bairro": "Vila Nova", "localidade": "Campo Bom", "uf": "RS"}, headers={"Access-Control-Allow-Origin": "*"})

    def board(ctx):
        ctx.route("https://viacep.com.br/**", viacep)
        page = ctx.new_page()
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.goto(BASE + "/loja/pedidos")
        page.wait_for_load_state("networkidle")
        return page

    def open_new(page):
        page.get_by_role("button", name="Novo pedido", exact=True).click()
        d = page.locator("dialog.new-order")
        expect(d).to_be_visible()
        return d

    def add_coke(d, times=1):
        d.get_by_role("searchbox", name="Buscar produto").fill("coca")
        d.locator(".no-product").first.click()
        ok(d.locator(".no-products li.is-open").count() == 1, "um produto aberto por vez, em destaque")
        for _ in range(times - 1):
            d.locator(".no-builder").get_by_role("button", name="Mais").click()
        d.locator(".no-builder").get_by_role("button", name="Adicionar", exact=False).click()
        expect(d.locator(".no-builder")).to_have_count(0)
        expect(d.locator(".no-lines li.is-new")).to_have_count(1)

    launch = lambda d: d.get_by_role("button", name="Lançar pedido", exact=False)
    missing = lambda d: d.locator(".no-missing")
    count = lambda: int(sql("select count(*) from orders"))

    # ---------- retirada, sem rolar a página: computador e celular ----------
    for width, height, tag, touch in ((1366, 768, "desktop", False), (390, 844, "celular", True), (360, 740, "360", True)):
        ctx = desk if tag == "desktop" else context(width, height, has_touch=touch, is_mobile=touch)
        page = board(ctx)
        d = open_new(page)
        expect(launch(d)).to_be_in_viewport(ratio=1)
        expect(launch(d)).to_be_disabled()
        expect(missing(d)).to_have_text("Falta o telefone com DDD")
        missing(d).click()
        expect(d.locator("#no-phone")).to_be_focused()
        d.get_by_role("button", name="Balcão").click()
        expect(missing(d)).to_have_text("Falta o nome")
        d.get_by_label("Nome do cliente").fill("Balcão Exemplo")
        expect(missing(d)).to_have_text("Faltam os itens")
        add_coke(d)
        d.get_by_role("button", name="Maquininha").click()
        expect(launch(d)).to_be_enabled()
        expect(launch(d)).to_be_in_viewport(ratio=1)
        kbd = launch(d).locator(".kbd")
        ok(kbd.is_visible() == (tag == "desktop"), f"{tag}: rótulo Ctrl+Enter só com teclado")
        box = launch(d).bounding_box()
        ok(box["height"] <= 50 and box["x"] + box["width"] <= width, f"{tag}: botão em uma linha, dentro da tela ({box['height']}px)")
        no_scroll(page, f"novo pedido {tag}")
        page.screenshot(path=f"{SHOTS}/ux-novo-retirada-{tag}.png")
        before = count()
        launch(d).click()
        expect(page.get_by_text("lançado", exact=False)).to_be_visible()
        ok(count() == before + 1, f"{tag}: retirada lançada")
        no_scroll(page, f"quadro {tag}")
        page.close()

    # ---------- entrega com CEP ----------
    page = board(desk)
    d = open_new(page)
    page.keyboard.press("Tab")
    page.evaluate("document.activeElement.blur()")
    page.keyboard.press("/")
    expect(d.get_by_role("searchbox", name="Buscar produto")).to_be_focused()
    ok(True, "atalho / foca a busca")
    d.locator("#no-phone").fill("51900000002")
    ok(d.locator("#no-phone").input_value() == "(51) 90000-0002", "máscara do telefone")
    expect(d.get_by_role("link", name="Abrir no WhatsApp")).to_have_attribute("href", "https://wa.me/5551900000002")
    ok(True, "sem API conectada o botão vai para o wa.me")
    d.get_by_label("Nome do cliente").fill("Entrega Exemplo")
    expect(missing(d)).to_have_text("Falta o endereço")
    d.get_by_label("CEP").fill("93000000")
    expect(d.get_by_text("Não deu para buscar o CEP", exact=False)).to_be_visible()
    ok(True, "ViaCEP fora do ar: segue à mão")
    d.get_by_label("CEP").fill("93525040")
    expect(d.get_by_label("Rua", exact=True)).to_have_value("Rua das Palmeiras")
    expect(d.get_by_label("Bairro")).to_have_value("Vila Nova")
    expect(d.get_by_label("Cidade")).to_have_value("Campo Bom")
    expect(d.get_by_label("Número")).to_be_focused()
    expect(missing(d)).to_have_text("Falta o número do endereço")
    d.get_by_label("Número").fill("224")
    d.get_by_label("Complemento").fill("ap 3")
    d.get_by_label("Referência").fill("portão azul")
    expect(d.locator(".no-fee")).to_contain_text("2,4 km", timeout=9000)
    expect(d.locator(".no-fee")).to_contain_text("min.")
    ok(True, "taxa e tempo aparecem sozinhos")
    add_coke(d, 4)
    d.get_by_role("button", name="Dinheiro").click()
    d.get_by_label("Troco para").fill("1")
    expect(missing(d)).to_have_text("Falta um troco maior que o total")
    d.get_by_label("Troco para").fill("200")
    expect(launch(d)).to_be_enabled()
    shown = launch(d).inner_text()
    no_scroll(page, "entrega no computador")
    d.locator(".no-b-address").scroll_into_view_if_needed()
    page.screenshot(path=f"{SHOTS}/ux-novo-entrega-desktop.png")
    before = count()
    d.get_by_label("Referência").press("Control+Enter")
    expect(page.get_by_text("lançado", exact=False)).to_be_visible()
    ok(count() == before + 1, "Ctrl+Enter lança")
    address, total = sql("select address, total_cents from orders where customer_phone = '51900000002'").split("|")
    ok(address == "Rua das Palmeiras, 224 - Vila Nova - Campo Bom/RS - compl.: ap 3 - ref.: portão azul", f"endereço gravado: {address}")
    ok(int(total) == int(re.sub(r"\D", "", shown.split("R$")[1].split("\n")[0])), "o total gravado é o do botão")
    ok(sql("select string_agg(key, ';') from geo_cache where key like '%campo bom%'").count(";") == 0, "tela e servidor calculam o mesmo endereço")
    page.close()

    # ---------- telefone que já existe; CEP à parte: endereço sem CEP ----------
    cel = context(390, 844, has_touch=True, is_mobile=True)
    page = board(cel)
    d = open_new(page)
    d.locator("#no-phone").fill(PHONE)
    expect(d.get_by_label("Nome do cliente")).to_have_value("Cliente Antigo")
    expect(d.get_by_role("radio", name=KNOWN)).to_be_checked()
    expect(d.locator(".no-fee")).to_contain_text("2,4 km", timeout=9000)
    ok(True, "telefone conhecido preenche nome e último endereço")
    no_scroll(page, "endereço salvo no celular")
    page.screenshot(path=f"{SHOTS}/ux-novo-entrega-celular.png")
    d.get_by_role("radio", name="Outro endereço").check()
    d.get_by_label("Rua", exact=True).fill("Rua do Moinho")
    d.get_by_label("Número").fill("10")
    expect(d.locator(".no-fee")).to_contain_text("Rua do Moinho", timeout=9000)
    ok(True, "endereço digitado sem CEP é aceito")
    d.locator(".no-b-address").scroll_into_view_if_needed()
    no_scroll(page, "formulário do endereço no celular")
    expect(launch(d)).to_be_in_viewport(ratio=1)
    page.screenshot(path=f"{SHOTS}/ux-novo-endereco-celular.png")
    d.locator("#no-phone").fill("5190000")
    expect(d.get_by_label("Nome do cliente")).to_have_value("")
    ok(True, "trocar o telefone tira o nome que veio do cadastro")
    page.close()

    # ---------- barra do pedido no painel ----------
    for code, kind in (("F-2001", "retirada"), ("F-2002", "delivery")):
        address = "null" if kind == "retirada" else f"'{KNOWN}'"
        cid = sql(f"insert into customers (store_slug, phone, first_name, last_name, email, source) values ('{STORE}', '5190000001{code[-1]}', 'Painel', '{kind}', '', 'loja') returning id")
        sql(f"""insert into orders (store_slug, code, customer_id, customer_name, customer_phone, type, address, distance_km, items, total_cents, payment_method, payment_status, status)
            values ('{STORE}', '{code}', '{cid}', 'Painel {kind}', '5190000001{code[-1]}', '{kind}', {address}, {2.4 if kind == 'delivery' else 'null'}, '[{{"name":"Coca-Cola 2 L","qty":1,"unitCents":1500}}]', 1500, 'maquininha', 'na_entrega', 'analise')""")
    page = board(desk)
    status = lambda c: sql(f"select status from orders where code = '{c}'")
    card = lambda c: page.locator("button.order", has_text=c)
    act = lambda name: page.locator(".od-bar").get_by_role("button", name=name)

    def wait_status(c, s):
        for _ in range(60):
            if status(c) == s:
                return ok(True, f"{c}: {s}")
            page.wait_for_timeout(150)
        ok(False, f"{c} não chegou a {s}: {status(c)}")

    link = page.locator(".order-box", has_text="F-2001").get_by_role("link", name="Abrir no WhatsApp", exact=False)
    expect(link).to_have_attribute("href", "https://wa.me/5551900000011")
    ok(True, "card do quadro tem o WhatsApp do cliente")
    card("F-2001").click()
    page.get_by_role("tab", name="Pedido F-2001").click()
    expect(act("Aceitar")).to_be_in_viewport(ratio=1)
    expect(act("Imprimir comanda")).to_be_in_viewport(ratio=1)
    no_scroll(page, "painel do pedido")
    page.screenshot(path=f"{SHOTS}/ux-painel-pedido.png")
    for width in (390, 360):
        page.set_viewport_size({"width": width, "height": 844})
        act("Imprimir comanda").scroll_into_view_if_needed()
        no_scroll(page, f"painel do pedido {width}px")
        ok(act("Aceitar").bounding_box()["height"] <= 42, f"{width}px: botões da barra em uma linha")
    page.screenshot(path=f"{SHOTS}/ux-painel-pedido-celular.png")
    page.set_viewport_size({"width": 1366, "height": 768})
    act("Aceitar").click()
    wait_status("F-2001", "preparo")
    n = page.evaluate("window.__prints")
    act("Imprimir comanda").click()
    page.wait_for_function(f"window.__prints > {n}")
    page.locator(".od-bar").click(position={"x": 2, "y": 2})
    page.keyboard.press("p")
    page.wait_for_function(f"window.__prints > {n + 1}")
    ok(True, "Imprimir comanda chama window.print, pelo botão e pela tecla P")
    act("Marcar pronto").click()
    wait_status("F-2001", "pronto")
    act("Cliente retirou").click()
    wait_status("F-2001", "finalizado")

    card("F-2002").click()
    act("Aceitar").click()
    wait_status("F-2002", "preparo")
    act("Marcar pronto").click()
    wait_status("F-2002", "pronto")
    act("Saiu para entrega").click()
    page.get_by_role("dialog").get_by_role("button", name="Saiu para entrega").click()
    wait_status("F-2002", "entrega")
    page.get_by_role("dialog").get_by_role("button", name="Fechar").click()
    act("Finalizar").click()
    bar = page.locator(".od-bar")
    bar.get_by_role("textbox").fill("9999")
    bar.get_by_role("button", name="Finalizar").last.click()
    expect(bar.get_by_text("Código não confere", exact=False)).to_be_visible()
    ok(status("F-2002") == "entrega", "sem o código certo a entrega não finaliza")
    no_scroll(page, "código de entrega no painel")
    page.screenshot(path=f"{SHOTS}/ux-painel-finalizar.png")
    bar.get_by_role("textbox").fill("0012")
    bar.get_by_role("button", name="Finalizar").last.click()
    wait_status("F-2002", "finalizado")
    page.close()

    # ---------- API oficial conectada: a conversa abre no Fornum ----------
    sql(f"insert into wa_accounts (store_slug, waba_id, phone_number_id, display_phone) values ('{STORE}', '1', '2', '(51) 3000-0000')")
    sql(f"insert into wa_contacts (store_slug, wa_id, phone_key, profile_name, last_message_at, last_inbound_at, last_text) values ('{STORE}', '55{PHONE}', '5100000001', 'Cliente Antigo', now(), now(), 'Oi')")
    page = board(desk)
    d = open_new(page)
    d.locator("#no-phone").fill(PHONE)
    expect(d.get_by_label("Nome do cliente")).to_have_value("Cliente Antigo")
    d.get_by_role("button", name="Abrir no WhatsApp").click()
    expect(d).to_be_hidden()
    expect(page.locator("aside.wa").get_by_text("Cliente Antigo").first).to_be_visible()
    page.get_by_role("button", name="Voltar ao novo pedido").click()
    expect(d.get_by_label("Nome do cliente")).to_have_value("Cliente Antigo")
    ok(True, "abre a conversa no painel e o pedido digitado continua lá")
    page.goto(BASE + "/loja/clientes")
    row = page.locator("tr", has_text="Cliente Antigo")
    row.get_by_role("button", name="Abrir no WhatsApp", exact=False).click()
    page.wait_for_url("**/loja/pedidos?conversa=*")
    expect(page.locator("aside.wa").get_by_role("button", name="Voltar")).to_be_visible()
    ok(True, "em Clientes, o botão abre a conversa em Pedidos")
    page.goto(BASE + "/loja/clientes")
    expect(page.locator("tr", has_text="Entrega Exemplo").get_by_role("link", name="Abrir no WhatsApp", exact=False)).to_have_attribute("href", "https://wa.me/5551900000002")
    for width in (1366, 390, 360):
        page.set_viewport_size({"width": width, "height": 800})
        no_scroll(page, f"clientes {width}px")

    ok(not errors, f"sem erro nas telas {errors}")
    browser.close()
print("\nTudo certo.")
