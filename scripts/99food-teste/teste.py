"""Teste de ponta a ponta da 99Food contra a API falsa. Rode por rodar.sh."""
import base64, hashlib, hmac, json, os, subprocess, time, urllib.error, urllib.request

from playwright.sync_api import sync_playwright

BASE, MOCK, DB = "http://localhost:3400", "http://127.0.0.1:3997", os.environ["TESTE_DB"]
STORE, SECRET = "hugos-pizza", os.environ["FOOD99_CLIENT_SECRET"].encode()
SHOTS = os.environ.get("TESTE_FOTOS", "/tmp/99food")
os.makedirs(SHOTS, exist_ok=True)
done = []


def ok(cond, what):
    if not cond:
        raise AssertionError(what)
    done.append(what)
    print("ok  ", what)


def sql(q):
    r = subprocess.run(["psql", DB, "-qtAX", "-v", "ON_ERROR_STOP=1", "-c", q], capture_output=True, text=True)
    if r.returncode:
        raise RuntimeError(r.stderr)
    return r.stdout.strip()


def wait(fn, what, secs=20):
    end = time.time() + secs
    while time.time() < end:
        v = fn()
        if v:
            return v
        time.sleep(0.2)
    raise AssertionError("não aconteceu: " + what)


def http(method, url, body=None, headers=None):
    data = body if isinstance(body, bytes) else json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(url, data, {"Content-Type": "application/json", **(headers or {})}, method=method)
    try:
        r = urllib.request.urlopen(req, timeout=30)
        raw, status = r.read().decode(), r.status
    except urllib.error.HTTPError as e:
        raw, status = e.read().decode(), e.code
    try:
        return status, json.loads(raw)
    except ValueError:
        return status, raw


def log(end=""):
    return [c for c in http("GET", MOCK + "/_log")[1] if c["path"].endswith(end)]


def money(v):
    return {"value": v, "currency": "BRL"}


def order_json(oid, display, kind="DELIVERY", by="MERCHANT", cash=False, extra="", name="Marina Teste"):
    total = 62.0 - 5 + (8 if kind == "DELIVERY" else 0) + 1.5
    o = {
        "id": "@ID@", "displayId": display, "type": kind, "sourceAppId": "99food", "createdAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "orderTiming": "INSTANT", "merchant": {"id": "5764607523034234881", "name": "Loja"},
        "items": [{"id": "i1", "index": 0, "name": "Calabresa", "unit": "UN", "quantity": 1, "unitPrice": money(62.0), "totalPrice": money(62.0), "specialInstructions": "sem cebola"}],
        "otherFees": [{"type": "SERVICE_FEE", "receivedBy": "MARKETPLACE", "price": money(1.5)}] + ([{"type": "DELIVERY_FEE", "receivedBy": by, "price": money(8)}] if kind == "DELIVERY" else []),
        "discounts": [{"amount": money(5), "target": "CART", "sponsorshipValues": [{"name": "MERCHANT", "amount": money(2)}, {"name": "MARKETPLACE", "amount": money(3)}]}],
        "total": {"itemsPrice": money(62.0), "otherFees": money(9.5), "discount": money(5), "orderAmount": money(total)},
        "payments": {"pending": total if cash else 0, "methods": [{"value": total, "currency": "BRL", "type": "PENDING" if cash else "PREPAID", "method": "CASH" if cash else "PIX", **({"changeFor": 100} if cash else {})}]},
        "customer": {"id": "c1", "name": name, "phone": {"number": "0800 000 0000"}},
        "extraInfo": extra,
    }
    if kind == "DELIVERY":
        o["delivery"] = {"deliveredBy": by, "pickupCode": "9999", "deliveryAddress": {"street": "Rua das Acácias", "number": "120", "district": "Centro", "city": "Porto Alegre", "complement": "apto 302"}}
    else:
        o["takeout"] = {"mode": "DEFAULT"}
    # id numérico de 64 bits sem aspas, como a 99Food manda
    http("POST", MOCK + "/_order", {"id": oid, "raw": json.dumps(o).replace('"@ID@"', oid)})


N = [0]


def event(oid, kind):
    N[0] += 1
    return {"eventId": f"ev-{N[0]}-{kind}", "eventType": kind, "orderId": oid, "orderURL": "x", "createdAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()), "sourceAppId": "99food"}


def push(e):
    http("POST", MOCK + "/_push", e)


def poll():
    return http("POST", BASE + "/api/99food/polling", {}, {"Authorization": "Bearer chave-do-cron"})


def webhook(e, secret=SECRET, encode="hex"):
    raw = json.dumps(e).encode()
    mac = hmac.new(secret, raw, hashlib.sha256)
    sig = mac.hexdigest() if encode == "hex" else base64.b64encode(mac.digest()).decode()
    return http("POST", BASE + "/api/99food/webhook", raw, {"X-App-Id": "app99", "X-App-MerchantId": STORE, "X-App-Signature": sig})


def field(code, col="status"):
    return sql(f"select {col} from orders where code = '{code}'")


def act(code, acao, **kw):
    return http("POST", f"{BASE}/api/pedidos/99food/{code}", {"loja": STORE, "acao": acao, **kw})


def config(body):
    return http("POST", BASE + "/api/configuracoes/99food", body)


def shots(page, name, selector=None):
    for w, h in ((1366, 900), (390, 844)):
        page.set_viewport_size({"width": w, "height": h})
        page.wait_for_timeout(600)
        over = page.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
        ok(over <= 0, f"sem rolagem horizontal em {name} {w}")
        (page.locator(selector).first if selector else page).screenshot(path=f"{SHOTS}/{name}-{w}.png")


# chave do cron gravada como o app grava (AES-256-GCM, sem Vault no banco local)
enc = subprocess.run(["node", "-e", """
const c=require('node:crypto');const k=c.createHash('sha256').update('chave-de-teste').digest();const iv=c.randomBytes(12);
const x=c.createCipheriv('aes-256-gcm',k,iv);const o=Buffer.concat([x.update('chave-do-cron'),x.final()]);
process.stdout.write(Buffer.concat([iv,x.getAuthTag(),o]).toString('base64'))"""], capture_output=True, text=True).stdout
ok(http("GET", BASE + "/api/pedidos?loja=" + STORE)[0] == 200, "banco criado")
sql(f"insert into store_secrets (name, value) values ('fornum:_sistema:cron_99food', '{enc}') on conflict (name) do update set value = excluded.value")
courier = sql(f"insert into couriers (store_slug, name, phone, token) values ('{STORE}', 'Beto', '51999990000', 'beto-teste-99') returning id")
courier = "m" + courier  # id público do motoboy

# vínculo
http("POST", MOCK + "/_set", {"linked": False})
ok(config({"acao": "vincular"})[0] == 409, "loja não autorizada na 99Food não vincula")
http("POST", MOCK + "/_set", {"linked": True})
s, b = config({"acao": "vincular"})
ok(s == 200 and b["vinculo"]["shopId"] == STORE and b["vinculo"]["readyMin"] is None, "loja vinculada, pronto automático desligado por padrão")
ok(log("/oauth/token")[-1]["body"] == {"grant_type": "client_credentials", "client_id": "app99_" + STORE}, "token por loja: AppID_AppShopId")

# 1. entrega da loja em dinheiro, chega por polling
A = "1152921504606846977"
order_json(A, "101", cash=True, extra="localizador: 12345678; precisa de talheres: sim")
push(event(A, "CREATED"))
ok(poll()[0] == 200, "polling com a chave interna")
ok(field("99-101") == "analise", "pedido novo por polling em Em análise")
ok(field("99-101", "external_id") == A, "id de 64 bits sem arredondar")
# 62 de itens - 2 de desconto da loja + 8 da entrega própria (taxa de serviço e desconto da 99 ficam fora)
ok(field("99-101", "total_cents") == "6800", "venda da loja: itens - desconto da loja + entrega própria")
ok(field("99-101", "payment_method") == "dinheiro" and field("99-101", "change_for_cents") == "10000", "dinheiro na entrega com troco")
ack = log("/acknowledgment")[-1]["body"]
ok(ack[0]["orderId"] == A and ack[0]["eventType"] == "CREATED" and ack[0]["id"], "ack com id, orderId e eventType")
push(dict(event(A, "CREATED"), eventId=ack[0]["id"]))
poll()
ok(sql("select count(*) from orders where origin = '99food'") == "1", "evento e pedido repetidos ignorados")
q = log("/events:polling")[-1]["query"]
ok("fromTime" in q and "CREATED" in q["eventType"] and len(q["eventType"]) == 11, "polling pede todos os tipos a partir de fromTime")

# 2. entrega da 99, chega por webhook
B = "1152921504606846978"
order_json(B, "102", by="MARKETPLACE", cash=True, name="privacy protection")
e = event(B, "CREATED")
ok(webhook(e, secret=b"errado")[0] == 401, "assinatura inválida recusada")
ok(sql("select count(*) from od_events where order_id = '%s'" % B) == "0", "nada gravado com assinatura inválida")
ok(webhook(e)[0] == 204, "webhook assinado (hex) aceito")
wait(lambda: field("99-102") == "analise", "pedido novo por webhook")
ok(webhook(e, encode="base64")[0] == 204, "webhook repetido (base64) aceito")
time.sleep(1)
ok(sql("select count(*) from orders where origin = '99food'") == "2", "webhook duplicado não cria pedido")
ok(field("99-102", "payment_method") == "99food" and field("99-102", "customer_name") == "Cliente 99Food", "entrega da 99: nada a cobrar e nome mascarado trocado")
ok(field("99-102", "external->>'pickupCode'") == "", "código de entrega da plataforma não aparece")
ok(field("99-102", "total_cents") == "6000", "entrega da 99 não soma a taxa na venda")

# 3. retirada
C = "1152921504606846979"
order_json(C, "103", kind="TAKEOUT", extra="código de retirada: 6795")
push(event(C, "CREATED"))
poll()
ok(field("99-103", "type") == "retirada" and field("99-103", "external->>'pickupCode'") == "6795", "retirada com código de retirada")

# telas com os pedidos no quadro
with sync_playwright() as p:
    browser = p.chromium.launch()
    page = browser.new_page()
    page.goto(BASE + "/loja/integracoes", wait_until="networkidle")
    card = page.locator(".int-card", has=page.get_by_role("heading", name="99Food"))
    card.wait_for()
    shots(page, "integracoes-99food", ".int-card:has(h3:text-is('99Food'))")
    page.set_viewport_size({"width": 1366, "height": 900})
    page.goto(BASE + "/loja/pedidos", wait_until="networkidle")
    page.locator("button.order", has_text="99-101").first.click()
    shots(page, "quadro-99food")
    page.set_viewport_size({"width": 1366, "height": 900})
    page.get_by_role("tab", name="Pedido 99-101").click()
    page.get_by_text("Localizador 12345678").first.wait_for()
    ok(page.get_by_text("Taxa de serviço", exact=True).count() > 0, "detalhe com localizador, talheres e taxa de serviço")
    page.screenshot(path=f"{SHOTS}/pedido-99food-1366.png")

    # fluxo da entrega da loja
    ok(act("99-101", "pronto")[0] == 409, "não marca pronto antes de aceitar")
    ok(act("99-101", "aceitar")[0] == 200 and field("99-101") == "preparo", "aceitar confirma e vai para Em preparo")
    c = log(f"/{A}/confirm")[-1]
    ok(c["body"]["orderExternalCode"] == "99-101" and c["body"]["createdAt"] and c["auth"] == "Bearer ", "confirm com createdAt e código do Fornum")
    ok(act("99-101", "pronto")[0] == 200 and field("99-101") == "pronto" and log(f"/{A}/readyForPickup"), "pronto avisa readyForPickup")
    # sem motoboy: a 99Food é avisada do mesmo jeito; volta o pedido para testar com motoboy
    ok(act("99-101", "despachar", motoboy="m999")[0] == 400 and field("99-101") == "pronto", "motoboy desconhecido é recusado")
    r = act("99-101", "despachar")
    ok(r[0] == 200 and field("99-101") == "entrega" and log(f"/{A}/dispatch") and not field("99-101", "courier_id"), "despacho sem motoboy")
    sql("update orders set status = 'pronto' where code = '99-101'")
    r = act("99-101", "despachar", motoboy=courier)
    ok(r[0] == 200 and field("99-101") == "entrega" and log(f"/{A}/dispatch"), "despacho com motoboy")

    # motoboy: código de entrega conferido na 99Food
    finish = lambda **kw: http("POST", BASE + "/api/motoboy/entrega", {"token": "beto-teste-99", "pedido": "99-101", **kw})
    ok(finish(code="000000")[0] == 409 and field("99-101") == "entrega", "código errado não finaliza")
    m = browser.new_page(viewport={"width": 390, "height": 844})
    m.goto(BASE + "/m/beto-teste-99", wait_until="networkidle")
    over = m.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
    ok(over <= 0, "app do motoboy sem rolagem horizontal")
    m.screenshot(path=f"{SHOTS}/motoboy-99food-390.png", full_page=True)
    ok(finish(code="123456")[0] == 200 and field("99-101") == "finalizado", "código certo finaliza")
    ok(field("99-101", "delivery_proof") == "código 99Food" and log(f"/{A}/delivered"), "avisa delivered e registra a prova")

    # entrega da 99: conclusão vem da plataforma
    act("99-102", "aceitar")
    act("99-102", "pronto")
    ok(act("99-102", "despachar", motoboy=courier)[0] == 409, "entrega da 99 não despacha motoboy da loja")
    webhook(event(B, "DISPATCHED"))
    wait(lambda: field("99-102") == "entrega", "saída vinda da 99Food")
    ok(act("99-102", "entregue")[0] == 409, "loja não conclui entrega da 99")
    push(event(B, "CONCLUDED"))
    poll()
    ok(field("99-102") == "finalizado" and field("99-102", "external->>'concluded'") == "true", "conclusão vinda da 99Food")
    push(event(B, "CONFIRMED"))
    poll()
    ok(field("99-102") == "finalizado", "evento atrasado não volta o status")

    # retirada
    act("99-103", "aceitar")
    act("99-103", "pronto")
    ok(act("99-103", "entregue")[0] == 200 and field("99-103") == "finalizado" and log(f"/{C}/pickedUp"), "retirada usa pickedUp")

    # cancelamento pela loja: confirma antes e só cancela quando o evento chega
    D = "1152921504606846980"
    order_json(D, "104", by="MARKETPLACE")
    push(event(D, "CREATED"))
    poll()
    s, b = act("99-104", "motivos")
    ok(s == 200 and len(b["motivos"]) == 11, "11 motivos de cancelamento")
    ok(act("99-104", "cancelar", cancelamento="UNAVAILABLE_ITEM")[0] == 200, "pede o cancelamento")
    r = log(f"/{D}/requestCancellation")[-1]["body"]
    ok(log(f"/{D}/confirm") and r == {"code": "UNAVAILABLE_ITEM", "reason": "Item em falta", "mode": "MANUAL"}, "confirm antes do requestCancellation")
    ok(field("99-104") == "preparo", "só cancela quando a 99Food confirmar")
    push(event(D, "CANCELLED"))
    poll()
    ok(field("99-104") == "cancelado" and field("99-104", "external->>'cancelReason'") == "Item em falta", "cancelado com o motivo")

    # cancelamento do lado da 99Food
    E = "1152921504606846981"
    order_json(E, "105", cash=True)
    push(event(E, "CREATED"))
    push(event(E, "CANCELLED"))
    poll()
    ok(field("99-105") == "cancelado", "cancelamento vindo da 99Food")
    F = "1152921504606846982"
    order_json(F, "106")
    push(event(F, "CREATED"))
    poll()
    act("99-106", "aceitar")
    push(event(F, "ORDER_CANCELLATION_REQUEST"))
    poll()
    ok(field("99-106", "external->>'cancelRequest'") == "true", "pedido de cancelamento da 99 aparece")
    page.goto(BASE + "/loja/pedidos", wait_until="networkidle")
    page.locator("button.order", has_text="99-106").first.click()
    page.get_by_role("tab", name="Pedido 99-106").click()
    page.get_by_role("button", name="Recusar o cancelamento").first.click()
    wait(lambda: field("99-106", "external->>'cancelRequest'") == "false", "recusa do cancelamento")
    ok(log(f"/{F}/denyCancellation")[-1]["body"]["code"] == "DISH_ALREADY_DONE", "denyCancellation enviado")

    # aceite automático e pronto automático (só quando a loja liga)
    ok(config({"acao": "aceite", "aceite": True})[0] == 200, "aceite automático ligado")
    ok(config({"acao": "pronto", "minutos": 3})[0] == 200, "pronto automático ligado")
    G = "1152921504606846983"
    order_json(G, "107")
    push(event(G, "CREATED"))
    poll()
    ok(field("99-107") == "preparo", "aceite automático confirma")
    sql("update orders set status_log = jsonb_build_array(jsonb_build_object('status','preparo','at', now() - interval '4 minutes')) where code = '99-107'")
    poll()
    ok(field("99-107") == "pronto" and log(f"/{G}/readyForPickup"), "pronto automático")
    ok(config({"acao": "pronto", "minutos": ""})[1]["vinculo"]["readyMin"] is None, "vazio desliga o pronto automático")
    ok(config({"acao": "desvincular"})[0] == 200 and sql("select count(*) from od_stores") == "0", "desvincula")
    browser.close()

print(f"\n{len(done)} verificações ok. Fotos em {SHOTS}")
