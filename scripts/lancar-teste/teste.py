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
        for _ in range(times):
            d.locator(".no-product").first.click()
        ok(d.page.locator("dialog.product-pop").count() == 0, "produto sem opções entra direto, sem popup")
        expect(d.locator(".no-product.is-added")).to_have_count(1)
        expect(d.locator(".no-lines li.is-new")).to_have_count(1)
        expect(d.locator(".no-lines .stepper b")).to_have_text(str(times))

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

    # ---------- popup do produto: pizza, adicionais, editar, Esc ----------
    ed = desk.new_page()
    ed.goto(BASE + "/loja/cardapio")
    ed.get_by_role("button", name="Sabores e bordas").click()
    ed.get_by_role("button", name="Até 2", exact=True).click()
    ed.get_by_role("button", name="Nova borda").click()
    ed.get_by_placeholder("Ex.: Catupiry").fill("Catupiry")
    ed.get_by_role("button", name="Salvar regras da pizza").click()
    expect(ed.get_by_role("button", name="Regras salvas")).to_be_visible()
    ed.close()
    PIZZA, HALF, EXTRAS = "Pizza do Hugo", "g-matriciana", ("Pote de 70 ml de requeijão Catupiry", "Pote de 70 ml de molho de tomate napolitano")
    brl = lambda t: int(re.sub(r"\D", "", re.search(r"R\$\s*([\d.,]+)", t).group(1)))
    for width, height, tag, touch in ((1366, 768, "desktop", False), (390, 844, "celular", True), (360, 740, "360", True)):
        ctx = desk if tag == "desktop" else context(width, height, has_touch=touch, is_mobile=touch)
        page = board(ctx)
        d = open_new(page)
        search = d.get_by_role("searchbox", name="Buscar produto")
        pop = page.locator("dialog.product-pop")
        search.fill("pizza do hugo")
        d.locator(".no-product").first.click()
        expect(pop).to_be_visible()
        expect(pop).to_be_focused()
        pop.locator(".cx-flavors + label select").select_option(HALF)
        pop.locator("label.cx-opt", has_text="Borda de catupiry").click()
        for extra in EXTRAS:
            pop.locator("label.cx-opt", has_text=extra).click()
        add = pop.locator(".cx-cta")
        expect(add).to_contain_text("Adicionar")
        one = brl(add.inner_text())
        pop.get_by_role("button", name="Aumentar quantidade").click()
        expect(add.locator(".num")).not_to_have_text(f"R$ {one / 100:.2f}".replace(".", ","))
        ok(brl(add.inner_text()) == 2 * one, f"{tag}: total no rodapé segue a quantidade")
        expect(add).to_be_in_viewport(ratio=1)
        ok(add.locator(".kbd").is_visible() == (tag == "desktop"), f"{tag}: rótulo Enter só com teclado")
        ok(pop.locator(".sheet-body").evaluate("e => e.scrollHeight > e.clientHeight && e.scrollWidth <= e.clientWidth + 1"), f"{tag}: rola por dentro, sem rolagem horizontal")
        no_scroll(page, f"popup {tag}")
        page.wait_for_timeout(350)
        pop.locator(".sheet-body").evaluate("e => e.scrollTop = 0")
        page.screenshot(path=f"{SHOTS}/popup-{tag}.png")
        pop.locator(".sheet-body").evaluate("e => e.scrollTop = e.scrollHeight")
        expect(add).to_be_in_viewport(ratio=1)
        page.screenshot(path=f"{SHOTS}/popup-{tag}-adicionais.png")

        # Enter num campo de texto não adiciona; Ctrl+Enter não lança o pedido
        note = pop.get_by_label("Alguma observação?")
        note.fill("bem assada")
        note.press("Enter")
        expect(pop).to_be_visible()
        if tag == "desktop":
            pop.get_by_role("button", name="Aumentar quantidade").click()
            pop.get_by_role("button", name="Diminuir quantidade").click()
            pop.locator("h2").click()
            page.keyboard.press("Enter")
        else:
            add.click()
        expect(pop).to_have_count(0)
        expect(d).to_be_visible()
        if tag == "desktop":
            expect(search).to_be_focused()
            ok(True, "Enter adiciona e o foco volta à busca")
        line = d.locator(".no-lines li")
        expect(line).to_have_count(1)
        expect(line).to_contain_text("1/2 Matriciana")
        expect(line).to_contain_text("borda de catupiry")
        expect(line).to_contain_text("bem assada")
        ok(line.locator(".stepper b").inner_text() == "2", f"{tag}: duas pizzas no pedido")

        # editar: reabre com as escolhas
        line.locator(".no-line-edit").click()
        expect(pop.locator("label.cx-opt[data-checked]")).to_have_count(3)
        expect(pop.locator(".cx-flavors li")).to_have_count(2)
        expect(note).to_have_value("bem assada")
        expect(pop.locator(".cx-qty span")).to_have_text("2")
        pop.locator("label.cx-opt", has_text=EXTRAS[1]).click()
        pop.get_by_role("button", name="Diminuir quantidade").click()
        expect(add).to_contain_text("Salvar")
        saved = brl(add.inner_text())
        ok(saved < one, f"{tag}: sem o segundo adicional fica mais barato")
        add.click()
        expect(line).to_have_count(1)
        expect(line).not_to_contain_text("molho de tomate napolitano")
        ok(line.locator(".stepper b").inner_text() == "1" and brl(line.locator("> span.num").inner_text()) == saved, f"{tag}: edição salva no mesmo item")
        no_scroll(page, f"itens depois de editar {tag}")

        # Esc fecha só o popup e não mexe no pedido
        line.locator(".no-line-edit").click()
        pop.locator("label.cx-opt", has_text=EXTRAS[0]).click()
        page.keyboard.press("Escape")
        expect(pop).to_have_count(0)
        expect(d).to_be_visible()
        expect(line).to_contain_text("requeijão Catupiry")
        ok(True, f"{tag}: Esc fecha só o popup")
        search.fill("coca")
        d.locator(".no-product").first.click()
        expect(line).to_have_count(2)
        ok(pop.count() == 0, f"{tag}: refrigerante entra direto")
        page.screenshot(path=f"{SHOTS}/popup-{tag}-pedido.png")

        if tag == "desktop":
            d.get_by_role("button", name="Balcão").click()
            d.get_by_label("Nome do cliente").fill("Popup Exemplo")
            d.get_by_role("button", name="Maquininha").click()
            before = count()
            launch(d).click()
            expect(page.get_by_text("lançado", exact=False)).to_be_visible()
            total = int(sql("select total_cents from orders where customer_name = 'Popup Exemplo'"))
            coke = int(sql("select items->1->>'unitCents' from orders where customer_name = 'Popup Exemplo'"))
            ok(count() == before + 1 and total == saved + coke, f"servidor aceitou o preço do popup: {total}")

            # combo no mesmo popup: obrigatórios, quantidade e edição
            d = open_new(page)
            name = sql(f"""select p->>'name' from menus, jsonb_array_elements(data->'products') p where store_slug = '{STORE}' and p->'combo' is not null and coalesce((p->>'available')::boolean, true) and (p->'combo'->>'pizzas')::int > 0 limit 1""")
            d.get_by_role("searchbox", name="Buscar produto").fill(name)
            d.locator(".no-product").first.click()
            add = pop.locator(".cx-cta")
            add.click()
            expect(pop.locator(".cx-warn")).to_contain_text("Escolha")
            for group in pop.locator("fieldset.cx-group:has(input[type=radio])").all():
                group.locator("label.cx-opt").first.click()
            pop.get_by_role("button", name="Aumentar quantidade").click()
            add.click()
            expect(pop).to_have_count(0)
            d.locator(".no-line-edit").click()
            expect(pop.locator(".cx-qty span")).to_have_text("2")
            ok(pop.locator("input[type=radio]:checked").count() > 0, "combo: obrigatórios, quantidade e edição")
            page.keyboard.press("Escape")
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

    # ---------- entrega sem motoboy ----------
    def seed(code):
        sql(f"""insert into orders (store_slug, code, customer_name, customer_phone, type, address, distance_km, items, total_cents, payment_method, payment_status, status, origin)
            values ('{STORE}', '{code}', 'Cliente {code}', '51900000077', 'delivery', '{KNOWN}', 2.4, '[{{"name":"Coca-Cola 2 L","qty":1,"unitCents":1500}}]', 1500, 'dinheiro', 'na_entrega', 'pronto', 'telefone')""")
        expect(card(code)).to_be_visible(timeout=15000)

    wrap = lambda code: page.locator(".card-wrap", has=page.locator(".order-top strong", has_text=code))
    courier_of = lambda code: sql(f"select coalesce(courier_id, '-') || ' ' || coalesce(courier_payout_cents::text, '-') from orders where code = '{code}'")
    patch = lambda code, **b: desk.request.patch(BASE + f"/api/pedidos/{code}", data={"loja": STORE, **b}).status
    seed("F-3001")
    ok(patch("F-3001", status="entrega", motoboy="m999") == 400 and status("F-3001") == "pronto", "motoboy desconhecido continua recusado")
    wrap("F-3001").get_by_label("Motoboy").select_option(label="Sem motoboy")
    wrap("F-3001").screenshot(path=f"{SHOTS}/sem-motoboy-pronto.png")
    wrap("F-3001").get_by_role("button", name="Saiu para entrega").click()
    wait_status("F-3001", "entrega")
    ok(courier_of("F-3001") == "- -", "saiu sem motoboy e sem repasse")
    ok(page.locator("dialog[open]").count() == 0, "sem motoboy não abre o resumo para enviar")
    expect(wrap("F-3001")).to_contain_text("sem motoboy")
    ok(wrap("F-3001").get_by_text("Repasse").count() == 0, "cartão sem repasse")
    page.wait_for_timeout(9000)  # duas buscas no banco depois da janela de 8 s: o cartão não pode sair do lugar
    expect(wrap("F-3001").get_by_role("button", name="Marcar como entregue")).to_be_visible()
    no_scroll(page, "entrega sem motoboy")
    wrap("F-3001").screenshot(path=f"{SHOTS}/sem-motoboy-entrega.png")
    wrap("F-3001").get_by_role("button", name="Marcar como entregue").click()
    wait_status("F-3001", "finalizado")
    ok(courier_of("F-3001") == "- -", "finalizado sem motoboy, fora do acerto")

    # pelo painel do pedido, e a volta para Pronto solta e reescolhe
    seed("F-3002")
    card("F-3002").click()
    act("Saiu para entrega").click()
    dlg = page.get_by_role("dialog")
    dlg.get_by_label("Motoboy").select_option(label="Motoboy Exemplo")
    dlg.get_by_role("button", name="Saiu para entrega").click()
    wait_status("F-3002", "entrega")
    ok(courier_of("F-3002").startswith("m") and not courier_of("F-3002").endswith("-"), "com motoboy, grava quem leva e o repasse")
    page.get_by_role("dialog").get_by_role("button", name="Fechar").click()
    ok(wrap("F-3002").get_by_role("button", name="Marcar como entregue").count() == 0, "com motoboy, continua pedindo o código")
    wrap("F-3002").get_by_role("button", name="Voltar para", exact=False).click()
    wait_status("F-3002", "pronto")
    act("Saiu para entrega").click()
    dlg.get_by_label("Motoboy").select_option(label="Sem motoboy")
    page.screenshot(path=f"{SHOTS}/sem-motoboy-escolha.png")
    dlg.get_by_role("button", name="Saiu para entrega").click()
    wait_status("F-3002", "entrega")
    ok(courier_of("F-3002") == "- -", "reenviado sem motoboy: o repasse anterior some")
    act("Marcar como entregue").click()
    wait_status("F-3002", "finalizado")

    # loja sem nenhum motoboy cadastrado
    page.close()
    saved = sql(f"with d as (delete from couriers where store_slug = '{STORE}' returning *) select json_agg(d) from d")
    page = board(desk)
    seed("F-3003")
    wrap("F-3003").get_by_role("button", name="Saiu para entrega").click()
    wait_status("F-3003", "entrega")
    page.screenshot(path=f"{SHOTS}/sem-motoboy-nenhum.png")
    wrap("F-3003").get_by_role("button", name="Marcar como entregue").click()
    wait_status("F-3003", "finalizado")
    ok(True, "loja sem motoboy cadastrado despacha e finaliza")
    sql(f"insert into couriers overriding system value select * from json_populate_recordset(null::couriers, $j${saved}$j$)")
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
