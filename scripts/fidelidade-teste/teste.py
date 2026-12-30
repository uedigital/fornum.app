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
    ip = f"10.{secrets.randbelow(250)}.{secrets.randbelow(250)}.{secrets.randbelow(250)}"  # o limite por IP é testado à parte
    req = urllib.request.Request(BASE + path, data=json.dumps(data).encode(), headers={"Content-Type": "application/json", "X-Forwarded-For": ip, **(headers or {})})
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

    # ---------------- roleta ----------------
    def spin(phone, acao="girar", headers=None, **extra):
        return post("/api/roleta", {"loja": STORE, "telefone": phone, "acao": acao, **extra}, headers)[1]

    def slices(*kinds, **kw):
        base = {"frete": (0, 49), "pct": (5, 30), "pct10": (10, 20), "valor": (2500, 1)}
        return [{"id": k, "kind": "pct" if k == "pct10" else k, "value": base[k][0], "chance": base[k][1], "minCents": kw.get("minCents", 3000), "days": 7, "costCents": 300} for k in base]

    wheel = {"enabled": True, "slices": slices()}
    rl = {"enabled": True, "autoOpen": False, "autoOpenSeconds": 3, "spinAgain": False, "spinAgainDays": 30, "weeklyCapCents": 0, "days": [0, 1, 2, 3, 4, 5, 6],
          "notOnPromo": False, "pixOnly": False, "categories": [], "showOnCounter": False, "showChances": True, "importedCountAsCustomer": True, "withCashback": True,
          "wheels": {"novo": wheel, "cliente": wheel}}

    def config(**patch):
        ok_ = save(admin, {"roulette": {**rl, **patch}})
        if ok_ != 200:
            raise AssertionError(f"não salvou a roleta {patch}: {ok_}")

    ok("não está disponível" in spin("51900000201")["error"], "a roleta nasce desligada")
    ok(save(anon, {"roulette": rl}) == 401 and save(manager, {"roulette": rl}) == 403, "só o Administrador configura a roleta")
    ok(save(admin, {"roulette": {**rl, "wheels": {"novo": {"enabled": True, "slices": slices()[:2]}, "cliente": wheel}}}) == 400, "menos de 3 fatias é recusado")
    ok(save(admin, {"roulette": {**rl, "categories": list("abcdef")}}) == 400, "mais de 5 categorias é recusado")
    test_body = {"slices": slices()}
    ok(anon.request.post(BASE + "/api/configuracoes/fidelizacao", data=test_body).status == 401 and manager.request.post(BASE + "/api/configuracoes/fidelizacao", data=test_body).status == 403, "testar giro é só do Administrador")
    hits = {}
    for _ in range(1000):
        i = admin.request.post(BASE + "/api/configuracoes/fidelizacao", data=test_body).json()["index"]
        hits[i] = hits.get(i, 0) + 1
    ok(all(abs(hits.get(i, 0) / 10 - c) <= 7 for i, c in enumerate((49, 30, 20, 1))), f"1000 giros de teste no servidor seguem as chances {sorted(hits.items())}")
    ok(sql("select count(*) from roulette_spins") == "0", "testar giro não gera prêmio")
    config()
    ok("roleta ligada" in sql("select detail from access_log where action = 'fidelizacao_alterada' order by id desc limit 1"), "mudança da roleta registrada")

    p1 = "51900000201"
    c = spin(p1, "checar")
    ok(c["ok"] and c["wheel"] == "novo" and len(c["slices"]) == 4 and "won" not in c, f"telefone novo cai na roleta de cliente novo {c}")
    with ThreadPoolExecutor(4) as pool:
        tries = list(pool.map(lambda _: spin(p1, index=3, premio={"kind": "valor", "value": 999999}, slices=[]), range(4)))
    ok(sum(1 for t in tries if t["ok"]) == 1 and sql(f"select count(*) from roulette_spins where phone = '{p1}'") == "1", "um giro por telefone, mesmo em cliques simultâneos")
    ok(int(sql(f"select (prize->>'value')::int from roulette_spins where phone = '{p1}'")) in (0, 5, 10, 2500), "o prêmio é o sorteado no servidor, não o que o navegador mandou")
    again = spin(p1)
    ok(not again["ok"] and again["prize"]["label"], "segundo giro recusado, mostrando o prêmio guardado")
    ok(sql(f"select count(*) from customers where phone = '{p1}'") == "0", "girar não cria cadastro de cliente")

    # forjar prêmio no pedido não dá desconto
    st, r, d = order("51900000202", prizeCents=3000, prizeId="1", premio={"value": 3000}, loyalty={"prizeKind": "valor"})
    ok(st == 200 and row(d["code"], "total_cents, prize_cents") == "3996|0", "pedido com prêmio forjado sai pelo preço cheio")
    ok(spin(ana, "checar")["wheel"] == "cliente", "quem já pediu pelo cardápio gira a roleta de cliente")
    sql(f"insert into customers (store_slug, phone, first_name, last_name, email, source, ext_source, ext_orders) values ('{STORE}', '51900000203', 'Importado', 'Fictício', '', 'planilha', 'brendi', 3)")
    ok(spin("51900000203", "checar")["wheel"] == "cliente", "importado com pedidos conta como cliente")
    config(importedCountAsCustomer=False)
    ok(spin("51900000203", "checar")["wheel"] == "novo", "e deixa de contar quando o dono desliga")
    config(wheels={"novo": {**wheel, "enabled": False}, "cliente": wheel})
    ok("só para quem já é cliente" in spin("51900000204")["error"], "roleta de cliente novo desligada")

    config(spinAgain=True, spinAgainDays=10)
    ok("girar de novo a partir de" in spin(p1)["error"], "girar de novo: ainda não")
    sql(f"update roulette_spins set created_at = now() - interval '11 days' where phone = '{p1}'")
    ok(spin(p1)["ok"] and sql(f"select count(*) from roulette_spins where phone = '{p1}'") == "2", "girar de novo depois de N dias")

    today = (int(sql("select extract(dow from now() at time zone 'America/Sao_Paulo')")))
    config(days=[(today + 1) % 7])
    ok("não está disponível" in spin("51900000205")["error"], "fora dos dias da semana")
    config(days=[today])
    ok(spin("51900000205", "checar")["ok"], "no dia certo")
    config()
    ok(not spin("51900000205", canal="mesa").get("ok") and not spin("51900000205", canal="balcao").get("ok"), "QR da mesa nunca; do balcão só se ligado")
    config(showOnCounter=True)
    ok(spin("51900000205", "checar", canal="balcao")["ok"], "balcão ligado")
    config()
    codes = [post("/api/roleta", {"loja": STORE, "telefone": "51900000206", "acao": "checar"}, {"X-Forwarded-For": "10.255.0.1"})[0] for _ in range(32)]
    ok(codes[0] == 200 and codes[-1] == 429, "limite de tentativas por IP")

    # ----- o prêmio no pagamento -----
    def give(phone, kind, value=0, minCents=0, costCents=300, **rules):
        prize = {"kind": kind, "value": value, "minCents": minCents, "days": 7, "costCents": costCents, "notOnPromo": False, "pixOnly": False, "categories": [], **rules}
        return sql(f"insert into roulette_spins (store_slug, phone, wheel, prize, expires_at) values ('{STORE}', '{phone}', 'novo', '{json.dumps(prize)}', now() + interval '7 days') returning id")

    p3 = "51900000303"
    give(p3, "frete")
    ok("para entrega" in quote(p3)["prize"]["reason"], "entrega grátis não vale na retirada, e o aviso diz por quê")
    q = quote(p3, d=draft(delivery=True))
    ok(q["prize"]["cents"] == fee and q["totalCents"] == 3996, f"entrega grátis aplicada {q['prize']}")
    sql(f"delete from roulette_spins where phone = '{p3}'")
    give(p3, "pct", 10, minCents=5000)
    ok("a partir de" in quote(p3)["prize"]["reason"] and quote(p3, d=draft(6))["prize"]["cents"] == 599, "compra mínima")
    sql(f"delete from roulette_spins where phone = '{p3}'")
    give(p3, "pct", 10, categories=["pizzas-que-nao-estao-na-sacola"])
    ok("um item de" in quote(p3)["prize"]["reason"], "regra de categoria")
    sql(f"update roulette_spins set prize = jsonb_set(prize, '{{categories}}', '[\"bebidas\"]') where phone = '{p3}'")
    ok(quote(p3)["prize"]["cents"] == 399, "categoria que está na sacola")
    sql(f"update roulette_spins set expires_at = now() - interval '1 minute' where phone = '{p3}'")
    ok(quote(p3)["prize"] is None, "prêmio vencido não vale")

    p4 = "51900000404"
    give(p4, "pct", 5)
    big_id = give(p4, "valor", 500)
    adjust(admin, p4, 10000, "saldo para teste")
    q = quote(p4, True)
    ok((q["prize"]["cents"], q["cashbackCents"], q["totalCents"]) == (500, 3496, 0), f"um prêmio por pedido (o maior), cashback junto, sem troco {q}")
    config(withCashback=False)
    q = quote(p4, True)
    ok(q["prize"]["cents"] == 0 and q["cashbackCents"] == 3996 and "cashback" in q["prize"]["reason"], "com a soma desligada, o cliente escolhe um dos dois")
    ok(quote(p4)["prize"]["cents"] == 500, "sem marcar o cashback o prêmio entra")
    config()
    before = balance(p4)
    st, r, d = order(p4, usarCashback=False)
    ok(row(d["code"], "total_cents, prize_cents, loyalty->>'prizeLabel'") == "3496|500|R$ 5 off", f"pedido usa o prêmio {r}")
    ok(sql(f"select used_order from roulette_spins where id = {big_id}") == d["code"], "prêmio marcado como usado")
    move(d["code"], "finalizado")
    ok(balance(p4) == before + 349, "cashback gerado sobre os itens já com o desconto do prêmio")
    st, _, d2 = order(p4)
    ok(row(d2["code"], "prize_cents") == "199", "o outro prêmio fica para o pedido seguinte")
    st, _, d3 = order(p4)
    ok(row(d3["code"], "prize_cents") == "0", "prêmio usado não vale duas vezes")
    move(d["code"], "cancelado")
    ok(sql(f"select used_order from roulette_spins where id = {big_id}") == "", "pedido cancelado devolve o prêmio")
    st, _, _ = order(p4, method="boleto")
    ok(st == 400 and sql(f"select count(*) from roulette_spins where phone = '{p4}' and used_order is null") == "1", "pedido recusado não prende o prêmio")
    config(enabled=False)
    ok(quote(p4)["prize"]["cents"] == 500, "quem já ganhou ainda usa com a roleta desligada")

    # ----- teto da semana e resultados -----
    spent = int(sql("select coalesce(sum((s.prize->>'costCents')::int), 0) from roulette_spins s join orders o on o.code = s.used_order where o.status <> 'cancelado'"))
    ok(spent == 300, f"custo dos prêmios usados na semana {spent}")
    config(weeklyCapCents=spent)
    ok("não está disponível" in spin("51900000207")["error"], "teto da semana tira a roleta")
    ok("Roleta de prêmios" not in anon.request.get(f"{BASE}/c/{STORE}").text(), "e o cartão sai do cardápio")
    config(weeklyCapCents=spent + 1)
    ok(spin("51900000207", "checar")["ok"], "abaixo do teto volta")
    sql("update roulette_spins set used_at = now() - interval '8 days' where used_order is not null")
    config(weeklyCapCents=spent)
    ok(spin("51900000207", "checar")["ok"], "semana nova zera o gasto")

    # ----- telas da roleta -----
    config(showChances=True)
    for w, h in ((1366, 900), (390, 844)):
        page = admin.new_page()
        page.set_viewport_size({"width": w, "height": h})
        page.goto(BASE + "/loja/configuracoes")
        box = page.locator("#roleta")
        box.get_by_role("button", name="Salvar roleta").wait_for()
        expect(box.get_by_text("Lei 5.768/1971", exact=False)).to_be_visible()
        box.get_by_role("button", name="Dividir as chances por igual").click()
        expect(box.locator(".loy-sum")).to_contain_text("100%")
        box.get_by_role("button", name="Testar giro").click()
        expect(box.get_by_text("nenhum prêmio foi criado", exact=False)).to_be_visible()
        expect(box.get_by_text("Custo por cliente novo")).to_be_visible()
        no_scroll(page, f"painel da roleta {w}", "#roleta, #roleta *:not(input):not(select):not(option)")
        wide = page.evaluate("""[...document.querySelectorAll('.table-wrap')].filter(e => e.scrollWidth > e.clientWidth + 1).map(e => e.closest('section')?.querySelector('h2')?.textContent)""")
        print("tabelas largas fora da seção:", w, wide)
        box.screenshot(path=f"{SHOTS}/config-roleta-{w}.png")
        page.close()

    def visit(w, h, phone, query="", init="", motion="no-preference"):
        ctx = browser.new_context(viewport={"width": w, "height": h}, reduced_motion=motion, extra_http_headers={"X-Forwarded-For": f"10.200.{secrets.randbelow(250)}.{secrets.randbelow(250)}"})
        ctx.add_init_script(COOKIES + init)
        page = ctx.new_page()
        page.goto(f"{BASE}/c/{STORE}{query}")
        return ctx, page

    for n_, (w, h) in enumerate(((390, 844), (1366, 900))):
        phone = f"5190000050{n_}"
        ctx, page = visit(w, h, phone)
        opener = page.get_by_role("button", name="Girar", exact=True)
        expect(opener).to_be_visible()
        no_scroll(page, f"cardápio com a roleta {w}")
        page.screenshot(path=f"{SHOTS}/cardapio-cartao-roleta-{w}.png")
        opener.focus()
        page.keyboard.press("Enter")
        dialog = page.get_by_role("dialog", name="Roleta de prêmios")
        dialog.get_by_label("WhatsApp").fill(phone)
        page.keyboard.press("Enter")
        go = dialog.get_by_role("button", name="Girar a roleta")
        expect(go).to_be_focused()
        dialog.get_by_text("Como funciona").click()
        expect(dialog.get_by_text("Chances: cliente novo")).to_be_visible()
        dialog.get_by_text("Como funciona").click()
        no_scroll(page, f"roleta aberta {w}")
        page.screenshot(path=f"{SHOTS}/roleta-{w}.png")
        go.press("Enter")
        expect(dialog.get_by_text("Você ganhou")).to_be_visible(timeout=8000)
        label = sql(f"select prize->>'kind' || ' ' || (prize->>'value') from roulette_spins where phone = '{phone}'")
        shown = {"frete 0": "Entrega grátis", "pct 5": "5% off", "pct 10": "10% off", "valor 2500": "R$ 25 off"}[label]
        expect(dialog.locator(".cx-won strong")).to_have_text(shown)
        no_scroll(page, f"resultado {w}")
        page.screenshot(path=f"{SHOTS}/roleta-premio-{w}.png")
        page.keyboard.press("Escape")
        expect(dialog).to_be_hidden()
        ctx.close()

    ctx, page = visit(390, 844, "x", motion="reduce")
    page.get_by_role("button", name="Girar", exact=True).click()
    dialog = page.get_by_role("dialog", name="Roleta de prêmios")
    dialog.get_by_label("WhatsApp").fill("51900000510")
    dialog.get_by_role("button", name="Continuar").click()
    dialog.get_by_role("button", name="Girar a roleta").click()
    expect(dialog.get_by_text("Você ganhou")).to_be_visible(timeout=1500)
    ok(float(page.evaluate("getComputedStyle(document.querySelector('dialog[open] .cx-wheel-turn')).transitionDuration").rstrip("s")) < 0.05, "movimento reduzido: sem giro longo")
    dialog.get_by_role("button", name="Fechar").click()
    ctx.close()

    config(autoOpen=True)
    ctx, page = visit(390, 844, "x")
    expect(page.get_by_role("dialog", name="Roleta de prêmios")).to_be_visible(timeout=9000)
    page.get_by_role("button", name="Fechar").click()
    page.reload()
    page.wait_for_timeout(4500)
    ok(not page.locator("dialog[open]").count(), "abre sozinha uma vez por visita")
    ctx.close()
    ctx, page = visit(390, 844, "x", query="?utm_source=qrcode&utm_medium=mesa")
    page.wait_for_timeout(4500)
    ok(not page.locator(".cx-roulette").count() and not page.locator("dialog[open]").count(), "pelo QR da mesa a roleta não aparece")
    ctx.close()
    config()

    # checkout com cashback e prêmio
    p6 = "51900000606"
    give(p6, "pct", 10, minCents=3000)
    adjust(admin, p6, 500, "saldo para teste")
    for w, h in ((390, 844), (1366, 900)):
        ctx, page = visit(w, h, p6, query="/pagamento", init=f"""localStorage.setItem('fornum:cliente', JSON.stringify({json.dumps(client(p6))}));
            if (!sessionStorage.getItem('fornum:{STORE}')) sessionStorage.setItem('fornum:{STORE}', JSON.stringify({{lines: [{{key: 'c', name: 'Coca-Cola 600 ml', qty: 4, unitCents: 999, pick: {json.dumps(COKE)}}}], mode: 'retirada', address: null, placed: null}}));""")
        expect(page.get_by_text("Seu prêmio da roleta: 10% off")).to_be_visible()
        page.get_by_role("checkbox", name="Usar R$ 5,00 de cashback").check()
        expect(page.locator(".cx-totals .cx-total").last).to_have_text("R$ 30,97")
        no_scroll(page, f"checkout com cashback e prêmio {w}")
        page.screenshot(path=f"{SHOTS}/checkout-cashback-premio-{w}.png", full_page=True)
        if w == 1366:
            page.get_by_role("button", name="Fazer pedido, pagar na maquininha").click()
            page.wait_for_url("**/pedido/**")
            expect(page.get_by_text("Prêmio da roleta (10% off)")).to_be_visible()
            code = page.url.split("/pedido/")[1].split("#")[0]
            ok(row(code, "total_cents, prize_cents, cashback_cents") == "3097|399|500", "pedido pela tela grava prêmio e cashback")
            move(code, "finalizado")
        ctx.close()

    config(enabled=False)
    res = admin.new_page()
    res.goto(BASE + "/loja/configuracoes")
    expect(res.locator(".loy-results")).to_contain_text("Vendas com prêmio")
    res.locator(".loy-results").screenshot(path=f"{SHOTS}/resultados-roleta.png")
    res.close()
    browser.close()
print("tudo certo")
