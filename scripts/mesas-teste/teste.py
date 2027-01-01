"""Comandas das mesas: dois aparelhos, cozinha, gestor e caixa. Rode por rodar.sh."""
import base64, json, os, secrets, subprocess, time, urllib.request
from playwright.sync_api import sync_playwright, expect

BASE, DB = f"http://localhost:{os.environ.get('PORTA', '3500')}", os.environ["TESTE_DB"]
STORE = "hugos-pizza"
SHOTS = os.environ.get("TESTE_FOTOS", "/tmp/mesas")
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


def cookie(who, role):
    uid = f"00000000-0000-0000-0000-0000000000{'01' if role == 'admin' else '02'}"
    b = lambda d: base64.urlsafe_b64encode(json.dumps(d).encode()).decode().rstrip("=")
    exp = int(time.time()) + 3600
    jwt = f"{b({'alg': 'HS256'})}.{b({'sub': uid, 'email': who, 'exp': exp, 'aal': 'aal2', 'amr': []})}.c2ln"
    s = {"access_token": jwt, "refresh_token": "x", "expires_at": exp, "expires_in": 3600, "token_type": "bearer", "user": {"id": uid, "email": who}}
    return {"name": "sb-127-auth-token", "value": "base64-" + b(s), "url": BASE}


def no_scroll(page, what, only=".table-wrap, main"):
    over = page.evaluate("""only => [document.documentElement, ...document.querySelectorAll('dialog[open], dialog[open] .modal-body, dialog[open] .sheet-body, ' + only)]
        .filter(e => e.scrollWidth > e.clientWidth + 1).map(e => e.tagName + '.' + e.className)""", only)
    ok(not over, f"sem rolagem horizontal: {what} {over or ''}")


with sync_playwright() as p:
    browser = p.chromium.launch()
    ctx = {r: browser.new_context(viewport={"width": 1280, "height": 900}) for r in ("admin", "gerente", "cozinha", "anon")}
    who = {"admin": "01", "gerente": "02", "cozinha": "03"}
    for r, n in who.items():
        c = cookie(f"{r}@exemplo.test", r)
        # o token falso leva o id de cada pessoa
        s = json.loads(base64.urlsafe_b64decode(c["value"][7:] + "=="))
        head_, pay, sig = s["access_token"].split(".")
        claims = json.loads(base64.urlsafe_b64decode(pay + "=="))
        claims["sub"] = s["user"]["id"] = f"00000000-0000-0000-0000-0000000000{n}"
        s["access_token"] = f"{head_}.{base64.urlsafe_b64encode(json.dumps(claims).encode()).decode().rstrip('=')}.{sig}"
        c["value"] = "base64-" + base64.urlsafe_b64encode(json.dumps(s).encode()).decode().rstrip("=")
        ctx[r].add_cookies([c])
    admin, manager, kitchen, anon = ctx["admin"], ctx["gerente"], ctx["cozinha"], ctx["anon"]
    admin.request.get(BASE + f"/api/horarios?loja={STORE}")  # cria as tabelas
    admin.request.get(BASE + "/loja/clientes")
    for r, n in who.items():
        sql(f"insert into store_members (store_slug, email, role, status, user_id) values ('{STORE}', '{r}@exemplo.test', '{r}', 'ativo', '00000000-0000-0000-0000-0000000000{n}')")
    sql(f"""insert into store_settings (store_slug, data) values ('{STORE}', '{{"demo": false}}') on conflict (store_slug) do update set data = store_settings.data || excluded.data""")
    cfg = {"delivery": True, "pickup": True, "enabled": True, "tables": 12, "serviceFeeOn": True, "serviceFeePct": 10}
    ok(admin.request.put(BASE + "/api/configuracoes/atendimento", data=cfg).status == 200, "mesas ligadas, serviço de 10%")

    api = BASE + "/api/pedidos/mesas"
    ok(anon.request.get(api).status == 401 and kitchen.request.get(api).status == 403, "sem login e Cozinha não leem as comandas")
    ok(kitchen.request.post(api, data={"acao": "abrir", "mesa": 1, "pessoas": 2}).status == 403, "Cozinha não abre mesa")
    errors = []

    a = admin.new_page()
    b = manager.new_page()
    k = kitchen.new_page()
    board = manager.new_page()
    for pg in (a, b, k, board):
        pg.on("pageerror", lambda e: errors.append(str(e)))
    a.goto(BASE + "/loja/mesas")
    b.goto(BASE + "/loja/mesas")
    k.goto(BASE + "/cozinha")
    tile = lambda pg, n: pg.locator(f"#mesa-{n}")
    focus = lambda pg: pg.evaluate("window.dispatchEvent(new Event('focus'))")

    tile(a, 5).click()
    a.get_by_role("button", name="Abrir mesa 5").click()
    expect(a.get_by_text("Mesa 5 aberta para 2 pessoas.")).to_be_visible()
    expect(tile(b, 5)).to_contain_text("2 pessoas", timeout=9000)
    ok(True, "mesa aberta num aparelho aparece no outro sozinha")

    def launch(pg, note=""):
        pg.get_by_role("button", name="Lançar pedido").click()
        pg.get_by_role("searchbox", name="Buscar produto").fill("coca")
        pg.locator(".no-product").first.click()
        expect(pg.locator("dialog.product-pop")).to_have_count(0)
        if note:
            pg.get_by_label("Observação para a cozinha", exact=False).fill(note)
        pg.get_by_role("button", name="Enviar para a cozinha", exact=False).click()
        expect(pg.get_by_text("foi para a cozinha", exact=False)).to_be_visible()

    tile(b, 5).click()
    # os dois lançam na mesma mesa, um sem ter visto o outro
    launch(a, "com gelo")
    launch(b, "sem gelo")
    ok(sql("select count(*) from orders where tab_id is not null and table_number = 5 and type = 'mesa' and status = 'preparo'") == "2", "duas rodadas, nenhuma perdida")
    focus(a)
    expect(a.locator(".rounds > li")).to_have_count(2)
    ok(True, "as duas telas mostram as duas rodadas")

    expect(k.get_by_text("Mesa 5")).to_have_count(2, timeout=9000)
    ok(True, "a cozinha, em outro aparelho, recebe as rodadas")
    board.goto(BASE + "/loja/pedidos")
    codes = sql("select string_agg(code, ',' order by created_at) from orders where tab_id is not null").split(",")
    for c in codes:
        expect(board.get_by_text(c).first).to_be_visible(timeout=9000)
    ok(True, "o gestor de pedidos mostra as rodadas")

    tab = sql("select id from table_tabs where status = 'aberta'")
    price = int(sql(f"select total_cents from orders where code = '{codes[0]}'"))
    coca = int(sql(f"select items->0->>'unitCents' from orders where code = '{codes[0]}'"))
    body = {"acao": "lancar", "comanda": tab, "chave": "envio-repetido-1", "itens": [{"pick": {"kind": "item", "productId": "b-coca"}, "qty": 1, "unitCents": coca}]}
    ok(admin.request.post(api, data=body).status == 200 and admin.request.post(api, data=body).status == 200, "mesmo envio duas vezes")
    ok(sql("select count(*) from orders where tab_id is not null") == "3", "envio repetido não duplica a rodada")

    a.reload()
    tile(a, 5).click()
    expect(a.locator(".rounds > li")).to_have_count(3)
    ok(True, "depois de recarregar a comanda continua lá")
    no_scroll(a, "mesas", "main, .table-panel")
    a.screenshot(path=f"{SHOTS}/comanda.png")

    k.locator(".ticket-bump").first.click()
    expect(a.get_by_text("Pronto", exact=True).first).to_be_visible(timeout=9000)
    ok(True, "o pronto da cozinha aparece na mesa")
    a.get_by_role("button", name="Marcar servido").first.click()
    expect(a.get_by_text("Servido", exact=True)).to_have_count(1)
    ok(sql(f"select status from orders where code = '{codes[0]}'") == "finalizado", "rodada servida")

    subtotal = int(sql("select sum(total_cents) from orders where tab_id is not null"))
    total = subtotal + round(subtotal * 0.1)
    a.get_by_role("button", name="Fechar conta").click()
    a.get_by_text("Dinheiro", exact=True).click()
    a.get_by_role("button", name="Conta paga, liberar mesa").click()
    expect(a.get_by_text("Abra o caixa antes de fechar a conta", exact=False)).to_be_visible()
    ok(sql("select count(*) from cash_entries") == "0" and sql("select status from table_tabs") == "aberta", "sem caixa aberto não fecha nem cobra")
    sql(f"insert into cash_sessions (store_slug, opened_by, opening_cents) values ('{STORE}', 'admin@exemplo.test', 5000)")

    # valor velho na tela: entrou rodada em outro aparelho
    stale = {"acao": "fechar", "comanda": tab, "forma": "dinheiro", "servico": True, "total": total - 100}
    r = admin.request.post(api, data=stale)
    ok(r.status == 409 and "mudou" in r.json()["erro"], "não fecha com o valor antigo")

    # os dois aparelhos na conta, os dois fecham
    b.reload()
    tile(b, 5).click()
    b.get_by_role("button", name="Fechar conta").click()
    a.get_by_role("button", name="Conta paga, liberar mesa").click()
    expect(a.get_by_text("Mesa 5 fechada", exact=False)).to_be_visible()
    again = manager.request.post(api, data={**stale, "total": total})
    ok(again.status == 409 and "já foi encerrada" in again.json()["erro"], "fechar de novo é recusado")
    row = sql("select count(*), min(amount_cents), min(method), min(created_by), min(reason) from cash_entries")
    ok(row == f"1|{total}|dinheiro|admin@exemplo.test|Conta de mesa", f"um lançamento só, com quem recebeu: {row}")
    expect(tile(b, 5)).to_contain_text("Livre", timeout=9000)
    ok(True, "mesa liberada no outro aparelho")

    c = admin.new_page()
    c.goto(BASE + "/loja/caixa")
    expect(c.get_by_text("lançado por admin@exemplo.test", exact=False)).to_be_visible()
    expect(c.get_by_text("Conta de mesa")).to_be_visible()
    expect(c.get_by_text("Nenhuma venda recebida neste turno.")).to_be_visible()
    ok(True, "o caixa mostra o recebimento com o nome, sem contar a venda duas vezes")
    no_scroll(c, "caixa")

    # duas chamadas ao mesmo tempo numa comanda nova
    ok(manager.request.post(api, data={"acao": "abrir", "mesa": 7, "pessoas": 3}).status == 200, "gerente abre a mesa 7")
    ok(admin.request.post(api, data={"acao": "abrir", "mesa": 7, "pessoas": 2}).status == 409, "a mesma mesa não abre duas vezes")
    tab7 = sql("select id from table_tabs where status = 'aberta'")
    admin.request.post(api, data={**body, "comanda": tab7, "chave": "rodada-mesa-sete"})
    t7 = int(sql(f"select sum(total_cents) from orders where tab_id = {tab7}"))
    close = json.dumps({"acao": "fechar", "comanda": tab7, "forma": "pix", "servico": False, "total": t7})
    a.goto(BASE + "/loja/mesas")
    codes2 = a.evaluate("""async body => Promise.all([1, 2, 3].map(() => fetch('/api/pedidos/mesas', {method: 'POST', headers: {'Content-Type': 'application/json'}, body}).then(r => r.status)))""", close)
    ok(sorted(codes2) == [200, 409, 409], f"três fechamentos simultâneos, um só vale: {codes2}")
    ok(sql(f"select count(*) from cash_entries where tab_id = {tab7}") == "1", "sem cobrança duplicada")

    admin.request.post(api, data={"acao": "abrir", "mesa": 9, "pessoas": 2})
    tab9 = sql("select id from table_tabs where status = 'aberta'")
    admin.request.post(api, data={**body, "comanda": tab9, "chave": "rodada-mesa-nove"})
    code9 = sql(f"select code from orders where tab_id = {tab9}")
    focus(a)
    tile(a, 9).click()
    a.get_by_role("button", name="Cancelar comanda").click()
    a.get_by_role("button", name="Sim, cancelar").click()
    expect(a.get_by_text("cancelada. Nada foi cobrado.", exact=False)).to_be_visible()
    ok(sql(f"select status from orders where code = '{code9}'") == "cancelado" and sql(f"select count(*) from cash_entries where tab_id = {tab9}") == "0", "cancelar tira da cozinha e não cobra")
    manager.request.patch(BASE + f"/api/pedidos/{code9}", data={"loja": STORE, "status": "pronto"})
    ok(sql(f"select status from orders where code = '{code9}'") == "cancelado", "rodada cancelada não volta por tela atrasada")

    log = sql("select string_agg(action || ':' || email, ' ' order by id) from access_log where action like 'mesa%' or action like 'comanda%'")
    ok(log.count("mesa_aberta") == 3 and log.count("comanda_fechada") == 2 and "comanda_cancelada:admin@exemplo.test" in log, "registro de acessos")

    # ---------- meio a meio, borda e adicional ----------
    ed = admin.new_page()
    ed.on("pageerror", lambda e: errors.append(str(e)))
    ed.goto(BASE + "/loja/cardapio")
    ed.get_by_role("button", name="Sabores e bordas").click()
    ed.get_by_role("button", name="Até 2", exact=True).click()
    ed.get_by_role("button", name="Nova borda").click()
    ed.get_by_placeholder("Ex.: Catupiry").fill("Catupiry")
    ed.get_by_role("button", name="Salvar regras da pizza").click()
    expect(ed.get_by_role("button", name="Regras salvas")).to_be_visible()
    PIZZA, HALF = "Pizza Marguerita (mozzarella e tomate cereja)", "g-matriciana"
    SAUCE, CRUST = "Pote de 70 ml de requeijão Catupiry", "borda de catupiry"
    brl = lambda t: int("".join(c for c in t.rsplit("R$", 1)[1] if c.isdigit()))

    # o preço que o cliente vê no cardápio para essa montagem
    shop = anon.new_page()
    shop.on("pageerror", lambda e: errors.append(str(e)))
    shop.goto(BASE + f"/c/{STORE}")
    shop.wait_for_load_state("networkidle")
    shop.locator(".cx-cookies-actions button", has_text="Rejeitar").click()
    if shop.get_by_role("button", name="Entendi").is_visible():
        shop.get_by_role("button", name="Entendi").click()
    shop.locator(".cx-item", has_text=PIZZA).first.click()
    shop.locator(".cx-flavors + label select").select_option(HALF)
    shop.locator("label.cx-opt", has_text="Borda de catupiry").click()
    shop.locator("label.cx-opt", has_text=SAUCE).click()
    expect(shop.locator(".cx-cta .num")).not_to_have_text("R$ 0,00")
    menu_price = brl(shop.locator(".cx-cta .num").inner_text())
    ok(menu_price > 0, f"cardápio cobra {menu_price} pela montagem")

    def build(pg):
        pg.get_by_role("searchbox", name="Buscar produto").fill("marguerita (mozz")
        pg.locator(".no-product").first.click()
        b = pg.locator("dialog.product-pop")
        b.locator(".cx-flavors + label select").select_option(HALF)
        b.locator("label.cx-opt", has_text="Borda de catupiry").click()
        b.locator("label.cx-opt", has_text=SAUCE).click()
        return b

    # balcão: mesmo seletor, mesmo preço
    board.goto(BASE + "/loja/pedidos")
    board.get_by_role("button", name="Novo pedido").first.click()
    ok(brl(build(board).get_by_role("button", name="Adicionar", exact=False).inner_text()) == menu_price, "no balcão a montagem custa o mesmo")

    cel = admin.new_page()
    cel.on("pageerror", lambda e: errors.append(str(e)))
    cel.set_viewport_size({"width": 360, "height": 740})
    cel.goto(BASE + "/loja/mesas")
    tile(cel, 3).click()
    cel.get_by_role("button", name="Abrir mesa 3").click()
    cel.get_by_role("button", name="Lançar pedido").click()
    b3 = build(cel)
    b3.get_by_label("Alguma observação?").fill("bem assada")
    b3.get_by_role("button", name="Aumentar quantidade").click()
    add = b3.get_by_role("button", name="Adicionar", exact=False)
    ok(brl(add.inner_text()) == 2 * menu_price, "na mesa a montagem custa o mesmo, vezes 2")
    no_scroll(cel, "montagem do item em 360px", "main, .table-panel, dialog.product-pop, .product-pop .sheet-body")
    cel.screenshot(path="/tmp/popup-mesa-360.png")
    # Enter na observação não envia a rodada (o popup fica fora do formulário)
    b3.get_by_label("Alguma observação?").press("Enter")
    expect(b3).to_be_visible()
    ok(sql("select count(*) from orders where table_number = 3") == "0", "Enter no popup não manda a rodada")
    add.click()
    expect(cel.locator(".round-line .item-parts li")).to_have_count(3)
    no_scroll(cel, "rodada em 360px", "main, .table-panel, .round-line")
    cel.locator(".round-lines").scroll_into_view_if_needed()
    cel.screenshot(path="/tmp/mesa-lancamento.png")
    cel.get_by_role("button", name="Enviar para a cozinha", exact=False).click()
    expect(cel.get_by_text("foi para a cozinha", exact=False)).to_be_visible()

    tab3 = sql("select id from table_tabs where status = 'aberta' and table_number = 3")
    code3, total3, unit3 = sql(f"select code, total_cents, items->0->>'unitCents' from orders where tab_id = {tab3}").split("|")
    ok(int(unit3) == menu_price and int(total3) == 2 * menu_price, "o servidor gravou o preço do cardápio")
    ticket = k.locator(".ticket", has_text="Mesa 3")
    for text in ("1/2 Pizza Marguerita", "1/2 Matriciana", CRUST, SAUCE, "bem assada"):
        expect(ticket).to_contain_text(text, timeout=9000)
    ok(True, "a cozinha vê sabores, borda, adicional e observação")
    board.goto(BASE + "/loja/pedidos")
    expect(board.get_by_text(CRUST, exact=False).first).to_be_visible(timeout=9000)
    ok(True, "o gestor vê os detalhes")

    fee = round(2 * menu_price * 0.1)
    cel.get_by_role("button", name="Fechar conta").click()
    bill = cel.locator(".bill-items")
    for text in ("Pizza meia a meia", "1/2 Matriciana", CRUST, SAUCE):
        expect(bill).to_contain_text(text)
    values = bill.locator(".item-parts .num").all_inner_texts()
    ok(sum(brl(v) for v in values) == 2 * menu_price, f"as linhas menores somam o item: {values}")
    no_scroll(cel, "conta em 360px", "main, .table-panel, .bill-items")
    cel.locator(".table-panel").screenshot(path="/tmp/mesa-conta.png")

    # combinações inválidas
    good = {"kind": "item", "productId": "q-marguerita", "flavors": ["q-marguerita", HALF], "options": ["m-catupiry"]}
    good["crust"] = sql(f"select data->'pizzaRules'->'crusts'->0->>'id' from menus where store_slug = '{STORE}'")
    send = lambda pick, price, n: admin.request.post(api, data={"acao": "lancar", "comanda": tab3, "chave": f"invalida-{n:04d}", "itens": [{"pick": pick, "qty": 1, "unitCents": price}]})
    sweet = sql(f"select p->>'id' from menus, jsonb_array_elements(data->'products') p where store_slug = '{STORE}' and p->>'categoryId' = 'doces' limit 1")
    bad = [
        ("três sabores com o máximo em dois", {**good, "flavors": ["q-marguerita", HALF, "g-hugo"]}, menu_price),
        ("pizza doce como segundo sabor", {**good, "flavors": ["q-marguerita", sweet]}, menu_price),
        ("adicional de outro produto", {**good, "options": ["milho"]}, menu_price),
        ("borda que não existe", {**good, "crust": "nao-existe"}, menu_price),
        ("borda em bebida", {"kind": "item", "productId": "b-coca", "crust": good["crust"]}, coca),
        ("preço adulterado", good, 100),
    ]
    for n, (what, pick, price) in enumerate(bad):
        r = send(pick, price, n)
        ok(r.status == 409 and r.json()["erro"], f"recusa {what}: {r.json().get('erro')}")
    ok(sql(f"select count(*) from orders where tab_id = {tab3}") == "1", "nada inválido entrou na comanda")

    cel.get_by_text("Dinheiro", exact=True).click()
    cel.get_by_role("button", name="Conta paga, liberar mesa").click()
    expect(cel.get_by_text("Mesa 3 fechada", exact=False)).to_be_visible()
    ok(sql(f"select amount_cents from cash_entries where tab_id = {tab3}") == str(2 * menu_price + fee), f"caixa recebeu consumo mais serviço: {2 * menu_price + fee}")

    a.set_viewport_size({"width": 390, "height": 800})
    a.goto(BASE + "/loja/mesas")
    tile(a, 2).click()
    no_scroll(a, "mesas no celular", "main, .table-panel")
    ok(not errors, f"sem erro nas telas {errors}")
    browser.close()
print("\nTudo certo.")
