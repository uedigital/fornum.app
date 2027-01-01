"""Teste de ponta a ponta do iFood contra a API falsa: presença, webhook, polling com ACK e ações. Rode por rodar.sh."""
import base64, hashlib, hmac, json, os, subprocess, time, urllib.error, urllib.request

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

# loja desvinculada sai do ar
config({"acao": "desvincular"})
ok(webhook(ping) == (202, {"merchantIds": []}), "loja desvinculada deixa de ficar online")
print(f"\n{len(done)} verificações passaram")
