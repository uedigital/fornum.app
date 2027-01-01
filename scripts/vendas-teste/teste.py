"""Página de vendas: preços, mapa só no clique, contato com plano (banco e CRM), roleta só na tela, sem rolagem lateral. Rode por rodar.sh."""
import json, os, subprocess, threading, time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from playwright.sync_api import sync_playwright, expect

BASE, DB = f"http://localhost:{os.environ.get('PORTA', '3507')}", os.environ["TESTE_DB"]
CRM = []
META = "As mensagens do WhatsApp oficial acima da franquia gratuita da Meta (1.000 por mês por número) são cobradas pela Meta direto na conta do restaurante, hoje R$ 0,035 por mensagem."


class Crm(BaseHTTPRequestHandler):
    def do_POST(self):
        CRM.append(json.loads(self.rfile.read(int(self.headers["Content-Length"]))))
        self.send_response(200)
        self.end_headers()
        self.wfile.write(b"{}")

    def log_message(self, *a):
        pass


def ok(cond, what):
    if not cond:
        raise AssertionError(what)
    print("ok  ", what)


def sql(q):
    return subprocess.run(["psql", DB, "-qtAX", "-v", "ON_ERROR_STOP=1", "-c", q], capture_output=True, text=True, check=True).stdout.strip()


server = ThreadingHTTPServer(("127.0.0.1", 3301), Crm)
threading.Thread(target=server.serve_forever, daemon=True).start()

with sync_playwright() as p:
    browser = p.chromium.launch()
    for w, h in [(360, 740), (390, 844), (1366, 768), (1920, 1080)]:
        c = browser.new_context(viewport={"width": w, "height": h})
        c.route("https://maps.google.com/**", lambda r: r.fulfill(content_type="text/html", body=""))
        pg = c.new_page()
        errors, api, maps = [], [], []
        pg.on("request", lambda r: maps.append(r.url) if "maps.google" in r.url else None)
        pg.on("pageerror", lambda e: errors.append(str(e)))
        pg.on("request", lambda r: api.append(r.url) if "/api/" in r.url else None)
        pg.goto(BASE + "/")
        pg.wait_for_load_state("networkidle")
        ok(pg.evaluate("document.documentElement.scrollWidth") <= w, f"sem rolagem horizontal em {w}px")
        text = pg.evaluate("document.body.textContent + document.title")
        ok("—" not in text and "–" not in text, "nenhum travessão no texto")
        ok("Hugo" not in pg.locator(".v-hero").text_content(), "a 1ª dobra não cita a Hugo's")

        ok("6 meses" in text and "1 ano" not in text, "preço garantido por 6 meses, sem menção a 1 ano")
        page_html = pg.evaluate("document.body.textContent + [...document.querySelectorAll('script[type=\"application/ld+json\"]')].map(e => e.textContent).join()")
        ok("R$ 349" in page_html and "R$ 299" not in page_html, "atendente IA: de R$ 349")
        ok("1.500 conversas por mês" in page_html, "conversas incluídas no atendente IA")
        ok(pg.locator(".v-meta").text_content() == META and page_html.count(META) >= 2, "linha do custo da Meta nos planos e na FAQ")
        ok(not maps and pg.locator("iframe").count() == 0, "antes do clique, nada é pedido ao Google Maps")
        pg.get_by_role("button", name="Ver mapa da rota").click()
        expect(pg.locator(".v-mapa iframe")).to_have_count(1)
        pg.wait_for_timeout(800)
        ok(maps, "o mapa carrega depois do clique")
        ok(pg.evaluate("document.documentElement.scrollWidth") <= w, f"sem rolagem horizontal com o mapa em {w}px")
        # rola a página toda para as imagens lazy carregarem
        for y in range(0, pg.evaluate("document.body.scrollHeight"), h // 2):
            pg.evaluate(f"window.scrollTo(0, {y})")
            pg.wait_for_timeout(40)
        pg.wait_for_load_state("networkidle")
        broken = pg.evaluate("[...document.images].filter(i => i.getClientRects().length && (!i.complete || !i.naturalWidth)).map(i => i.src)")
        ok(not broken, f"todas as imagens carregam {broken}")

        pg.get_by_role("button", name="Girar", exact=True).click()
        expect(pg.get_by_role("status").filter(has_text="Caiu:")).to_be_visible(timeout=8000)
        ok(not api, "a roleta de demonstração não chama nenhuma API")

        pg.get_by_role("link", name="Quero com atendente IA").click()
        expect(pg.locator("select[name=plano]")).to_have_value("Com atendente IA")
        ok(True, "o botão do plano preenche o Plano de interesse")

        if w in (390, 1366):
            pg.fill("input[name=nome]", f"Contato Teste {w}")
            pg.fill("input[name=whatsapp]", "51999998888")
            pg.check("input[name=aceite]")
            pg.wait_for_timeout(3200)
            pg.locator(".v-formbox button[type=submit]").click()
            expect(pg.get_by_text("Recebemos seu contato")).to_be_visible()
            ok(sql(f"select plano from vendas_leads where nome = 'Contato Teste {w}'") == "Com atendente IA", "plano gravado no banco")
        ok(not errors, f"sem erro de script {errors}")
        c.close()

    api = browser.new_context().request
    base = {"nome": "Sem Plano", "whatsapp": "51988887777", "aceite": True, "ms": 9000}
    ok(api.post(BASE + "/api/vendas/lead", data=base).status == 200, "envio sem plano continua valendo")
    ok(api.post(BASE + "/api/vendas/lead", data={**base, "nome": "Plano Torto", "plano": "Grátis"}).status == 200, "plano fora da lista não derruba o envio")
    ok(sql("select string_agg(plano, '|') from vendas_leads where nome in ('Sem Plano', 'Plano Torto')") == "|", "plano vazio ou fora da lista grava em branco")
    for _ in range(40):
        if len(CRM) >= 4:
            break
        time.sleep(0.5)
    planos = {c["nome"]: c["planoInteresse"] for c in CRM}
    ok(planos.get("Contato Teste 390") == "Com atendente IA" and planos.get("Sem Plano") == "", f"o CRM recebe o plano: {planos}")
    browser.close()
server.shutdown()
print("tudo certo")
