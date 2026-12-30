"""Atendente ligado ao WhatsApp, contra o Graph e a Anthropic falsos. Rode por rodar-atendente.sh."""
import json, os, signal, subprocess, sys, time, urllib.error, urllib.request

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import webhooks as wh
from playwright.sync_api import sync_playwright, expect

BASE, MOCK, APIS, DB = "http://localhost:3100", "http://127.0.0.1:3998", "http://127.0.0.1:3201", os.environ["TESTE_DB"]
STORE = "hugos-pizza"
SHOTS = os.environ.get("TESTE_FOTOS", "/tmp/fornum-atendente-fotos")
os.makedirs(SHOTS, exist_ok=True)
done, errors, app = [], [], None


def ok(cond, what):
    if not cond:
        raise AssertionError(what)
    done.append(what)
    print("ok  ", what, flush=True)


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


def get(url):
    return json.load(urllib.request.urlopen(url, timeout=20))


def sent(to):
    """Textos que o Graph recebeu para um número, na ordem."""
    return [c["body"]["text"]["body"] for c in get(MOCK + "/_log") if c["path"].endswith("/messages") and c["body"]["to"] == to and "text" in c["body"]]


def model():
    return get(APIS + "/_log")


def settle():
    """Espera o atendente terminar o que estiver pendente."""
    time.sleep(0.5)
    wait(lambda: sql("select (select count(*) from wa_messages where atendente_pendente) + (select count(*) from wa_contacts where atendente_trava is not null) + (select count(*) from wa_events where processed_at is null)") == "0", "atendente parado", 40)
    time.sleep(0.3)


def say(wa_id, text, **kw):
    assert wh.post(BASE, wh.message(wa_id, text, **kw)) == 200


def media(wa_id, kind):
    body = {"latitude": -29.7, "longitude": -51.1} if kind == "location" else {"id": "midia-1"}
    data = wh.payload("messages", {"contacts": [{"wa_id": wa_id, "profile": {"name": "Perfil"}}],
                                   "messages": [{"from": wa_id, "id": wh.wamid(), "timestamp": str(int(time.time())), "type": kind, kind: body}]})
    assert wh.post(BASE, data) == 200


def config(on):
    data = json.dumps({"demo": False, "atendente": {"ligado": on, "silencioHoras": 2}})
    sql(f"""insert into store_settings (store_slug, data) values ('{STORE}', '{data}') on conflict (store_slug) do update set data = store_settings.data || excluded.data""")


def start(extra=None):
    global app
    app = subprocess.Popen(["node", "node_modules/next/dist/bin/next", "start", "-p", "3100"], env={**os.environ, **(extra or {})},
                           stdout=open("/tmp/fornum-atendente-3100.log", "a"), stderr=subprocess.STDOUT, start_new_session=True)
    for _ in range(80):
        try:
            urllib.request.urlopen(BASE + "/privacidade", timeout=2)
            return
        except Exception:
            time.sleep(0.5)
    raise AssertionError("o app não subiu")


def stop():
    if app and app.poll() is None:
        os.killpg(app.pid, signal.SIGTERM)
        app.wait(10)


def overflow(page, name):
    for w in (1366, 390):
        page.set_viewport_size({"width": w, "height": 900})
        page.wait_for_timeout(500)
        extra = page.evaluate("""() => { const out = [];
          if (document.documentElement.scrollWidth > innerWidth) out.push('página ' + document.documentElement.scrollWidth);
          for (const e of document.querySelectorAll('main *')) { const s = getComputedStyle(e);
            if (/(auto|scroll)/.test(s.overflowX) && e.scrollWidth > e.clientWidth + 1 && e.clientWidth > 0 && !['INPUT','TEXTAREA','SELECT'].includes(e.tagName)) out.push(e.className + ' ' + e.scrollWidth + '>' + e.clientWidth);
          }
          for (const e of document.querySelectorAll('.wa *, .int-card *, .camp *, .at-numbers *')) { const r = e.getBoundingClientRect(); if (r.width && r.right > innerWidth + 1) out.push('fora da tela: ' + e.tagName + ' ' + e.className); }
          return out.slice(0, 6); }""")
        ok(not extra, f"sem rolagem horizontal: {name} em {w} {extra or ''}")
        page.screenshot(path=f"{SHOTS}/{name}-{w}.png", full_page=True)
    page.set_viewport_size({"width": 1366, "height": 900})


def run():
    start()
    get(BASE + "/api/conversas")  # cria as tabelas
    config(False)
    with sync_playwright() as p:
        browser = p.chromium.launch(args=["--autoplay-policy=no-user-gesture-required", "--no-proxy-server",
                                          "--host-resolver-rules=MAP *.fornum.test 127.0.0.1"])
        page = browser.new_page(viewport={"width": 1366, "height": 900})

        def watch(pg):
            pg.on("pageerror", lambda e: errors.append(f"{e} @ {pg.url}"))
            pg.on("console", lambda m: m.type == "error" and "Failed to load resource" not in m.text and errors.append(f"{m.text} @ {pg.url}"))
        watch(page)
        # conta os toques do aviso de "precisa de atendimento" (660 Hz) sem depender de ouvir
        page.add_init_script("""(() => { window.__avisos = 0; const make = AudioContext.prototype.createOscillator;
          AudioContext.prototype.createOscillator = function () { const o = make.call(this), go = o.start.bind(o);
            o.start = (t) => { if (o.frequency.value === 660) window.__avisos++; go(t); }; return o; }; })()""")

        page.goto(BASE + "/loja/integracoes#whatsapp")
        page.get_by_role("button", name="Conectar o WhatsApp da loja").click()
        expect(page.get_by_text("WhatsApp conectado.")).to_be_visible(timeout=20000)

        # ---------- desligado ----------
        a = "5551981110001"
        say(a, "oi")
        settle()
        ok(not sent(a) and not model(), "atendente desligado não responde")
        config(True)

        # ---------- resposta com sacola ----------
        first = wh.message(a, "quero uma calabresa", name="Ana Cliente")
        wh.post(BASE, first)
        wait(lambda: len(sent(a)) >= 3, "resposta no Graph")
        settle()
        out = sent(a)
        ok(out[0].startswith("Oi! Aqui é o atendente automático") and out[1] == "Montei sua sacola." and "https://hugos-pizza.fornum.test/s/" in out[-1],
           "mensagem do cliente: atendente responde pelo WhatsApp, em ordem, com o link da sacola")
        ok(sql("select string_agg(distinct source, ',') from wa_messages where direction = 'out'") == "atendente", "envio gravado com a origem 'atendente'")
        ok(sql("select count(*) from atendente_conversas where pausada_ate > now()") == "0", "o envio do próprio atendente não conta como pessoa")
        n, calls = len(sent(a)), len(model())
        wh.post(BASE, first)
        again = json.loads(json.dumps(first))
        again["entry"][0]["id"] = wh.WABA
        again["extra"] = 1  # corpo diferente, mesmo wamid
        wh.post(BASE, again)
        settle()
        ok(len(sent(a)) == n and len(model()) == calls, "mesmo wamid de novo não gera resposta")
        mine = sql("select wamid from wa_messages where source = 'atendente' order by id desc limit 1")
        e = wh.echo(a, "eco do próprio envio")
        e["entry"][0]["changes"][0]["value"]["message_echoes"][0]["id"] = mine
        wh.post(BASE, e)
        settle()
        ok(sql("select count(*) from atendente_conversas where pausada_ate > now()") == "0", "eco com o wamid do atendente não pausa")

        # ---------- uma resposta por vez ----------
        b = "5551981110002"
        say(b, "primeira parte")
        say(b, "segunda parte")
        wait(lambda: len(sent(b)) >= 2, "resposta das duas")
        settle()
        ok(sent(b)[1:] == ["Resposta para: segunda parte"] and "primeira parte\nsegunda parte" in json.dumps(model()[-1]["messages"], ensure_ascii=False).replace("\\n", "\n"),
           "duas mensagens seguidas viram uma resposta só")
        calls = len(model())
        say(b, "lento pergunta um")
        wait(lambda: sql("select count(*) from wa_contacts where atendente_trava is not null") == "1", "atendente ocupado")
        time.sleep(1.8)
        say(b, "pergunta dois")
        wait(lambda: any("pergunta dois" in t for t in sent(b)), "segunda resposta", 30)
        settle()
        one, two = model()[calls:]
        ok(two["ini"] >= one["fim"] and sent(b)[-2:] == ["Resposta para: lento pergunta um", "Resposta para: pergunta dois"],
           "mensagem que chega durante a resposta espera a vez: sem respostas cruzadas")

        # ---------- pessoa responde ----------
        wh.post(BASE, wh.echo(a, "Oi, aqui é o João da loja"))
        wait(lambda: sql("select count(*) from atendente_conversas where wa_id = '" + a + "' and pausada_ate > now()") == "1", "pausa")
        n, calls = len(sent(a)), len(model())
        say(a, "obrigado João")
        settle()
        ok(len(sent(a)) == n and len(model()) == calls, "eco do celular pausa o atendente")
        cid = sql(f"select id from wa_contacts where wa_id = '{b}'")
        req = urllib.request.Request(BASE + "/api/conversas", json.dumps({"acao": "enviar", "id": int(cid), "texto": "Respondendo pelo painel"}).encode(), {"Content-Type": "application/json"})
        urllib.request.urlopen(req)
        n = len(sent(b))
        say(b, "certo")
        settle()
        ok(len(sent(b)) == n, "resposta pelo painel do Fornum pausa o atendente")

        # ---------- handoff e quadro ----------
        page.goto(BASE + "/loja/pedidos")
        panel = page.locator("aside.wa")
        expect(panel.locator(".live-list li").first).to_be_visible(timeout=15000)
        ok(panel.locator(".wa-needs").count() == 0, "sem pendência, sem contador")
        page.locator("body").click()
        c = "5551981110003"
        say(c, "quero falar com alguém", name="Caio Pede Gente")
        wait(lambda: any("Já chamei" in t for t in sent(c)), "handoff")
        expect(panel.get_by_role("button", name="1 conversa precisa de atendimento")).to_be_visible(timeout=12000)
        ok(panel.locator(".ct--needs").count() == 1 and panel.locator(".live-list li").first.inner_text().find("Caio") >= 0, "handoff aparece no quadro, no topo, com contador")
        ok(panel.locator(".ct--needs").get_by_text("Precisa de atendimento").count() == 1, "destaque na lista de conversas")
        wait(lambda: page.evaluate("window.__avisos") == 1, "aviso sonoro")
        page.wait_for_timeout(5500)
        ok(page.evaluate("window.__avisos") == 1, "um aviso sonoro curto, sem repetir")
        n, calls = len(sent(c)), len(model())
        say(c, "alguém aí?")
        say(c, "oi?")
        settle()
        ok(len(sent(c)) == n and len(model()) == calls, "depois do handoff o atendente fica em silêncio")
        overflow(page, "quadro-handoff")
        panel.get_by_role("button", name="Recolher").click()
        expect(page.get_by_role("button", name="Abrir o WhatsApp da loja. 1 conversa precisa de atendimento")).to_be_visible()
        page.get_by_role("button", name="Abrir o WhatsApp da loja. 1 conversa").click()
        panel.get_by_role("button", name="1 conversa precisa de atendimento").click()
        panel.get_by_role("button", name="Caio Pede Gente").click()
        expect(panel.get_by_text("Cliente pediu uma pessoa")).to_be_visible()
        overflow(page, "quadro-conversa-handoff")
        panel.get_by_role("button", name="Marcar como resolvida").click()
        expect(panel.locator(".wa-needs")).to_have_count(0, timeout=10000)
        say(c, "voltei")
        wait(lambda: "Resposta para: voltei" in sent(c), "volta a responder")
        ok(True, "marcada como resolvida, o atendente volta a responder")

        # ---------- anexos ----------
        for i, kind in enumerate(("audio", "image", "location", "document")):
            d = f"555198111010{i}"
            calls = len(model())
            media(d, kind)
            wait(lambda: any("Vou chamar alguém" in t for t in sent(d)), "aviso de anexo")
            n = len(sent(d))
            media(d, kind)
            settle()
            ok(len(sent(d)) == n and len(model()) == calls and sql(f"select precisa_atendimento from atendente_conversas where wa_id = '{d}'") == "t",
               f"{kind}: não interpreta, avisa uma vez e faz handoff")

        # ---------- pagamento ----------
        e_ = "5551981110004"
        say(e_, "como pago?")
        wait(lambda: any("Pagamento:" in t for t in sent(e_)), "pagamento")
        answer = [t for t in sent(e_) if "Pagamento:" in t][0]
        ok("Pix" not in answer and "não há pagamento pelo app" in answer and "Nunca ofereça Pix" in model()[-1]["system"] and "(Pix ou cartão" not in model()[-1]["system"],
           "loja sem pagamento online não oferece Pix pelo app")
        say(e_, "meu cartão 4111 1111 1111 1111")
        settle()
        ok("4111" not in sql("select string_agg(coalesce(text, ''), ' ') from wa_messages") and "não envie dados de cartão" in sent(e_)[-1] and "só pelo app" not in sent(e_)[-1],
           "número de cartão não é guardado nem nas conversas do painel")

        # ---------- SAIR, janela e desligado ----------
        f = "5551981110005"
        calls = len(model())
        for word in ("SAIR", "Parar", "cancelar"):
            say(f, word)
        settle()
        wait(lambda: any("não vai mais receber promoções" in t for t in sent(f)), "confirmação")
        ok(len(model()) == calls and all("promoções" in t for t in sent(f)), "SAIR, PARAR e CANCELAR não vão para o atendente")
        g = "5551981110006"
        say(g, "mensagem velha", at=time.time() - 25 * 3600)
        settle()
        ok(not sent(g) and len(model()) == calls, "fora da janela de 24 h não responde")
        config(False)
        say(g, "agora?")
        settle()
        ok(not sent(g) and len(model()) == calls, "desligado de novo: não responde")
        config(True)

        # ---------- endereço na sacola ----------
        h = "5551981110007"
        say(h, "duas calabresa, entregar na rua de teste, 100, centro")
        wait(lambda: any("/s/" in t for t in sent(h)), "link")
        link = [t for t in sent(h) if "/s/" in t][-1].split()[-1]
        bag = link.rsplit("/", 1)[1]
        ok(sql(f"select modo || '|' || endereco from atendente_sacolas where id = '{bag}'") == "delivery|rua de teste, 100, centro" and "rua" not in link, "endereço fica no servidor, fora do link")
        client = browser.new_page(viewport={"width": 390, "height": 850})
        watch(client)
        client.goto(link.replace("https://", "http://").replace(".fornum.test", ".fornum.test:3100"))
        expect(client.locator(".cx-bag-notice")).to_be_visible(timeout=15000)
        fee = client.locator(".cx-hero .cx-address").inner_text()
        ok("rua de teste, 100, centro" in fee and "2,0 km" in fee and "entrega" in fee, "sacola chega com o endereço e a taxa recalculada: " + fee.replace("\n", " "))
        ok(client.evaluate("document.documentElement.scrollWidth <= innerWidth"), "cardápio do link sem rolagem horizontal")
        client.get_by_role("button", name="Rejeitar e reduzir a experiência").click()
        client.get_by_role("button", name="Ver sacola").click()
        client.get_by_role("link", name="Continuar para o pagamento").click()
        expect(client.get_by_text("rua de teste, 100, centro")).to_be_visible()
        ok("Taxa" in client.inner_text("body") or "Entrega" in client.inner_text("body"), "checkout mostra o endereço e a entrega")
        client.screenshot(path=f"{SHOTS}/checkout-390.png", full_page=True)
        client.go_back()
        client.get_by_role("button", name="Trocar").click()
        ok(client.locator("input[autocomplete=street-address]").input_value() == "rua de teste, 100, centro", "endereço vem preenchido e pode ser trocado")
        client.close()

        # ---------- custo ----------
        page.goto(BASE + "/loja/atendente")
        page.wait_for_selector(".at-numbers")
        ok("0 acima da franquia" in page.inner_text("main"), "custo dentro da franquia")
        cid = sql(f"select id from wa_contacts where wa_id = '{a}'")
        sql(f"insert into wa_messages (store_slug, contact_id, direction, source, type, text, status) select '{STORE}', {cid}, 'out', 'fornum', 'text', 'x', 'sent' from generate_series(1, 1000)")
        total = int(sql("select count(*) from wa_messages where source = 'atendente' and coalesce(status, '') <> 'failed'"))
        page.reload()
        page.wait_for_selector(".at-numbers")
        ok(f"{total} acima da franquia de 1.000" in page.inner_text("main") and "Custo estimado do mês" in page.inner_text("main"), "custo do mês soma as mensagens acima da franquia")
        overflow(page, "atendente")
        for path in ("/loja/integracoes", "/loja/clientes/campanhas", "/loja/pedidos"):
            page.goto(BASE + path)
            page.wait_for_timeout(1500)
            overflow(page, path.strip("/").replace("/", "-"))

        # ---------- com Mercado Pago configurado ----------
        stop()
        start({"MP_ACCESS_TOKEN": "teste", "NEXT_PUBLIC_MP_PUBLIC_KEY": "teste"})
        i = "5551981110008"
        say(i, "como pago?")
        wait(lambda: any("Pagamento:" in t for t in sent(i)), "pagamento")
        ok("Pix" in [t for t in sent(i) if "Pagamento:" in t][0] and "(Pix ou cartão" in model()[-1]["system"], "com Mercado Pago configurado, oferece Pix e cartão pelo app")
        ok(not errors, f"sem erros de página {errors[:5]}")
        browser.close()


try:
    run()
    print(f"\n{len(done)} verificações passaram. Fotos em {SHOTS}")
finally:
    stop()
