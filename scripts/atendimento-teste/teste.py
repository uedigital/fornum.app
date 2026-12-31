"""Formas de atendimento: muda num navegador, vale no outro, e o servidor recusa o que está desligado. Rode por rodar.sh."""
import base64, json, os, secrets, subprocess, time, urllib.request
from playwright.sync_api import sync_playwright, expect

BASE, DB = "http://localhost:3500", os.environ["TESTE_DB"]
STORE = "hugos-pizza"
SHOTS = os.environ.get("TESTE_FOTOS", "/tmp/atendimento")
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


def client(phone):
    return {"firstName": "Cliente", "lastName": "Fictício", "phone": phone, "email": "cliente@exemplo.test"}


def pedido(kind):
    n = secrets.randbelow(9000) + 1000
    return {"loja": STORE, "metodo": "maquininha", "cliente": client("51900000201"), "pedido": {
        "code": f"F-{n}", "type": kind, "address": "Rua de Teste, 100" if kind == "delivery" else None,
        "distanceKm": 2 if kind == "delivery" else None, "etaMin": 30, "token": secrets.token_urlsafe(18),
        "lines": [{"name": "Coca", "qty": 6, "unitCents": 999, "pick": {"kind": "item", "productId": "b-coca"}}]}}


# aviso de cookies já respondido, para não cobrir a tela
COOKIES = f"""localStorage.setItem('fornum:cookies:{STORE}', JSON.stringify({{v: 'rejeitado', at: Date.now()}}));"""


def no_scroll(page, what, only=".table-wrap, main"):
    over = page.evaluate("""only => [document.documentElement, ...document.querySelectorAll('dialog[open], dialog[open] .modal-body, dialog[open] .sheet-body, ' + only)]
        .filter(e => e.scrollWidth > e.clientWidth + 1).map(e => e.tagName + '.' + e.className)""", only)
    ok(not over, f"sem rolagem horizontal: {what} {over or ''}")


BASE_CFG = {"delivery": True, "pickup": True, "enabled": False, "tables": 100, "serviceFeeOn": False, "serviceFeePct": 10}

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
    anon.add_init_script(COOKIES)
    admin.request.get(BASE + f"/api/horarios?loja={STORE}")  # cria as tabelas
    admin.request.get(BASE + "/loja/clientes")
    for r, n in who.items():
        sql(f"insert into store_members (store_slug, email, role, status, user_id) values ('{STORE}', '{r}@exemplo.test', '{r}', 'ativo', '00000000-0000-0000-0000-0000000000{n}')")
    sql(f"""insert into store_settings (store_slug, data) values ('{STORE}', '{{"demo": false}}') on conflict (store_slug) do update set data = store_settings.data || excluded.data""")

    save = lambda c, **k: c.request.put(BASE + "/api/configuracoes/atendimento", data={**BASE_CFG, **k}).status
    ok(save(anon) == 401 and save(manager) == 403 and save(kitchen) == 403, "só o Administrador grava")
    ok(all(c.request.get(BASE + "/api/pedidos/atendimento").json() == BASE_CFG for c in (admin, manager, kitchen)), "padrão: delivery e retirada ligados, mesas desligadas; os três níveis leem")
    ok(save(admin, delivery=False, pickup=False) == 400, "ao menos um entre delivery e retirada")
    ok(save(admin, tables=1000) == 400 and save(admin, serviceFeePct=50) == 400, "mesas e taxa dentro do limite")

    other = manager.new_page()
    other.goto(BASE + "/loja")
    menu_mesas = other.locator(".topbar").get_by_role("link", name="Mesas")
    expect(menu_mesas).to_have_count(0)

    page = admin.new_page()
    page.goto(BASE + "/loja/configuracoes")
    sw = lambda name: page.get_by_role("switch", name=name, exact=True)
    sw("Delivery").click()
    sw("Retirada na loja").click()
    expect(page.get_by_text("Deixe ao menos Delivery ou Retirada ligado.")).to_be_visible()
    expect(page.get_by_role("button", name="Salvar configurações")).to_be_disabled()
    sw("Retirada na loja").click()
    sw("Consumo local").click()
    page.get_by_label("Quantidade de mesas").fill("12")
    page.get_by_role("button", name="Salvar configurações").click()
    expect(page.get_by_text("Salvo.")).to_be_visible()
    expect(page.get_by_text("guardadas neste navegador")).to_have_count(0)
    no_scroll(page, "configurações")
    page.screenshot(path=f"{SHOTS}/configuracoes.png", full_page=True)

    other.evaluate("window.dispatchEvent(new Event('focus'))")
    expect(menu_mesas).to_have_count(1)
    ok(True, "a tela já aberta no outro navegador passa a mostrar Mesas")
    other.goto(BASE + "/loja/mesas")
    expect(other.get_by_text("0 de 12 ocupadas")).to_be_visible()
    ok(True, "o outro navegador abre as 12 mesas salvas")
    detail = sql("select detail from access_log where action = 'modo_alterado' and email = 'admin@exemplo.test' order by id desc limit 1")
    ok(detail == "atendimento: delivery desligado, consumo local ligado, mesas de 100 para 12", f"registro de acessos: {detail}")

    st, r = post("/api/pedidos", pedido("delivery"))
    ok(st == 409 and "não está fazendo entregas" in r["erro"], f"pedido de entrega recusado com Delivery desligado: {st} {r}")
    st, r = post("/api/pedidos", pedido("retirada"))
    ok(st == 200, f"retirada aceita: {st} {r}")
    r = admin.request.post(BASE + "/api/pedidos/balcao", data={**pedido("delivery"), "canal": "telefone", "cliente": {"nome": "Cliente Fictício", "telefone": "51900000201"}})
    ok(r.status == 409, "pedido de entrega lançado pela loja também é recusado")

    shop = anon.new_page()
    shop.set_viewport_size({"width": 390, "height": 800})
    shop.goto(BASE + f"/c/{STORE}")
    expect(shop.get_by_text("Só retirada na loja")).to_be_visible()
    expect(shop.get_by_role("button", name="Entrega", exact=True)).to_have_count(0)
    expect(shop.get_by_text("faz entrega?")).to_have_count(0)
    no_scroll(shop, "cardápio do cliente", "main")
    ok(True, "cardápio não oferece entrega")

    ok(save(admin, pickup=False) == 200, "só delivery")
    st, r = post("/api/pedidos", pedido("retirada"))
    ok(st == 409 and "retirada" in r["erro"], f"retirada recusada com Retirada desligada: {r}")
    shop.reload()
    expect(shop.get_by_text("Informe o endereço", exact=True)).to_be_visible()
    expect(shop.get_by_role("button", name="Retirar na loja")).to_have_count(0)
    ok(True, "cardápio não oferece retirada")
    browser.close()
print("\nTudo certo.")
