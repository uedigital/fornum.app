"""Teste de ponta a ponta do iFood contra a API falsa: presença, webhook, polling com ACK e ações. Rode por rodar.sh."""
import base64, hashlib, hmac, json, os, subprocess, time, urllib.error, urllib.request

from playwright.sync_api import sync_playwright

BASE, MOCK, DB = "http://localhost:3500", "http://127.0.0.1:3996", os.environ["TESTE_DB"]
STORE, MERCHANT, SECRET = "hugos-pizza", "loja-hugos-0001", os.environ["IFOOD_CLIENT_SECRET"].encode()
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


def log(end):
    return [c for c in http("GET", MOCK + "/_log")[1] if c["path"].endswith(end)]


def webhook(body, secret=SECRET, encode="hex"):
    raw = json.dumps(body).encode()
    mac = hmac.new(secret, raw, hashlib.sha256)
    return http("POST", BASE + "/api/ifood/webhook", raw, {"X-IFood-Signature": mac.hexdigest() if encode == "hex" else base64.b64encode(mac.digest()).decode()})


N = [0]


def event(oid, code, full, **kw):
    N[0] += 1
    return {"id": f"ev-{N[0]}-{code}", "code": code, "fullCode": full, "orderId": oid, "merchantId": MERCHANT, "createdAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()), **kw}


def order(oid, display):
    http("POST", MOCK + "/_order", {
        "id": oid, "displayId": display, "orderType": "DELIVERY", "orderTiming": "IMMEDIATE", "createdAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "customer": {"name": "Marina Teste", "phone": {"number": "0800 123 4567", "localizer": "12345678"}},
        "delivery": {"deliveredBy": "MERCHANT", "pickupCode": "4321", "deliveryAddress": {"streetName": "Rua das Acácias", "streetNumber": "120", "neighborhood": "Centro"}},
        "items": [{"id": "1", "name": "Calabresa", "quantity": 1, "unitPrice": 62, "totalPrice": 62, "observations": "sem cebola"}],
        "total": {"subTotal": 62, "deliveryFee": 8, "benefits": 0, "additionalFees": 0, "orderAmount": 70},
        "payments": {"prepaid": 0, "pending": 70, "methods": [{"method": "CASH", "type": "OFFLINE", "value": 70, "cash": {"changeFor": 100}}]},
    })


def field(code, col="status"):
    return sql(f"select {col} from orders where code = '{code}'")


def act(code, acao, **kw):
    return http("POST", f"{BASE}/api/pedidos/ifood/{code}", {"loja": STORE, "acao": acao, **kw})


def config(body):
    return http("POST", BASE + "/api/configuracoes/ifood", body)


def poll():
    return http("POST", BASE + "/api/ifood/polling", {}, {"Authorization": "Bearer chave-do-cron"})


enc = subprocess.run(["node", "-e", """
const c=require('node:crypto');const k=c.createHash('sha256').update('chave-de-teste').digest();const iv=c.randomBytes(12);
const x=c.createCipheriv('aes-256-gcm',k,iv);const o=Buffer.concat([x.update('chave-do-cron'),x.final()]);
process.stdout.write(Buffer.concat([iv,x.getAuthTag(),o]).toString('base64'))"""], capture_output=True, text=True).stdout
ok(http("GET", BASE + "/api/pedidos?loja=" + STORE)[0] == 200, "banco criado")
sql(f"insert into store_secrets (name, value) values ('fornum:_sistema:cron_ifood', '{enc}') on conflict (name) do update set value = excluded.value")
courier = "m" + sql(f"insert into couriers (store_slug, name, phone, token) values ('{STORE}', 'Beto', '51999990000', 'beto-teste-if') returning id")

# presença
ping = {"id": "ka-1", "code": "KEEPALIVE", "fullCode": "KEEPALIVE", "merchantIds": [MERCHANT, "outra-loja"]}
ok(webhook(ping) == (202, {"merchantIds": []}), "sem loja vinculada, nenhuma fica online")
ok(config({"acao": "vincular", "merchantId": "loja-sem-acesso"})[0] == 409, "loja sem acesso não vincula")
s, b = config({"acao": "vincular", "merchantId": "loja-teste-0002"})
ok(s == 409 and "Fornum de teste" in b["erro"], "loja de teste do iFood não entra no Fornum da loja de verdade")
ok(config({"acao": "vincular", "merchantId": MERCHANT})[0] == 200, "loja vinculada")
ok(webhook(ping) == (202, {"merchantIds": [MERCHANT]}), "presença responde só a loja vinculada")
ok(webhook({"code": "KEEPALIVE"}) == (202, {"merchantIds": [MERCHANT]}), "presença sem lista responde as vinculadas")
ok(webhook({"code": "KEEPALIVE", "merchantIds": ["outra-loja"]}) == (202, {"merchantIds": []}), "loja de fora não fica online")
ok(sql("select count(*) from ifood_events") == "0", "presença não vira evento")

# assinatura
e = event("ped-1", "PLC", "PLACED")
ok(webhook(e, b"errado")[0] == 401 and webhook(ping, b"errado")[0] == 401, "assinatura errada recusada")
ok(http("POST", BASE + "/api/ifood/webhook", b"{}")[0] == 401, "sem assinatura recusada")

# pedido pelo webhook, repetido no webhook e no polling
order("ped-1", "1001")
t = time.time()
s, b = webhook(e)
ok(s == 202 and b == "" and time.time() - t < 5, "pedido novo: 202 em menos de 5 s")
wait(lambda: field("IF-1001") == "analise", "pedido no quadro")
ok(field("IF-1001", "total_cents || '/' || payment_method || '/' || change_for_cents") == "7000/dinheiro/10000", "valor, pagamento e troco")
ok(webhook(e, encode="base64")[0] == 202, "assinatura em base64 aceita")
http("POST", MOCK + "/_push", e)
s, b = poll()
ok(s == 200 and b["received"] == 1 and b["acked"] == 1, "o polling confirma (ACK) o evento que já veio pelo webhook")
ok(json.loads(log("/acknowledgment")[-1]["body"]) == [{"id": e["id"]}], "ACK com o id do evento")
ok(sql("select count(*) from orders where origin = 'ifood'") == "1", "evento repetido não duplica o pedido")

# fluxo completo
ok(act("IF-1001", "aceitar")[0] == 200 and len(log("/ped-1/confirm")) == 1, "aceite enviado ao iFood")
ok(field("IF-1001") == "analise", "o estado só muda com o evento")
webhook(event("ped-1", "CFM", "CONFIRMED"))
wait(lambda: field("IF-1001") == "preparo", "em preparo")
ok(act("IF-1001", "pronto")[0] == 200 and len(log("/ped-1/readyToPickup")) == 1, "pronto enviado")
webhook(event("ped-1", "RTP", "READY_TO_PICKUP"))
wait(lambda: field("IF-1001") == "pronto", "pronto")
ok(act("IF-1001", "despachar", motoboy=courier)[0] == 200 and len(log("/ped-1/dispatch")) == 1, "saída enviada")
webhook(event("ped-1", "DSP", "DISPATCHED"))
wait(lambda: field("IF-1001") == "entrega", "em entrega")
webhook(event("ped-1", "CON", "CONCLUDED"))
wait(lambda: field("IF-1001") == "finalizado", "finalizado")
ok(True, "pedido percorre aceite, pronto, saída e conclusão")

# código de entrega do cliente, conferido no iFood pelo link do motoboy
order("ped-1b", "1011")
webhook([event("ped-1b", "PLC", "PLACED"), event("ped-1b", "CFM", "CONFIRMED"), event("ped-1b", "RTP", "READY_TO_PICKUP")])
wait(lambda: field("IF-1011") == "pronto", "pronto para o teste do código")
act("IF-1011", "despachar", motoboy=courier)
webhook(event("ped-1b", "DSP", "DISPATCHED"))
wait(lambda: field("IF-1011") == "entrega", "em entrega para o teste do código")
deliver = lambda c: http("POST", BASE + "/api/motoboy/entrega", {"token": "beto-teste-if", "pedido": "IF-1011", "code": c})
ok(deliver("0000")[0] == 409 and field("IF-1011") == "entrega", "código errado não finaliza")
ok(deliver("4321")[0] == 200 and field("IF-1011") == "finalizado", "código certo finaliza")
ok(json.loads(log("/ped-1b/verifyDeliveryCode")[-1]["body"]) == {"code": "4321"}, "código enviado ao iFood")

# cancelamento, com o evento chegando antes do pedido
order("ped-2", "1002")
webhook([event("ped-2", "CFM", "CONFIRMED"), event("ped-2", "PLC", "PLACED")])
wait(lambda: field("IF-1002") == "preparo", "evento fora de ordem aplicado")
s, b = act("IF-1002", "motivos")
ok(s == 200 and b["motivos"] == [{"code": "501", "description": "PROBLEMAS DE SISTEMA"}], "motivos vêm do iFood")
ok(act("IF-1002", "cancelar", cancelamento="501")[0] == 200, "cancelamento pedido")
ok(json.loads(log("/ped-2/requestCancellation")[-1]["body"])["cancellationCode"] == "501", "código do motivo enviado")
webhook(event("ped-2", "CAN", "CANCELLED"))
wait(lambda: field("IF-1002") == "cancelado", "cancelado")
ok(True, "cancelamento só vale com o evento")

# negociação
SHOTS = os.environ.get("TESTE_FOTOS", "/tmp/ifood")
os.makedirs(SHOTS, exist_ok=True)


def later(minutes):
    return time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(time.time() + minutes * 60))


def dispute(did, oid, action="CANCELLATION", kind="PREPARATION_TIME", timeout="ACCEPT_CANCELLATION", alternatives=None, minutes=10, **extra):
    webhook(event(oid, "HSD", "HANDSHAKE_DISPUTE", metadata={"disputeId": did, "action": action, "handshakeType": kind, "handshakeGroup": "CUSTOMER_ORDER_SUPPORT", "timeoutAction": timeout, "message": "Quero cancelar", "expiresAt": later(minutes), "createdAt": later(0), "alternatives": alternatives or [], "metadata": extra}))


def settle(did, oid, status):
    webhook(event(oid, "HSS", "HANDSHAKE_SETTLEMENT", metadata={"disputeId": did, "status": status}))


def pending():
    return {d["id"]: d for d in http("GET", BASE + "/api/pedidos?loja=" + STORE)[1]["negociacoes"]}


def answer(did, **kw):
    return http("POST", BASE + "/api/pedidos/ifood/disputas", {"loja": STORE, "id": did, **kw})


def sent(did, path):
    return [json.loads(c["body"]) if c["body"] else None for c in log(f"/disputes/{did}/{path}")]


notice = lambda code: field(code, "external->>'notice'") or ""
MONEY = lambda v: {"value": v, "currency": "BRL"}
order("ped-3", "1003")
webhook(event("ped-3", "PLC", "PLACED"))
wait(lambda: field("IF-1003") == "analise", "pedido 3")

dispute("disp-1", "ped-3", acceptCancellationReasons=["HIGH_STORE_DEMAND", "OTHER_REASONS"])
d = wait(lambda: pending().get("disp-1"), "negociação no quadro")
ok(d["code"] == "IF-1003" and d["canReject"] and d["acceptReasons"][0] == "HIGH_STORE_DEMAND", "negociação chega com prazo e motivos")
ok(answer("disp-1", resposta="aceitar")[0] == 400 and not sent("disp-1", "accept"), "aceitar sem o motivo exigido não vai ao iFood")
ok(http("POST", BASE + "/api/pedidos/ifood/disputas", {"loja": STORE, "id": "disp-1", "resposta": "aceitar", "motivo": "OTHER_REASONS"}, {"x-fornum-role": "cozinha"})[0] == 403, "a Cozinha não responde")
ok(answer("disp-1", resposta="aceitar", motivo="OTHER_REASONS")[0] == 200 and sent("disp-1", "accept") == [{"reason": "OTHER_REASONS"}], "aceite com motivo")
ok("disp-1" not in pending() and answer("disp-1", resposta="recusar", motivo="x")[0] == 409, "só responde uma vez")
ok(field("IF-1003") == "analise", "o pedido só cancela quando o evento chega")
settle("disp-1", "ped-3", "ACCEPTED")
wait(lambda: "aceito" in notice("IF-1003"), "recado do aceite")

dispute("disp-2", "ped-3")
wait(lambda: pending().get("disp-2"), "negociação 2")
ok(answer("disp-2", resposta="recusar", motivo=" ")[0] == 400 and answer("disp-2", resposta="recusar", motivo="a" * 251)[0] == 400, "recusa exige motivo de até 250 caracteres")
ok(answer("disp-2", resposta="recusar", motivo="A pizza já está no forno")[0] == 200 and sent("disp-2", "reject") == [{"reason": "A pizza já está no forno"}], "recusa com motivo")

dispute("disp-3", "ped-3", kind="DELAY", action="PROPOSED_ADDITIONAL_TIME", alternatives=[{"id": "alt-t", "type": "ADDTIONAL_TIME", "metadata": {"allowedsAdditionalTimeInMinutes": [10, 20], "allowedsAdditionalTimeReasons": ["LACK_OF_DRIVERS"]}}])
d = wait(lambda: pending().get("disp-3"), "negociação 3")
ok(not d["canReject"] and answer("disp-3", resposta="recusar", motivo="não")[0] == 400, "atraso não pode ser recusado")
ok(answer("disp-3", resposta="propor", oferta="alt-t", minutos=15, motivo="LACK_OF_DRIVERS")[0] == 400, "tempo fora da lista recusado")
ok(answer("disp-3", resposta="propor", oferta="alt-t", minutos=20, motivo="LACK_OF_DRIVERS")[0] == 200 and sent("disp-3", "alternatives/alt-t") == [{"type": "ADDITIONAL_TIME", "metadata": {"additionalTimeInMinutes": 20, "additionalTimeReason": "LACK_OF_DRIVERS"}}], "proposta de mais tempo")

dispute("disp-queda", "ped-3")
wait(lambda: pending().get("disp-queda"), "negociação com falha")
ok(answer("disp-queda", resposta="aceitar")[0] == 502 and "disp-queda" in pending(), "falha do iFood deixa responder de novo")
dispute("disp-vencida", "ped-3", minutes=-1)
wait(lambda: sql("select 1 from ifood_disputes where id = 'disp-vencida'"), "negociação vencida gravada")
ok("disp-vencida" not in pending() and answer("disp-vencida", resposta="aceitar")[0] == 409, "negociação vencida sai da tela")
sql("delete from ifood_disputes where id = 'disp-queda'")

# reembolso de pedido já entregue, pela tela
dispute("disp-4", "ped-1", action="PROPOSED_AMOUNT_REFUND", kind="AFTER_DELIVERY_PARTIALLY", timeout="VOID", alternatives=[{"id": "alt-r", "type": "REFUND", "metadata": {"maxAmount": MONEY("2000")}}],
        items=[{"id": "1", "externalCode": "x", "index": 1, "quantity": 1, "amount": MONEY("2000"), "reason": "Veio fria"}],
        evidences=[{"url": MOCK + "/evidencia/1", "contentType": "image/png"}, {"url": "https://exemplo.com/foto.png", "contentType": "image/png"}])
d = wait(lambda: pending().get("disp-4"), "reembolso")
ok(d["code"] == "IF-1001" and d["offers"] == [{"id": "alt-r", "type": "REFUND", "maxCents": 2000}] and d["photos"] == 2, "reembolso de pedido finalizado aparece no quadro")
photo = lambda n: http_raw(f"{BASE}/api/pedidos/ifood/disputas?loja={STORE}&id=disp-4&n={n}")


def http_raw(url):
    try:
        r = urllib.request.urlopen(url, timeout=20)
        return r.status, r.headers.get("Content-Type")
    except urllib.error.HTTPError as e:
        return e.code, None


ok(photo(0) == (200, "image/png") and photo(1)[0] == 404, "foto do iFood abre; endereço de fora não recebe o token")
ok(answer("disp-4", resposta="propor", oferta="alt-r", valorCents=2001)[0] == 400, "reembolso acima do máximo recusado")
with sync_playwright() as p:
    page = p.chromium.launch(executable_path=os.environ.get("TESTE_CHROME")).new_page(viewport={"width": 1366, "height": 900})
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(BASE + "/loja/pedidos")
    page.get_by_role("button", name="Responder", exact=True).click(timeout=20000)
    page.get_by_text("Propor reembolso").click()
    send = page.get_by_role("button", name="Enviar resposta")
    page.get_by_placeholder("0,00").fill("20,01")
    ok(send.is_disabled(), "a tela não deixa passar do máximo")
    page.get_by_placeholder("0,00").fill("12.50")
    for w, h in ((1366, 900), (390, 844)):
        page.set_viewport_size({"width": w, "height": h})
        page.wait_for_timeout(300)
        ok(page.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth") <= 0, f"sem rolagem horizontal em {w}")
        page.screenshot(path=f"{SHOTS}/negociacao-{w}.png")
    send.click()
    page.get_by_role("button", name="Responder", exact=True).wait_for(state="detached", timeout=15000)
    ok(sent("disp-4", "alternatives/alt-r") == [{"type": "REFUND", "metadata": {"amount": MONEY("1250")}}], "reembolso de R$ 12,50 enviado pela tela")
    ok(not errors, "sem erro na tela")
settle("disp-4", "ped-1", "ALTERNATIVE_REPLIED")
wait(lambda: "Aguardando" in notice("IF-1001"), "proposta aguardando")
settle("disp-4", "ped-1", "ACCEPTED")
wait(lambda: "O cliente aceitou a proposta" in notice("IF-1001"), "proposta aceita")
ok(True, "o pedido mostra a resposta do cliente")

# loja desvinculada sai do ar
config({"acao": "desvincular"})
ok(webhook(ping) == (202, {"merchantIds": []}), "loja desvinculada deixa de ficar online")
print(f"\n{len(done)} verificações passaram")
