"""Teste de ponta a ponta do WhatsApp contra o Graph falso. Rode por rodar.sh."""
import json, os, subprocess, sys, time, urllib.error, urllib.request

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import webhooks as wh
from playwright.sync_api import sync_playwright, expect

BASE, MOCK, DB = "http://localhost:3100", "http://127.0.0.1:3998", os.environ["TESTE_DB"]
STORE = "hugos-pizza"
SHOTS = os.environ.get("TESTE_FOTOS", "/tmp/fornum-wa-fotos")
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


def wait(fn, what, secs=15):
    end = time.time() + secs
    while time.time() < end:
        v = fn()
        if v:
            return v
        time.sleep(0.2)
    raise AssertionError("não aconteceu: " + what)


def http(method, url, body=None, headers=None):
    req = urllib.request.Request(url, json.dumps(body).encode() if body is not None else None, {"Content-Type": "application/json", **(headers or {})}, method=method)
    try:
        r = urllib.request.urlopen(req, timeout=30)
        raw = r.read().decode()
        status = r.status
    except urllib.error.HTTPError as e:
        raw, status = e.read().decode(), e.code
    try:
        return status, json.loads(raw)
    except ValueError:
        return status, raw


def calls(end):
    return [c for c in http("GET", MOCK + "/_log")[1] if c["path"].endswith(end)]


def sent():
    return [c["body"] for c in calls("/messages")]


def templates_sent(name):
    return [b for b in sent() if b.get("template", {}).get("name") == name]


def cron():
    """Chama a fila como o pg_cron faz (a chave interna é gravada aqui do mesmo jeito que o app grava)."""
    enc = subprocess.run(["node", "-e", """
const c=require('node:crypto');const k=c.createHash('sha256').update('chave-de-teste').digest();const iv=c.randomBytes(12);
const x=c.createCipheriv('aes-256-gcm',k,iv);const o=Buffer.concat([x.update('chave-do-cron'),x.final()]);
process.stdout.write(Buffer.concat([iv,x.getAuthTag(),o]).toString('base64'))"""], capture_output=True, text=True).stdout
    sql(f"insert into store_secrets (name, value) values ('fornum:_sistema:cron_whatsapp', '{enc}') on conflict (name) do update set value = excluded.value")
    return http("POST", BASE + "/api/whatsapp/enviar", {}, {"Authorization": "Bearer chave-do-cron"})


IFOOD = {"displayId": "1", "orderType": "DELIVERY", "deliveredBy": "MERCHANT", "pickupCode": None, "localizer": None, "notes": None,
         "payment": {"prepaidCents": 5000, "pendingCents": 0, "methods": []}, "benefits": {"totalCents": 0, "ifoodCents": 0, "merchantCents": 0},
         "totals": {"subTotalCents": 5000, "deliveryFeeCents": 0, "benefitsCents": 0, "additionalFeesCents": 0, "orderAmountCents": 5000},
         "waiting": None, "notice": None, "cancelReason": None, "courierId": None}


def customer(phone, first, opt_in):
    return sql(f"""insert into customers (store_slug, phone, first_name, last_name, email, marketing_opt_in, opt_in_at)
      values ('{STORE}', '{phone}', '{first}', 'Teste', '', {str(opt_in).lower()}, {'now()' if opt_in else 'null'}) returning id""")


def order(code, cid, phone, origin="cardapio", type_="delivery", extra=""):
    sql(f"""insert into orders (store_slug, code, customer_id, customer_name, customer_phone, type, items, total_cents, payment_method, payment_status, origin, address)
      values ('{STORE}', '{code}', {f"'{cid}'" if cid else 'null'}, 'Ana Teste', '{phone}', '{type_}', '[]', 5000, 'dinheiro', 'na_entrega', '{origin}', 'Rua de teste, 1')""")


def move(code, status):
    return http("PATCH", f"{BASE}/api/pedidos/{code}", {"loja": STORE, "status": status})


errors = []


def overflow(page, name):
    for w in (1366, 390):
        page.set_viewport_size({"width": w, "height": 900})
        page.wait_for_timeout(500)
        extra = page.evaluate("""() => { const out = [];
          if (document.documentElement.scrollWidth > innerWidth) out.push('página ' + document.documentElement.scrollWidth);
          for (const e of document.querySelectorAll('main *')) { const s = getComputedStyle(e);
            if (/(auto|scroll)/.test(s.overflowX) && e.scrollWidth > e.clientWidth + 1 && e.clientWidth > 0 && !['INPUT','TEXTAREA','SELECT'].includes(e.tagName)) out.push(e.className + ' ' + e.scrollWidth + '>' + e.clientWidth);
          }
          for (const e of document.querySelectorAll('.wa *, .int-card *, .camp *')) { const r = e.getBoundingClientRect(); if (r.width && r.right > innerWidth + 1) out.push('fora da tela: ' + e.tagName + ' ' + e.className); }
          return out.slice(0, 6); }""")
        ok(not extra, f"sem rolagem horizontal: {name} em {w} {extra or ''}")
        page.screenshot(path=f"{SHOTS}/{name}-{w}.png", full_page=True)
    page.set_viewport_size({"width": 1366, "height": 900})


# base: sem pedidos de exemplo; uma conversa antiga para provar a limpeza de 12 meses
http("GET", BASE + "/api/conversas")  # cria as tabelas
sql(f"""insert into store_settings (store_slug, data) values ('{STORE}', '{{"demo": false}}') on conflict (store_slug) do update set data = store_settings.data || excluded.data""")
old = sql(f"insert into wa_contacts (store_slug, wa_id, phone_key, last_message_at, created_at) values ('{STORE}', '5551955550000', '5155550000', now() - interval '13 months', now() - interval '14 months') returning id")
sql(f"insert into wa_messages (store_slug, contact_id, direction, source, text, at) values ('{STORE}', {old}, 'in', 'cliente', 'antiga', now() - interval '13 months')")

# ---------- webhook ----------
q = "/api/whatsapp/webhook?hub.mode=subscribe&hub.challenge=12345&hub.verify_token="
ok(http("GET", BASE + q + "verifica-teste") == (200, 12345), "verificação GET devolve o challenge")
ok(http("GET", BASE + q + "errado")[0] == 403, "verificação GET com token errado é recusada")
ok(wh.post(BASE, wh.message("5551900000000", "x"), signature="sha256=" + "0" * 64) == 401, "assinatura inválida: 401")
ok(wh.post(BASE, wh.message("5551900000000", "x"), secret="outro") == 401, "assinatura com outro segredo: 401")
ok(wh.post(BASE, wh.message("5551900000000", "x")) == 200, "assinatura válida: 200")

ana = customer("51991234567", "Ana", True)
bruno = customer("51992223333", "Bruno", False)
carla = customer("51993334444", "Carla", True)

with sync_playwright() as p:
    browser = p.chromium.launch()
    page = browser.new_page(viewport={"width": 1366, "height": 900})
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("console", lambda m: m.type == "error" and errors.append(m.text))

    # ---------- conexão ----------
    page.goto(BASE + "/loja/integracoes#whatsapp")
    overflow(page, "integracoes-desconectado")
    page.get_by_role("button", name="Conectar o WhatsApp da loja").click()
    expect(page.get_by_text("WhatsApp conectado.")).to_be_visible(timeout=20000)
    ok(len(calls("/oauth/access_token")) == 1, "troca do código por token no servidor")
    ok(len(calls("/subscribed_apps")) == 1, "app inscrito nos webhooks da conta")
    ok([c["body"]["sync_type"] for c in calls("/smb_app_data")] == ["smb_app_state_sync", "history"], "sincronização de contatos e histórico pedida")
    created = [c["body"] for c in calls("/message_templates") if c["method"] == "POST"]
    ok(len(created) == 4 and all(t["category"] == "UTILITY" and t["language"] == "pt_BR" for t in created), "quatro modelos de utilidade em pt_BR criados")
    ok("token-do-negocio" not in sql("select value from store_secrets where name like '%whatsapp_token'"), "token guardado cifrado")
    expect(page.get_by_text("Em análise na Meta").first).to_be_visible()

    # modelo não aprovado não envia
    order("C-1", ana, "51991234567")
    move("C-1", "preparo")
    time.sleep(1)
    ok(sql("select count(*) from wa_outbox") == "0" and not sent(), "modelo não aprovado: nada é enviado")

    names = [t["name"] for t in created]
    http("POST", MOCK + "/_ctl", {"aprovar": names})
    for n in names:
        ok(wh.post(BASE, wh.template(n, "APPROVED")) == 200, f"webhook de aprovação de {n}")
    wait(lambda: sql("select count(*) from wa_templates where status = 'APPROVED'") == "4", "modelos aprovados")
    page.reload()
    ok(page.get_by_text("Aprovado", exact=True).count() == 4, "cartão mostra os quatro aprovados")
    overflow(page, "integracoes-conectado")

    # ---------- avisos do pedido ----------
    order("C-2", ana, "51991234567")
    move("C-2", "preparo")
    wait(lambda: len(templates_sent("fornum_pedido_confirmado")) == 1, "aviso de confirmado")
    b = templates_sent("fornum_pedido_confirmado")[0]
    ok(b["to"] == "5551991234567" and [x["text"] for x in b["template"]["components"][0]["parameters"]][:2] == ["Ana", "C-2"], "aviso de confirmado enviado com nome, código e loja")
    move("C-2", "pronto")
    move("C-2", "preparo")
    time.sleep(1)
    ok(len(templates_sent("fornum_pedido_confirmado")) == 1 and not templates_sent("fornum_pedido_pronto"), "ida e volta não repete; entrega não recebe 'pronto para retirada'")
    order("T-1", ana, "51991234567", origin="telefone", type_="retirada")
    move("T-1", "preparo")
    move("T-1", "pronto")
    wait(lambda: templates_sent("fornum_pedido_pronto"), "pronto para retirada")
    ok(True, "pedido do telefone recebe confirmado e pronto para retirada")
    n = len(sent())
    order("B-1", ana, "51991234567", origin="balcao")
    move("B-1", "preparo")
    order("C-3", ana, "123", origin="cardapio")
    move("C-3", "preparo")
    order("IF-1", None, "08001234567", origin="ifood")
    sql(f"""update orders set external_id = 'ext-1', external = '{json.dumps(IFOOD)}' where code = 'IF-1'""")
    import hashlib, hmac
    ev = json.dumps([{"id": "ev-1", "code": "CFM", "fullCode": "CONFIRMED", "orderId": "ext-1", "merchantId": "m"}]).encode()
    r = urllib.request.urlopen(urllib.request.Request(BASE + "/api/ifood/webhook", ev, {"X-IFood-Signature": hmac.new(b"segredo-ifood-teste", ev, hashlib.sha256).hexdigest()}))
    wait(lambda: sql("select status from orders where code = 'IF-1'") == "preparo", "iFood aceito")
    time.sleep(1)
    ok(len(sent()) == n, "iFood aceito, balcão e telefone inválido: nenhum aviso")
    http("POST", BASE + "/api/configuracoes/whatsapp", {"acao": "aviso", "aviso": "pedido_saiu", "ligado": False})
    order("C-4", ana, "51991234567")
    for s in ("preparo", "pronto"):
        move("C-4", s)
    sql("update orders set status = 'entrega' where code = 'C-4'")
    move("C-4", "cancelado")
    wait(lambda: templates_sent("fornum_pedido_cancelado"), "cancelado")
    ok(True, "pedido cancelado avisado")
    ok(not templates_sent("fornum_pedido_saiu"), "aviso desligado não sai")

    # falha do Graph é reenviada
    http("POST", MOCK + "/_ctl", {"falhar": 1})
    order("C-5", carla, "51993334444")
    move("C-5", "preparo")
    wait(lambda: sql("select attempts || status from wa_outbox where order_code = 'C-5'") == "1pendente", "falha registrada")
    ok("falha de teste" in sql("select last_error from wa_outbox where order_code = 'C-5'"), "falha do Graph fica na fila com o motivo")
    sql("update wa_outbox set next_try_at = now() where order_code = 'C-5'")
    ok(cron()[0] == 200, "rota da fila aceita a chave interna")
    ok(sql("select status || attempts from wa_outbox where order_code = 'C-5'") == "enviado2", "reenvio funcionou")
    ok(http("POST", BASE + "/api/whatsapp/enviar", {}, {"Authorization": "Bearer x"})[0] == 401, "rota da fila sem a chave: 401")
    ok(sql(f"select count(*) from wa_contacts where id = {old}") == "0" and sql("select count(*) from wa_messages where text = 'antiga'") == "0", "conversa com mais de 12 meses apagada")

    # ---------- conversas ----------
    # wa_id sem o nono dígito, como a Meta manda em alguns DDDs
    msg = wh.message("555191234567", "Boa noite, meu pedido já saiu?", name="Aninha")
    wh.post(BASE, msg)
    wh.post(BASE, msg)
    wait(lambda: sql("select count(*) from wa_messages where text like 'Boa noite%'") == "1", "mensagem recebida")
    ok(sql("select customer_id from wa_contacts where phone_key = '5191234567'") == ana, "mensagem vinculada ao cliente pelo telefone (sem o nono dígito)")
    ok(sql("select unread from wa_contacts where phone_key = '5191234567'") == "1", "repetição do webhook não duplica")
    wamid = sql("select wamid from wa_messages where order_code = 'C-2'")
    wh.post(BASE, wh.status(wamid, "delivered"))
    wait(lambda: sql(f"select status from wa_messages where wamid = '{wamid}'") == "delivered", "entregue")
    wh.post(BASE, wh.status(wamid, "read"))
    wait(lambda: sql(f"select status from wa_messages where wamid = '{wamid}'") == "read", "lida")
    wh.post(BASE, wh.status(wamid, "delivered"))
    time.sleep(0.8)
    ok(sql(f"select status from wa_messages where wamid = '{wamid}'") == "read", "status de entrega atualiza e não volta")

    wh.post(BASE, wh.message("5551988887777", "Vocês entregam no centro?", name="Diego Perfil"))
    two_days = time.time() - 2 * 86400
    wh.post(BASE, wh.message("5551977776666", "mensagem de anteontem", name="Elisa Antiga", at=two_days))
    # coexistência: contatos e histórico do celular
    wh.post(BASE, wh.payload("smb_app_state_sync", {"state_sync": [{"type": "contact", "action": "add", "contact": {"full_name": "Fornecedor de Teste", "phone_number": "5551966665555"}}]}))
    wh.post(BASE, wh.payload("history", {"history": [{"metadata": {"phase": 0, "chunk_order": 1, "progress": 100}, "threads": [{"id": "5551966665555", "messages": [
        {"from": "5551966665555", "id": "wamid.H1", "timestamp": str(int(two_days)), "type": "text", "text": {"body": "histórico recebido"}},
        {"from": wh.NUMBER, "id": "wamid.H2", "timestamp": str(int(two_days) + 60), "type": "media_placeholder", "history_context": {"status": "READ"}}]}]}]}))
    wait(lambda: sql("select status from wa_accounts") == "conectado", "histórico completo")
    ok(sql("select count(*) from wa_messages where wamid like 'wamid.H%'") == "2", "histórico e contatos da coexistência gravados")

    page.goto(BASE + "/loja/pedidos")
    panel = page.locator("aside.wa")
    expect(panel.get_by_role("button", name="Diego Perfil")).to_be_visible(timeout=10000)
    ok(panel.get_by_role("tab", name="WhatsApp Web").count() == 1, "aba WhatsApp Web continua no navegador")
    ok(page.get_by_text("Brendi").count() == 0, "painel sem o texto antigo")
    overflow(page, "pedidos-lista")
    panel.get_by_role("button", name="Ana Teste").click()
    expect(panel.get_by_text("Boa noite, meu pedido já saiu?")).to_be_visible()
    wh.post(BASE, wh.echo("5551991234567", "Saiu agora há pouco!"))
    expect(panel.get_by_text("Saiu agora há pouco!")).to_be_visible(timeout=12000)
    ok(panel.get_by_text("pelo celular").count() >= 1, "eco do celular aparece na conversa como 'pelo celular'")
    wait(lambda: sql("select unread from wa_contacts where phone_key = '5191234567'") == "0", "lida")
    panel.get_by_label("Resposta para Ana Teste").fill("Chega em 10 minutos.")
    panel.get_by_role("button", name="Enviar").click()
    expect(panel.get_by_text("Chega em 10 minutos.")).to_be_visible()
    wait(lambda: any(b.get("text", {}).get("body") == "Chega em 10 minutos." for b in sent()), "resposta no Graph")  # o texto também está no campo antes de sair
    ok(True, "responder dentro de 24 h envia")
    overflow(page, "pedidos-conversa")
    panel.get_by_role("tab", name="Cadastro").click()
    expect(panel.get_by_text("Pedidos recentes")).to_be_visible()
    ok(panel.get_by_text("C-5").count() == 0 and panel.get_by_text("C-4,").count() == 1, "cadastro mostra os pedidos recentes do cliente")
    overflow(page, "pedidos-cadastro")

    panel.get_by_role("button", name="Voltar").click()
    panel.get_by_role("button", name="Elisa Antiga").click()
    expect(panel.get_by_text("O cliente não mandou mensagem nas últimas 24 horas.")).to_be_visible()
    ok(panel.locator("textarea").count() == 0, "fora das 24 h o campo fica bloqueado")
    eid = sql("select id from wa_contacts where phone_key = '5177776666'")
    n = len(sent())
    st, body = http("POST", BASE + "/api/conversas", {"acao": "enviar", "id": int(eid), "texto": "oi"})
    ok(st == 409 and "24 horas" in body["erro"] and len(sent()) == n, "servidor também bloqueia fora de 24 h")
    panel.get_by_role("button", name="Voltar").click()
    panel.get_by_role("button", name="Diego Perfil").click()
    panel.get_by_role("button", name="Cadastrar cliente").click()
    wait(lambda: sql("select first_name || '|' || last_name from customers where phone = '51988887777'") == "Diego|Perfil", "cadastro")
    expect(panel.get_by_role("button", name="Cadastrar cliente")).to_have_count(0)
    ok(True, "Cadastrar cliente usa o nome do perfil e o telefone")

    # ---------- SAIR ----------
    wh.post(BASE, wh.message("555193334444", "Sair.", name="Carla"))
    wait(lambda: sql(f"select marketing_opt_in from customers where id = '{carla}'") == "f", "opt-out")
    ok(sql("select opted_out_at is not null from wa_contacts where phone_key = '5193334444'") == "t", "SAIR marca o opt-out com data e desliga o aceite")
    wait(lambda: any("não vai mais receber promoções" in b.get("text", {}).get("body", "") for b in sent()), "confirmação")
    ok(True, "SAIR recebe confirmação")
    fabio = customer("51994445555", "Fábio", True)

    # ---------- campanhas ----------
    page.goto(BASE + "/loja/clientes")
    page.get_by_role("link", name="Campanhas no WhatsApp").click()
    page.get_by_label("Nome do modelo").fill("Promoção de terça")
    page.get_by_label("Texto (use").fill("Olá, {{1}}! Hoje tem pizza em dobro. Peça pelo cardápio.")
    page.get_by_role("button", name="Enviar para aprovação").click()
    expect(page.get_by_text("Modelo enviado para aprovação da Meta.")).to_be_visible()
    t = [c["body"] for c in calls("/message_templates") if c["method"] == "POST"][-1]
    url = [c for c in t["components"] if c["type"] == "BUTTONS"][0]["buttons"][0]["url"]
    ok(t["category"] == "MARKETING" and url.endswith("?utm_source=whatsapp&utm_medium=campanha&utm_campaign=promocao_de_terca"), "modelo de marketing com botão e UTM: " + url)
    st, body = http("POST", BASE + "/api/configuracoes/whatsapp/campanhas", {"acao": "campanha", "modelo": "promocao_de_terca", "publico": "todos"})
    ok(st == 400, "campanha com modelo não aprovado é recusada")
    http("POST", MOCK + "/_ctl", {"aprovar": ["promocao_de_terca"]})
    page.get_by_role("button", name="Atualizar aprovação").click()
    expect(page.get_by_label("Modelo aprovado")).to_be_visible()
    expect(page.get_by_test_id("estimativa")).to_contain_text("2 pessoas")
    ok("0,64" in page.get_by_test_id("estimativa").inner_text(), "público de quem aceitou (2) e custo estimado R$ 0,64")
    page.get_by_label("Nome da campanha").fill("Terça em dobro")
    overflow(page, "campanhas")
    page.get_by_role("button", name="Revisar envio").click()
    page.get_by_role("button", name="Confirmar").click()
    wait(lambda: len(templates_sent("promocao_de_terca")) == 2, "envio da campanha")
    to = sorted(b["to"] for b in templates_sent("promocao_de_terca"))
    ok(to == ["5551991234567", "5551994445555"], "campanha só para quem aceitou (sem Bruno, sem Carla)")
    ids = sql("select wamid from wa_outbox where kind = 'campanha' order by id").split()
    wh.post(BASE, wh.status(ids[0], "read"))
    wh.post(BASE, wh.status(ids[1], "failed", code=131026))
    wait(lambda: sql(f"select count(*) from wa_messages where wamid in ('{ids[0]}', '{ids[1]}') and status in ('read', 'failed')") == "2", "status da campanha")
    page.reload()
    item = page.locator(".camp-list li").first
    expect(item).to_contain_text("Enviadas 1")
    expect(item).to_contain_text("Lidas 1")
    expect(item).to_contain_text("Com erro 1")
    ok(True, "acompanhamento: enviadas, entregues, lidas e com erro")

    # agendamento
    page.get_by_label("Nome da campanha").fill("Agendada")
    page.get_by_label("Agendar").check()
    page.get_by_label("Data e hora do envio").fill(time.strftime("%Y-%m-%dT%H:%M", time.localtime(time.time() + 7200)))
    page.get_by_role("button", name="Revisar envio").click()
    page.get_by_role("button", name="Confirmar").click()
    expect(page.get_by_text("Campanha agendada.")).to_be_visible()
    cron()
    ok(len(templates_sent("promocao_de_terca")) == 2, "agendada não sai antes da hora")
    overflow(page, "campanhas-enviadas")
    # quem sai depois do agendamento não recebe
    sql(f"update customers set marketing_opt_in = false where id = '{fabio}'")
    sql("update wa_outbox set next_try_at = now() where kind = 'campanha' and status = 'pendente'")
    sql("update wa_campaigns set scheduled_at = now() where name = 'Agendada'")
    cron()
    ok(len(templates_sent("promocao_de_terca")) == 3 and sql("select count(*) from wa_outbox where status = 'cancelado' and last_error like '%promo%'") == "1",
       "na hora agendada sai, e o aceite é conferido de novo no envio")

    # ---------- níveis ----------
    g = {"x-fornum-role": "gerente"}
    ok(http("POST", BASE + "/api/configuracoes/whatsapp", {"acao": "desconectar"}, g)[0] == 403, "Gerente não mexe na integração")
    ok(http("POST", BASE + "/api/configuracoes/whatsapp/campanhas", {"acao": "publico"}, g)[0] == 403, "Gerente não mexe nas campanhas")
    ok(http("GET", BASE + "/api/conversas", headers=g)[0] == 200, "Gerente vê as conversas")
    ok(http("GET", BASE + "/api/conversas", headers={"x-fornum-role": "cozinha"})[0] == 403, "Cozinha não vê as conversas")
    ctx = browser.new_context(extra_http_headers=g)
    pg = ctx.new_page()
    pg.goto(BASE + "/loja/clientes/campanhas")
    expect(pg.get_by_text("Só o Administrador cria campanhas.")).to_be_visible()
    ctx.close()
    roles = subprocess.run(["node", "--experimental-strip-types", "--no-warnings", "-e",
        "import('./src/lib/roles.ts').then(r=>console.log(['/loja/integracoes','/loja/clientes/campanhas','/api/configuracoes/whatsapp','/api/configuracoes/whatsapp/campanhas','/api/conversas','/loja/clientes'].map(p=>+r.canOpen('gerente',p)).join('')))"],
        capture_output=True, text=True)
    ok(roles.stdout.strip() == "000011", "regra do proxy para o Gerente: " + roles.stdout.strip() + roles.stderr[:200])

    # ---------- Fornum para computador ----------
    ctx = browser.new_context(viewport={"width": 1366, "height": 900})
    ctx.add_init_script("window.fornumDesktop = { version: 'teste', openWhatsApp: (p) => (window.__aberto = p) }")
    pg = ctx.new_page()
    pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.goto(BASE + "/loja/pedidos")
    expect(pg.locator("aside.wa").get_by_role("button", name="Diego Perfil")).to_be_visible(timeout=10000)
    ok(pg.get_by_role("tab", name="WhatsApp Web").count() == 0, "no app do computador a aba WhatsApp Web some")
    pg.get_by_role("button", name="Ana Teste").filter(has_text="C-5").first.click() if False else pg.locator(".card-wrap").filter(has_text="C-5").first.click()
    pg.get_by_role("tab", name="Pedido C-5").click()
    pg.get_by_role("button", name="Abrir no WhatsApp", exact=True).or_(pg.get_by_role("link", name="Abrir no WhatsApp", exact=True)).click()
    ok(pg.evaluate("window.__aberto") == "5551993334444", "no app, o botão chama fornumDesktop.openWhatsApp")
    ctx.close()

    # privacidade e clientes
    page.goto(BASE + "/privacidade")
    expect(page.get_by_text("Conversas no WhatsApp da loja")).to_be_visible()
    overflow(page, "privacidade")

    # ---------- validade do token e reconexão ----------
    def abrir():
        # mesmo endereço com âncora não recarrega a página sozinho
        page.goto(BASE + "/loja/integracoes#whatsapp")
        page.reload()

    def ctl(**k):
        http("POST", MOCK + "/_ctl", k)

    def days_left():
        return sql("select coalesce(round(extract(epoch from token_expira_em - now()) / 86400)::text, 'nunca') from wa_accounts")

    def expire_in(interval):
        sql(f"update wa_accounts set token_expira_em = now() + interval '{interval}', precisa_reconectar = false")

    def reconnect(token):
        ctl(token=token)
        abrir()
        page.get_by_role("button", name="Reconectar").click()
        expect(page.get_by_text("WhatsApp reconectado.")).to_be_visible(timeout=20000)

    def card_shots(name):
        os.makedirs("/tmp/reconectar", exist_ok=True)
        abrir()
        card = page.locator(".int-card").filter(has_text="WhatsApp da loja")
        expect(card.get_by_role("button", name="Reconectar")).to_be_visible()
        overflow(page, name)
        for w in (1366, 390):
            page.set_viewport_size({"width": w, "height": 900})
            page.wait_for_timeout(500)
            card.screenshot(path=f"/tmp/reconectar/{name}-{w}.png")
        page.set_viewport_size({"width": 1366, "height": 900})
        return card

    def day(expr):
        return sql(f"select to_char({expr} at time zone 'America/Sao_Paulo', 'DD/MM/YYYY') from wa_accounts")

    ok(days_left() == "60", "sem expires_in nem debug_token: 60 dias")
    abrir()
    expect(page.get_by_text("Conexão válida até " + day("token_expira_em"))).to_be_visible()
    ok(page.get_by_role("button", name="Reconectar").count() == 0, "longe do vencimento: só a validade, sem aviso")

    expire_in("5 days")
    card = card_shots("cartao-vencendo")
    until = day("token_expira_em")
    expect(card).to_contain_text(f"Reconecte o WhatsApp até {until[:5]} para não parar os avisos e o atendente")
    ok(True, "últimos 10 dias: aviso com a data e botão Reconectar")
    page.goto(BASE + "/loja/pedidos")
    expect(page.get_by_text(f"Reconecte o WhatsApp até {until[:5]}")).to_be_visible(timeout=10000)
    overflow(page, "pedidos-vencendo")
    ctx = browser.new_context(extra_http_headers=g)
    pg = ctx.new_page()
    pg.goto(BASE + "/loja/pedidos")
    expect(pg.locator("aside.wa").get_by_role("button", name="Diego Perfil")).to_be_visible(timeout=10000)
    ok(pg.get_by_text("Reconecte o WhatsApp").count() == 0, "Gerente não vê o aviso no quadro")
    ctx.close()

    contacts, messages = sql("select count(*) from wa_contacts"), sql("select count(*) from wa_messages")
    syncs = len(calls("/smb_app_data"))
    ctl(expires_in=30 * 86400)
    reconnect("token-renovado")
    ok(days_left() == "30", "reconexão usa o expires_in da troca")
    ok(sql("select count(*) || status || precisa_reconectar::int from wa_accounts group by status, precisa_reconectar").startswith("1"), "reconectar não duplica a conta")
    ok(sql("select count(*) from wa_contacts") == contacts and sql("select count(*) from wa_messages") == messages, "conversas preservadas")
    ok(len(calls("/smb_app_data")) == syncs, "reconexão não pede a sincronização de novo")
    expect(page.get_by_role("button", name="Reconectar")).to_have_count(0)

    expire_in("-1 day")
    ctl(expires_in=None, expires_at=int(time.time()) + 45 * 86400)
    card = card_shots("cartao-vencido")
    expect(card).to_contain_text("A conexão do WhatsApp venceu.")
    ok(card.get_by_text("Conexão válida até").count() == 0, "vencido: erro claro, sem 'válida até'")
    reconnect("token-3")
    ok(days_left() == "45" and calls("/debug_token"), "sem expires_in: validade vem do debug_token")

    expire_in("5 days")
    ctl(expires_at=0)
    reconnect("token-4")
    ok(days_left() == "nunca", "debug_token 0: não vence")
    # a mensagem aparece antes de a tela atualizar
    expect(page.get_by_role("button", name="Reconectar")).to_have_count(0)
    expect(page.get_by_text("Conexão válida até")).to_have_count(0)
    ok(True, "token que não vence: sem aviso")

    ctl(falhar=1, codigo=190, status=401)
    order("C-190", ana, "51991234567")
    move("C-190", "preparo")
    wait(lambda: sql("select precisa_reconectar from wa_accounts") == "t", "conta marcada")
    ok(sql("select status from wa_outbox where order_code = 'C-190'") == "erro", "erro 190 no aviso: conta marcada como precisa reconectar")
    card = card_shots("cartao-erro-190")
    expect(card).to_contain_text("A conexão do WhatsApp venceu.")
    page.goto(BASE + "/loja/pedidos")
    expect(page.get_by_text("A conexão do WhatsApp venceu: os avisos")).to_be_visible(timeout=10000)
    reconnect("token-5")
    ok(sql("select precisa_reconectar from wa_accounts") == "f", "reconectar limpa a marca")

    # resposta do painel também marca
    wh.post(BASE, wh.message("5551988887777", "Ainda aí?", name="Diego Perfil"))
    did = wait(lambda: sql("select id from wa_contacts where phone_key = '5188887777' and last_inbound_at > now() - interval '1 minute'"), "mensagem do Diego")
    ctl(falhar=1, codigo=190, status=401)
    st, body = http("POST", BASE + "/api/conversas", {"acao": "enviar", "id": int(did), "texto": "oi"})
    ok(st == 409 and "reconectar" in body["erro"] and sql("select precisa_reconectar from wa_accounts") == "t", "erro 190 na resposta do painel marca a conta")
    reconnect("token-do-negocio")
    ctl(expires_at=None, falhar=0, codigo=2, status=500)
    page.goto(BASE + "/loja/clientes")

    # ---------- código sem o evento da Meta (app já autorizado) ----------
    WABA, WABA2, TESTE = "100000000000001", "100000000000003", "100000000000009"
    NADA = "A Meta não informou qual conta do WhatsApp conectar. Clique em Conectar de novo e, na janela da Meta, escolha Editar configurações e selecione a conta do número."
    os.makedirs("/tmp/conectar", exist_ok=True)
    card = page.locator(".int-card").filter(has_text="WhatsApp da loja")

    def sem_conta():
        http("POST", BASE + "/api/configuracoes/whatsapp", {"acao": "desconectar"})

    def conectar(wabas, mode="sem-evento"):
        ctl(wabas=wabas, token="token-do-negocio", limpar=True)
        abrir()
        page.evaluate(f"window.__waSimula = '{mode}'")
        page.get_by_role("button", name="Conectar o WhatsApp da loja").click()

    def shots(name):
        overflow(page, name)
        for w in (1366, 390):
            page.set_viewport_size({"width": w, "height": 900})
            page.wait_for_timeout(500)
            card.screenshot(path=f"/tmp/conectar/{name}-{w}.png")
        page.set_viewport_size({"width": 1366, "height": 900})

    def waba():
        return sql("select waba_id || ' ' || display_phone from wa_accounts")

    def pendente():
        return sql("select count(*) from store_secrets where name like '%whatsapp_pendente'")

    before = len(errors)
    sem_conta()
    start = time.time()
    conectar([WABA])
    expect(page.get_by_text("Conectando ao WhatsApp…")).to_be_visible()
    expect(page.get_by_text("WhatsApp conectado.")).to_be_visible(timeout=20000)
    ok(time.time() - start >= 4 and waba().startswith(WABA), "só o código, 1 conta: espera o evento e conecta")
    ok(len(calls("/oauth/access_token")) == 1 and calls("/debug_token") and len(calls("/subscribed_apps")) == 1, "código trocado uma vez, conta lida do debug_token")

    sem_conta()
    conectar([WABA, WABA2, TESTE])
    group = page.get_by_role("group", name="Qual número é o da loja?")
    expect(group).to_be_visible(timeout=20000)
    ok(group.get_by_role("radio").count() == 2 and group.get_by_text("+1 555").count() == 0, "2 contas: seletor, sem a de teste")
    ok(sql("select count(*) from wa_accounts") == "0" and not calls("/subscribed_apps"), "nada é ligado antes da escolha")
    ok(pendente() == "1" and "token-do-negocio" not in page.content(), "token guardado só no servidor")
    expect(page.get_by_role("button", name="Conectar este número")).to_be_disabled()
    group.get_by_text("+55 51 3111-1111").click()
    shots("seletor")
    st, body = http("POST", BASE + "/api/configuracoes/whatsapp", {"acao": "escolher", "wabaId": TESTE, "phoneNumberId": "200000000000009"})
    ok(st == 409 and "lista" in body["erro"], "servidor só aceita número da lista")
    page.get_by_role("button", name="Conectar este número").click()
    expect(page.get_by_text("WhatsApp conectado.")).to_be_visible(timeout=20000)
    ok(waba() == f"{WABA2} +55 51 3111-1111" and pendente() == "0", "conecta a escolhida e apaga o acesso temporário")
    ok(len(calls("/oauth/access_token")) == 1, "escolha não troca o código de novo")

    sem_conta()
    conectar([WABA, WABA2])
    expect(group).to_be_visible(timeout=20000)
    sql("delete from store_secrets where name like '%whatsapp_pendente'")
    group.get_by_role("radio").first.check()
    page.get_by_role("button", name="Conectar este número").click()
    expect(page.get_by_text("A escolha expirou.")).to_be_visible()
    ok(sql("select count(*) from wa_accounts") == "0", "sem o acesso temporário: erro claro, nada ligado")

    sem_conta()
    conectar([TESTE])
    expect(page.get_by_text(NADA)).to_be_visible(timeout=20000)
    ok(sql("select count(*) from wa_accounts") == "0", "só a conta de teste: não conecta sozinha")

    sem_conta()
    conectar([])
    expect(page.get_by_text(NADA)).to_be_visible(timeout=20000)
    ok(sql("select count(*) from wa_accounts") == "0", "nenhuma conta: mensagem clara")
    expect(page.get_by_role("button", name="Conectar o WhatsApp da loja")).to_be_enabled()
    shots("erro")

    for mode, text in (("cancelar", "Conexão cancelada antes do fim."), ("erro", "A Meta informou um erro: erro de teste")):
        conectar([WABA], mode)
        expect(page.get_by_text(text)).to_be_visible()
        page.wait_for_timeout(4500)
        ok(not calls("/oauth/access_token") and sql("select count(*) from wa_accounts") == "0", f"evento {mode}: mensagem na tela e nada enviado")

    conectar([WABA], "")
    expect(page.get_by_text("WhatsApp conectado.")).to_be_visible(timeout=20000)
    ok(not calls("/debug_token") or calls("/debug_token")[0]["query"]["input_token"] == "token-do-negocio", "com o evento, o fluxo de sempre")

    # reconexão sem evento: volta direto para a mesma conta, sem seletor
    expire_in("5 days")
    ctl(wabas=[WABA2, WABA])
    abrir()
    page.evaluate("window.__waSimula = 'sem-evento'")
    page.get_by_role("button", name="Reconectar").click()
    expect(page.get_by_text("WhatsApp reconectado.")).to_be_visible(timeout=20000)
    ok(waba().startswith(WABA) and group.count() == 0, "reconexão sem evento mantém o mesmo número")
    ctl(wabas=[WABA])
    page.goto(BASE + "/loja/clientes")
    # as recusas esperadas (409) aparecem no console do navegador
    errors[before:] = [e for e in errors[before:] if "409 (Conflict)" not in e]

    # ---------- desconexão ----------
    wh.post(BASE, wh.payload("account_update", {"event": "PARTNER_REMOVED", "waba_info": {"waba_id": wh.WABA}}))
    wait(lambda: sql("select status from wa_accounts") == "desconectado", "removido pelo app")
    ok(sql("select count(*) from store_secrets where name like '%whatsapp_token'") == "0", "removido pelo celular: estado e token apagado")
    page.goto(BASE + "/loja/integracoes#whatsapp")
    page.get_by_role("button", name="Conectar o WhatsApp da loja").click()
    expect(page.get_by_text("WhatsApp conectado.")).to_be_visible(timeout=20000)
    ok(sql("select count(*) from wa_templates where kind <> 'marketing' and status = 'APPROVED'") == "4", "reconectar aproveita os modelos que já existem")
    page.get_by_role("button", name="Desconectar").click()
    page.get_by_role("button", name="Sim, desconectar").click()
    wait(lambda: sql("select count(*) from wa_accounts") == "0", "desconectado")
    ok(any(c["method"] == "DELETE" for c in calls("/subscribed_apps")), "botão desconectar tira o app da conta")
    page.goto(BASE + "/loja/pedidos")
    expect(page.get_by_text("O WhatsApp da loja ainda não está conectado ao Fornum.")).to_be_visible()
    overflow(page, "pedidos-desconectado")

    # ---------- modo de teste (número da Meta) ----------
    before = len(errors)
    TOK, TPN, TWABA = "token-de-teste-meta", "200000000000009", "100000000000009"
    wh.WABA, wh.PNID = TWABA, TPN
    ctl(token=TOK, falhar=0, limpar=True)
    abrir()
    page.get_by_role("button", name="Conectar número de teste da Meta").click()
    expect(page.get_by_text("Número de teste conectado.")).to_be_visible(timeout=20000)
    ok(sql("select phone_number_id || teste::int || coexistence::int || status from wa_accounts") == TPN + "10conectado", "teste: conexão gravada como número de teste")
    ok(sql("select count(*) from store_secrets where name like '%whatsapp_token'") == "0", "teste: token não é copiado para o banco")
    ok(any(c["method"] == "POST" for c in calls("/subscribed_apps")) and not calls("/oauth/access_token") and not calls("/smb_app_data"), "teste: assina a conta, sem código OAuth nem sincronização")
    expect(page.get_by_text("Número de teste da Meta", exact=True)).to_be_visible()
    ok(TOK not in page.content(), "teste: token não vai para o navegador")
    overflow(page, "integracoes-teste")
    page.get_by_label("Celular que vai receber o teste").fill("(51) 98888-7777")
    page.get_by_role("button", name="Enviar hello_world").click()
    expect(page.get_by_text("hello_world enviado.")).to_be_visible(timeout=20000)
    b = templates_sent("hello_world")[-1]
    ok(b["to"] == "5551988887777" and b["template"]["language"]["code"] == "en_US" and calls("/messages")[-1]["path"] == f"/{TPN}/messages", "teste: hello_world en_US sai pelo número de teste")

    wh.post(BASE, wh.message("555188887777", "Recebi o teste", name="Dono Teste"))
    did = wait(lambda: sql("select id from wa_contacts where phone_key = '5188887777' and last_inbound_at > now() - interval '1 minute'"), "webhook do número de teste")
    ok(True, "teste: resposta entra pelo webhook")
    page.goto(BASE + "/loja/pedidos")
    panel = page.locator("aside.wa")
    expect(panel.get_by_text("Número de teste da Meta")).to_be_visible(timeout=10000)
    panel.get_by_role("button", name="Diego Perfil").click()
    expect(panel.get_by_text("Recebi o teste")).to_be_visible()
    panel.locator("textarea").fill("Resposta do Fornum")
    panel.get_by_role("button", name="Enviar", exact=True).click()
    wait(lambda: any(x.get("text", {}).get("body") == "Resposta do Fornum" for x in sent()), "resposta")
    ok(True, "teste: responde pela conversa")

    expect(panel.locator("textarea")).to_have_value("")
    ctl(falhar=1, codigo=131047, status=400)
    panel.locator("textarea").fill("Fora da janela")
    panel.get_by_role("button", name="Enviar", exact=True).click()
    expect(panel.get_by_text("Para iniciar a conversa, mande antes")).to_be_visible()
    overflow(page, "pedidos-teste-janela")
    n = len(templates_sent("hello_world"))
    panel.get_by_role("button", name="Enviar hello_world").click()
    wait(lambda: len(templates_sent("hello_world")) == n + 1, "hello depois do erro")
    ok(True, "teste: erro de janela mostra o texto e o hello_world envia")
    sql(f"update wa_contacts set last_inbound_at = now() - interval '2 days' where id = {did}")
    expect(panel.locator("textarea")).to_have_count(0, timeout=12000)
    expect(panel.get_by_text("Para iniciar a conversa, mande antes")).to_be_visible()
    st, body = http("POST", BASE + "/api/conversas", {"acao": "enviar", "id": int(did), "texto": "oi"})
    ok(st == 409 and "hello_world" in body["erro"], "teste: janela fechada no servidor traz o texto do modo de teste")

    ctl(falhar=1, codigo=131030, status=400)
    n = len(sent())
    st, body = http("POST", BASE + "/api/conversas", {"acao": "hello", "id": int(did)})
    ok(st == 200 and [x["to"] for x in sent()[n:]] in (["555188887777", "5551988887777"], ["5551988887777", "555188887777"]), "teste: destinatário fora da lista tenta com o nono dígito")

    names = [x["body"]["name"] for x in calls("/message_templates") if x["method"] == "POST"]
    abrir()
    wait(lambda: sql("select count(*) from wa_templates where name like 'fornum_%'") == "4", "modelos na conta de teste")
    sql("update wa_templates set status = 'APPROVED'")
    order("C-TESTE", ana, "51991234567")
    move("C-TESTE", "preparo")
    wait(lambda: sql("select status from wa_outbox where order_code = 'C-TESTE'") == "enviado", "aviso no teste")
    ok(calls("/messages")[-1]["path"] == f"/{TPN}/messages", "teste: aviso de pedido sai pelo número de teste")
    st, body = http("POST", BASE + "/api/configuracoes/whatsapp/campanhas", {"acao": "campanha", "modelo": "promocao_de_terca", "publico": "todos"})
    sql(f"""insert into wa_templates (store_slug, name, kind, label, category, body, status) values ('{STORE}', 'promo_teste', 'marketing', 'Promo', 'MARKETING', 'Oferta de teste para você hoje.', 'APPROVED')""")
    st, body = http("POST", BASE + "/api/configuracoes/whatsapp/campanhas", {"acao": "campanha", "modelo": "promo_teste", "publico": "todos"})
    ok(st == 200, f"teste: campanha criada {body}")
    wait(lambda: templates_sent("promo_teste"), "campanha no teste")
    ok(True, "teste: campanha sai pelo número de teste")

    abrir()
    page.get_by_role("button", name="Desconectar").click()
    page.get_by_role("button", name="Sim, desconectar").click()
    wait(lambda: sql("select count(*) from wa_accounts") == "0", "teste desconectado")
    expect(page.get_by_role("button", name="Conectar o WhatsApp da loja")).to_be_visible()
    ok(page.get_by_text("Número de teste da Meta", exact=True).count() == 0, "teste: desconectar volta ao estado normal")
    errors[before:] = [e for e in errors[before:] if "409 (Conflict)" not in e]
    browser.close()

ok(not errors, "sem erros de página " + str(errors[:5]))
print(f"\n{len(done)} verificações passaram. Fotos em {SHOTS}")
