"""Cashback e roleta de ponta a ponta, só com telefones e nomes fictícios. Rode por rodar.sh."""
import base64, json, os, secrets, subprocess, time, urllib.request
from concurrent.futures import ThreadPoolExecutor
from playwright.sync_api import sync_playwright, expect

BASE, DB = "http://localhost:3100", os.environ["TESTE_DB"]
STORE = "hugos-pizza"
SHOTS = os.environ.get("TESTE_FOTOS", "/tmp/fidelizacao")
os.makedirs(SHOTS, exist_ok=True)
COKE = {"kind": "item", "productId": "b-coca"}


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


def post(path, data, headers=None):
    """Chamada pública, sem login (o que o navegador de qualquer pessoa consegue mandar)."""
    req = urllib.request.Request(BASE + path, data=json.dumps(data).encode(), headers={"Content-Type": "application/json", **(headers or {})})
    try:
        with urllib.request.urlopen(req) as r:
            return r.status, json.load(r)
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read() or b"{}")


n = [1000]


def draft(qty=4, delivery=False, price=999, pick=COKE, **extra):
    n[0] += 1
    return {"code": f"F-{n[0]}", "type": "delivery" if delivery else "retirada", "address": "Rua de Teste, 100" if delivery else None,
            "distanceKm": 2 if delivery else None, "etaMin": 30, "token": secrets.token_urlsafe(18),
            "lines": [{"name": "Coca", "qty": qty, "unitCents": price, "pick": pick}], **extra}


def client(phone):
    return {"firstName": "Cliente", "lastName": "Fictício", "phone": phone, "email": "cliente@exemplo.test"}


def order(phone, d=None, method="maquininha", **body):
    d = d or draft()
    st, r = post("/api/pedidos", {"loja": STORE, "pedido": d, "cliente": client(phone), "metodo": method, **body})
    return st, r, d


def row(code, cols="total_cents, cashback_cents"):
    return sql(f"select {cols} from orders where code = '{code}'")


def quote(phone, use=False, d=None, **extra):
    return post("/api/fidelidade/cotacao", {"loja": STORE, "telefone": phone, "pedido": d or draft(), "usarCashback": use, **extra})[1]


def balance(phone):
    return quote(phone)["balanceCents"]


# aviso de cookies já respondido, para não cobrir a tela
COOKIES = f"""localStorage.setItem('fornum:cookies:{STORE}', JSON.stringify({{v: 'rejeitado', at: Date.now()}}));"""


def no_scroll(page, what, only=".table-wrap, main"):
    over = page.evaluate("""only => [document.documentElement, ...document.querySelectorAll('dialog[open], dialog[open] .modal-body, dialog[open] .sheet-body, ' + only)]
        .filter(e => e.scrollWidth > e.clientWidth + 1).map(e => e.tagName + '.' + e.className)""", only)
    ok(not over, f"sem rolagem horizontal: {what} {over or ''}")


with sync_playwright() as p:
    browser = p.chromium.launch()
    admin, manager, anon = browser.new_context(), browser.new_context(), browser.new_context()
    admin.add_cookies([cookie("dona@exemplo.test", "admin")])
    manager.add_cookies([cookie("gerente@exemplo.test", "gerente")])
    admin.request.get(BASE + "/loja/clientes")
    admin.request.get(BASE + f"/api/horarios?loja={STORE}")  # cria as tabelas
    sql(f"""insert into store_members (store_slug, email, role, status) values ('{STORE}', 'dona@exemplo.test', 'admin', 'ativo'), ('{STORE}', 'gerente@exemplo.test', 'gerente', 'ativo');
        update store_members set user_id = case role when 'admin' then '00000000-0000-0000-0000-000000000001'::uuid else '00000000-0000-0000-0000-000000000002'::uuid end;
        insert into store_settings (store_slug, data) values ('{STORE}', '{{"demo": false, "origin": {{"lat": -29.7, "lng": -51.1, "formatted": "Loja de teste"}}}}') on conflict (store_slug) do update set data = store_settings.data || excluded.data""")

    def move(code, status, ctx=admin):
        r = ctx.request.patch(f"{BASE}/api/pedidos/{code}", data={"loja": STORE, "status": status})
        ok(r.status == 200, f"pedido {code} para {status}")

    # ---------------- cashback ----------------
    save = lambda ctx, body: ctx.request.put(BASE + "/api/configuracoes/fidelizacao", data=body).status
    cb = {"enabled": True, "pct": 10, "days": 30, "minOrderCents": 0}
    ok(save(anon, {"cashback": cb}) == 401 and save(manager, {"cashback": cb}) == 403, "só o Administrador configura o cashback")
    ok(save(admin, {"cashback": {**cb, "pct": 11}}) == 400 and save(admin, {"cashback": {**cb, "pct": 2.5}}) == 400 and save(admin, {"cashback": {**cb, "pct": 0}}) == 400, "percentual só inteiro de 1 a 10")
    ok(save(admin, {"cashback": cb}) == 200, "cashback salvo")
    ok("cashback ligado, 10%" in sql("select detail from access_log where action = 'fidelizacao_alterada' and email = 'dona@exemplo.test' order by id desc limit 1"), "mudança registrada com autoria")

    ana = "51900000101"
    st, r, d = order(ana, draft(4, delivery=True))
    ok(st == 200, f"pedido com entrega aceito {r}")
    first = d["code"]
    fee = int(row(first, "delivery_fee_cents"))
    ok(fee > 0 and balance(ana) == 0, "antes de finalizar não há crédito")
    move(first, "finalizado")
    ok(balance(ana) == 399, "finalizado gera 10% dos itens, sem a taxa de entrega (R$ 39,96 gera R$ 3,99)")
    ok(sql(f"select reason || '|' || actor from loyalty_ledger where order_code = '{first}'") == f"Pedido {first} finalizado: 10% dos itens|dona@exemplo.test", "crédito registra por quê e quem")
    move(first, "finalizado")
    ok(sql("select count(*) from loyalty_ledger") == "1", "finalizar de novo não duplica")
    days = sql("select round(extract(epoch from expires_at - created_at) / 86400) from loyalty_ledger")
    ok(days == "30", "validade de 30 dias")
    track = admin.request.get(f"{BASE}/api/acompanhar/{first}?loja={STORE}", headers={"x-pedido-chave": d["token"]}).json()
    ok(track["earned"]["cents"] == 399, "acompanhamento mostra o ganho para quem tem a chave")
    ok("earned" not in anon.request.get(f"{BASE}/api/acompanhar/{first}?loja={STORE}").json(), "sem a chave o ganho não aparece")

    q = quote(ana, True)
    ok((q["cashbackCents"], q["totalCents"]) == (399, 3996 - 399), f"pagamento mostra o desconto: {q}")
    st, r, d2 = order(ana, draft(cashbackCents=999999, totalCents=1), usarCashback=True, cashbackCents=999999, totalCents=1)
    ok(st == 200 and row(d2["code"]) == "3597|399" and r["totalCents"] == 3597, "servidor refaz a conta e ignora valores do navegador")
    ok(balance(ana) == 0, "saldo gasto")
    st, _, d3 = order(ana, usarCashback=True)
    ok(row(d3["code"]) == "3996|0", "sem saldo não há desconto")
    ok(sql(f"select actor || '|' || amount_cents from loyalty_ledger where order_code = '{d2['code']}'") == "cliente (cardápio)|-399", "uso registrado")
    move(d2["code"], "finalizado")
    ok(balance(ana) == 359, "o crédito sai sobre os itens pagos: (3996 - 399) x 10%")
    move(d2["code"], "cancelado")
    ok(balance(ana) == 399, "cancelado depois: estorna o ganho e devolve o usado")
    ok(sql(f"select string_agg(amount_cents::text, ',' order by id) from loyalty_ledger where order_code = '{d2['code']}'") == "-399,359,399,-359", "extrato guarda uso, crédito e os dois estornos")
    move(first, "cancelado")
    ok(balance(ana) == 0, "cancelar o primeiro pedido tira o crédito dele, mesmo depois de usado e devolvido")

    def adjust(ctx, phone, cents, why):
        return ctx.request.post(BASE + "/api/clientes/fidelidade", data={"telefone": phone, "centavos": cents, "motivo": why})

    ok(adjust(manager, ana, 100, "teste").status == 403 and adjust(anon, ana, 100, "teste").status == 401, "ajuste só do Administrador")
    ok(anon.request.get(f"{BASE}/api/clientes/fidelidade?tel={ana}", headers={"x-fornum-role": "admin"}).status == 401, "cabeçalho forjado não abre o extrato")
    ok(adjust(admin, ana, 100, "").status == 400, "ajuste sem motivo é recusado")
    ok(adjust(admin, ana, -100, "tirar").status == 409, "ajuste não deixa o saldo negativo")
    ok(adjust(admin, ana, 1000, "Pizza chegou fria").status == 200 and balance(ana) == 1000, "ajuste com motivo")
    ok(sql("select actor || '|' || reason from loyalty_ledger where kind = 'ajuste'") == "dona@exemplo.test|Pizza chegou fria", "ajuste registra autor e motivo")
    ok(manager.request.get(f"{BASE}/api/clientes/fidelidade?tel={ana}").json()["balanceCents"] == 1000, "Gerente vê o extrato")

    save(admin, {"cashback": {**cb, "minOrderCents": 5000}})
    q = quote(ana, True)
    ok(q["usableCents"] == 0 and q["cashbackCents"] == 0 and "partir de" in q["note"], "pedido mínimo para usar")
    save(admin, {"cashback": cb})

    sql("update loyalty_ledger set expires_at = now() - interval '1 minute' where remaining_cents > 0")
    ok(balance(ana) == 0, "crédito vencido não vale")
    ok(sql("select actor || '|' || amount_cents from loyalty_ledger where kind = 'vencimento'") == "sistema|-1000", "vencimento registrado")

    adjust(admin, ana, 5000, "saldo para teste")
    st, _, big = order(ana, draft(2), usarCashback=True)
    ok(row(big["code"]) == "0|1998" and balance(ana) == 3002, "saldo maior que os itens: desconta só até o total, sem troco")
    move(big["code"], "cancelado")
    ok(balance(ana) == 5000, "cancelado devolve o usado")

    # dois pedidos ao mesmo tempo não gastam o mesmo saldo
    beto = "51900000102"
    adjust(admin, beto, 1000, "saldo para teste")
    with ThreadPoolExecutor(4) as pool:
        done = list(pool.map(lambda x: order(beto, x, usarCashback=True), [draft() for _ in range(4)]))
    ok(all(x[0] == 200 for x in done) and sql(f"select sum(cashback_cents) from orders where customer_phone = '{beto}'") == "1000", "pedidos simultâneos não gastam duas vezes")

    # recusado antes de gravar não prende o saldo
    carla = "51900000103"
    adjust(admin, carla, 700, "saldo para teste")
    st, _, _ = order(carla, method="boleto", usarCashback=True)
    ok(st == 400 and balance(carla) == 700, "pedido recusado devolve o reservado")

    # entrega confirmada pelo motoboy também gera crédito
    duda = "51900000104"
    st, _, dm = order(duda, draft(4, delivery=True))
    ok(st == 200, "pedido para o motoboy")
    sql(f"insert into couriers (store_slug, name, phone, token) values ('{STORE}', 'Motoboy Teste', '51900000999', 'tokendemotoboyteste123456'); update orders set status = 'entrega', courier_id = (select 'm' || id from couriers) where code = '{dm['code']}'")
    st, r = post("/api/motoboy/entrega", {"token": "tokendemotoboyteste123456", "pedido": dm["code"], "code": duda[-4:]})
    ok(st == 200 and balance(duda) == 399, f"entrega do motoboy gera o crédito {r}")

    # telefone gera; balcão e iFood não
    def staff(channel, phone):
        r = admin.request.post(BASE + "/api/pedidos/balcao", data={"loja": STORE, "canal": channel, "cliente": {"nome": "Cliente Loja", "telefone": phone}, "metodo": "maquininha", "pedido": draft()})
        ok(r.status == 200, f"pedido pelo {channel} {r.text()[:100]}")
        move(r.json()["code"], "finalizado")
        return balance(phone)

    ok(staff("telefone", "51900000105") == 399, "pedido por telefone gera cashback")
    ok(staff("balcao", "51900000106") == 0, "balcão não gera")
    sql(f"""insert into orders (store_slug, code, customer_name, customer_phone, type, items, total_cents, payment_method, payment_status, origin)
        values ('{STORE}', 'IF-1', 'Cliente iFood', '51900000107', 'retirada', '[{{"qty":1,"unitCents":5000,"name":"x"}}]', 5000, 'ifood', 'aprovado', 'ifood')""")
    move_ifood = sql("update orders set status = 'finalizado' where code = 'IF-1'")
    ok(balance("51900000107") == 0, "iFood não gera")

    ok(sql("select count(*) from (select phone from loyalty_ledger group by phone having sum(amount_cents) <> sum(remaining_cents)) x") == "0", "extrato fecha com o saldo em todos os telefones")

    fin = admin.request.get(BASE + "/loja/financeiro")
    ok(fin.status == 200, "financeiro abre")

    # ---------------- telas do cashback ----------------
    for w, h in ((1366, 900), (390, 844)):
        page = admin.new_page()
        page.set_viewport_size({"width": w, "height": h})
        page.goto(BASE + "/loja/configuracoes")
        page.locator("#cashback").get_by_role("button", name="Salvar cashback").wait_for()
        no_scroll(page, f"configurações do cashback {w}", "#cashback, #cashback *:not(input):not(select)")
        page.locator("#cashback").screenshot(path=f"{SHOTS}/config-cashback-{w}.png")
        page.goto(BASE + "/loja/clientes")
        page.get_by_role("button", name="Cliente Fictício").first.click()
        expect(page.locator("dialog .loy-balance")).to_be_visible()
        page.locator("dialog .loy-balance").scroll_into_view_if_needed()
        no_scroll(page, f"extrato {w}")
        page.screenshot(path=f"{SHOTS}/extrato-cliente-{w}.png")
        page.close()
    page = admin.new_page()
    page.goto(BASE + "/loja/financeiro")
    expect(page.get_by_text("Custo de fidelização")).to_be_visible()
    no_scroll(page, "financeiro 1366")
    page.screenshot(path=f"{SHOTS}/financeiro-1366.png")
    page.close()

    # checkout com o saldo à mostra
    for w, h in ((390, 844), (1366, 900)):
        ctx = browser.new_context(viewport={"width": w, "height": h})
        ctx.add_init_script(COOKIES + f"""localStorage.setItem('fornum:cliente', JSON.stringify({json.dumps(client(ana))}));
            sessionStorage.setItem('fornum:{STORE}', JSON.stringify({{lines: [{{key: 'c', name: 'Coca-Cola 600 ml', qty: 4, unitCents: 999, pick: {json.dumps(COKE)}}}], mode: 'retirada', address: null, placed: null}}))""")
        page = ctx.new_page()
        page.goto(f"{BASE}/c/{STORE}/pagamento")
        box = page.get_by_role("checkbox", name="Usar R$ 39,96 de cashback")
        box.check()
        expect(page.locator(".cx-totals .cx-total").last).to_have_text("R$ 0,00")
        expect(page.get_by_role("button", name="Fazer pedido", exact=True)).to_be_enabled()
        no_scroll(page, f"checkout com cashback {w}")
        page.screenshot(path=f"{SHOTS}/checkout-cashback-{w}.png", full_page=True)
        if w == 390:
            page.get_by_role("button", name="Fazer pedido", exact=True).click()
            page.wait_for_url("**/pedido/**")
            code = page.url.split("/pedido/")[1].split("#")[0]
            expect(page.get_by_text("Cashback usado")).to_be_visible()
            move(code, "finalizado")
            adjust(admin, ana, 4000, "repor saldo do teste")
            page.reload()
            expect(page.get_by_text("cashback usado", exact=False).first).to_be_visible()
        ctx.close()
    ctx = browser.new_context(viewport={"width": 390, "height": 844})
    ctx.add_init_script(COOKIES)
    page = ctx.new_page()
    page.goto(f"{BASE}/c/{STORE}/pedido/{dm['code']}#t={dm['token']}")
    expect(page.get_by_text("Você ganhou R$ 3,99 de cashback, vale até", exact=False)).to_be_visible()
    no_scroll(page, "acompanhamento 390")
    page.screenshot(path=f"{SHOTS}/acompanhamento-cashback-390.png", full_page=True)
    ctx.close()
    browser.close()
print("tudo certo")
